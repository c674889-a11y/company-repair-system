const SUPABASE_URL = 'https://wnpuxkhdqsmgpwpffbax.supabase.co';
const SUPABASE_KEY = 'sb_publishable_lhCs9CYaQA8iydFNGBPr6w_IOs9biYo';
let supabaseClient = null;
let currentUser = null;
let currentProfile = null;
let authMode = 'signin';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

const pages = [...document.querySelectorAll('.page')];
const navItems = [...document.querySelectorAll('[data-page]')];
const breadcrumb = document.querySelector('#breadcrumb');
const labels = { dashboard: '總覽', tickets: '我的報修', create: '新增報修', team: '維修工作台', admin: '管理後台' };
const authScreen = document.querySelector('#authScreen');
const authForm = document.querySelector('#authForm');
const authError = document.querySelector('#authError');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>\"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
}
function showPage(pageId) {
  const role = currentProfile?.role || 'requester';
  if ((pageId === 'team' && role !== 'technician' && role !== 'admin') || (pageId === 'admin' && role !== 'admin')) pageId = 'dashboard';
  pages.forEach((page) => page.classList.toggle('active-page', page.id === pageId));
  document.querySelectorAll('.nav-item[data-page]').forEach((item) => item.classList.toggle('active', item.dataset.page === pageId));
  breadcrumb.textContent = labels[pageId] || '總覽';
  document.querySelector('.sidebar').classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function applyRoleVisibility() {
  const role = currentProfile?.role || 'requester';
  document.querySelectorAll('.nav-item[data-page="team"]').forEach((item) => { item.hidden = role !== 'technician' && role !== 'admin'; });
  document.querySelectorAll('.nav-item[data-page="admin"]').forEach((item) => { item.hidden = role !== 'admin'; });
}
navItems.forEach((item) => item.addEventListener('click', () => showPage(item.dataset.page)));
document.querySelector('.mobile-menu').addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('open'));
document.querySelector('.more-button').addEventListener('click', async () => { if (supabaseClient) { await supabaseClient.auth.signOut(); window.location.reload(); } });
document.querySelector('.modal-close').addEventListener('click', () => document.querySelector('#ticketModal').classList.remove('open'));
document.querySelector('#ticketModal').addEventListener('click', (event) => { if (event.target.id === 'ticketModal') event.target.classList.remove('open'); });
function formatCategory(category) { return ({ water_electricity: '水電', network: '網路', equipment: '設備' })[category] || category; }
function formatStatus(status) { return ({ submitted: '已送出', assigned: '已指派', in_progress: '處理中', pending_user_confirmation: '待我確認', completed: '已完成', cancelled: '已取消', reopened: '重新開啟', draft: '草稿' })[status] || status; }
function statusClass(status) { return status === 'completed' ? 'done' : status === 'pending_user_confirmation' ? 'waiting' : status === 'in_progress' || status === 'assigned' ? 'progress' : 'new'; }
function ticketNumber(ticket) { return 'SR-' + String(ticket).padStart(6, '0'); }
function friendlyAuthError(message) {
  const text = String(message || '').toLowerCase();
  if (text.includes('invalid login')) return '信箱或密碼錯誤。';
  if (text.includes('email not confirmed')) return '信箱尚未完成驗證。';
  if (text.includes('already registered')) return '此信箱已註冊，請直接登入。';
  if (text.includes('password')) return '密碼格式不符合要求。';
  return '登入或註冊失敗，請稍後再試。';
}
document.querySelector('#authModeSwitch').addEventListener('click', () => {
  authMode = authMode === 'signin' ? 'signup' : 'signin';
  authForm.querySelector('button[type="submit"]').textContent = authMode === 'signin' ? '登入' : '建立帳號';
  document.querySelector('#authModeSwitch').textContent = authMode === 'signin' ? '還沒有帳號？註冊' : '已有帳號？登入';
  authError.textContent = '';
});
authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  authError.textContent = '';
  if (!supabaseClient) { authError.textContent = '登入服務載入失敗，請重新整理頁面。'; return; }
  const submitButton = authForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const email = document.querySelector('#authEmail').value.trim();
    const password = document.querySelector('#authPassword').value;
    const result = authMode === 'signin' ? await supabaseClient.auth.signInWithPassword({ email, password }) : await supabaseClient.auth.signUp({ email, password, options: { data: { name: email.split('@')[0] } } });
    if (result.error) { authError.textContent = friendlyAuthError(result.error.message); return; }
    if (authMode === 'signup' && !result.data.session) { authError.textContent = '註冊成功，請先到信箱完成驗證。'; return; }
    await startApp(result.data.session?.user || result.data.user);
  } finally { submitButton.disabled = false; }
});
async function startApp(user) {
  if (!user || !supabaseClient) return;
  currentUser = user;
  const profileResult = await supabaseClient.from('profiles').select('*').eq('id', currentUser.id).single();
  currentProfile = profileResult.data;
  authScreen.classList.add('hidden'); authScreen.style.display = 'none'; document.querySelector('.app-shell').style.visibility = 'visible';
  document.querySelectorAll('.user-card strong').forEach((el) => { el.textContent = currentProfile?.name || currentUser.email; });
  document.querySelectorAll('.user-card span').forEach((el) => { el.textContent = currentProfile?.role === 'admin' ? '管理者' : currentProfile?.role === 'technician' ? '維修人員' : '一般使用者'; });
  applyRoleVisibility();
  await loadLocations();
  await loadRequests();
}
async function loadLocations() {
  const select = document.querySelector('#requestLocation');
  if (!select) return;
  const { data, error } = await supabaseClient.from('locations').select('id,name').eq('is_active', true).order('name');
  if (error || !data?.length) return;
  select.replaceChildren(new Option('請選擇區域', ''));
  data.forEach((location) => select.add(new Option(location.name, location.id)));
}
async function loadRequests() {
  const { data, error } = await supabaseClient.from('repair_requests').select('*, locations(name)').order('created_at', { ascending: false });
  document.querySelectorAll('#dashboard .ticket-row, #tickets .ticket-row').forEach((row) => row.remove());
  if (error) {
    document.querySelector('#dashboard .table-card').insertAdjacentHTML('beforeend', '<div class="empty-state">案件載入失敗，請重新整理頁面</div>');
    document.querySelector('#tickets .table-card').insertAdjacentHTML('beforeend', '<div class="empty-state">案件載入失敗，請重新整理頁面</div>');
    return;
  }
  const requests = data || [];
  const rows = requests.slice(0, 8).map((request) => '<div class="ticket-row" data-request-id="' + escapeHtml(request.id) + '"><strong>' + ticketNumber(request.ticket_no) + '</strong><span>' + escapeHtml(request.title) + '</span><span class="tag">' + escapeHtml(formatCategory(request.category)) + '</span><span class="status ' + statusClass(request.status) + '">' + escapeHtml(formatStatus(request.status)) + '</span><span>' + new Date(request.updated_at).toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</span></div>').join('');
  document.querySelector('#dashboard .table-card').insertAdjacentHTML('beforeend', rows || '<div class="empty-state">目前還沒有報修案件</div>');
  document.querySelector('#tickets .table-card').insertAdjacentHTML('beforeend', rows || '<div class="empty-state">目前還沒有報修案件</div>');
  document.querySelectorAll('.ticket-row[data-request-id]').forEach((row) => row.addEventListener('click', () => openRequest(row.dataset.requestId)));
  document.querySelector('#dashboard .stat-card strong').textContent = requests.length;
  document.querySelector('#dashboard .stat-card:nth-child(2) strong').textContent = requests.filter((item) => ['assigned', 'in_progress'].includes(item.status)).length;
  document.querySelector('#dashboard .stat-card:nth-child(3) strong').textContent = requests.filter((item) => item.status === 'completed').length;
  document.querySelector('#dashboard .stat-card:nth-child(4) strong').textContent = requests.filter((item) => item.status === 'pending_user_confirmation').length;
}
async function openRequest(requestId) {
  const { data } = await supabaseClient.from('repair_requests').select('*, locations(name), profiles!repair_requests_technician_id_fkey(name)').eq('id', requestId).single();
  if (!data) return;
  document.querySelector('#modalTitle').textContent = ticketNumber(data.ticket_no);
  document.querySelector('.modal-status').textContent = formatStatus(data.status);
  document.querySelector('.modal-status').className = 'modal-status status ' + statusClass(data.status);
  const values = document.querySelectorAll('.detail-list strong');
  values[0].textContent = data.title; values[1].textContent = formatCategory(data.category); values[2].textContent = data.locations?.name || '尚未設定'; values[3].textContent = data.profiles?.name || '待分派';
  document.querySelector('#ticketModal').classList.add('open');
}
document.querySelector('#create form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('button[type="submit"]');
  const files = [...document.querySelector('#requestFiles').files];
  const category = document.querySelector('#requestCategory').value;
  const priority = document.querySelector('#requestPriority').value;
  const title = document.querySelector('#requestTitle').value.trim();
  const description = document.querySelector('#requestDescription').value.trim();
  const locationName = document.querySelector('#requestLocation').value.trim();
  const locationDetail = document.querySelector('#requestLocationDetail').value.trim();
  const contactTime = document.querySelector('#requestContactTime').value.trim();
  const missing = [];
  if (!category) missing.push('報修類別');
  if (!title) missing.push('問題標題');
  if (!description) missing.push('問題描述');
  if (!locationName) missing.push('所在區域');
  if (!locationDetail) missing.push('詳細位置');
  if (!contactTime) missing.push('方便聯絡時間');
  if (missing.length) { window.alert('請補填以下欄位：\n' + missing.map((name) => '・' + name).join('\n')); return; }
  const invalidFile = files.find((file) => file.size > MAX_FILE_SIZE || !ALLOWED_FILE_TYPES.includes(file.type));
  if (invalidFile) { window.alert('附件僅支援 JPG、PNG、PDF，且單一檔案不可超過 10MB。'); return; }
  button.disabled = true; button.textContent = '送出中…';
  try {
    const { data: location, error: locationError } = await supabaseClient.from('locations').select('id').eq('name', locationName).eq('is_active', true).maybeSingle();
    if (locationError) { window.alert('所在區域查詢失敗，請稍後再試。'); return; }
    if (!location) { window.alert('找不到「' + locationName + '」的區域資料，請通知管理員先建立此地點。'); return; }
    const payload = { requester_id: currentUser.id, category, priority, title, description, contact_time: contactTime, location_id: location.id };
    const { data, error } = await supabaseClient.from('repair_requests').insert(payload).select().single();
    if (error) { window.alert(error.message.includes('row-level security') ? '權限不足，請重新登入。' : '資料送出失敗：' + (error.message || '請稍後再試。')); return; }
    let attachmentFailed = false;
    for (const file of files) {
      const safeName = file.name.replace(/[^\w.\-]/g, '_');
      const path = currentUser.id + '/' + data.id + '/' + Date.now() + '-' + safeName;
      const upload = await supabaseClient.storage.from('repair-attachments').upload(path, file);
      if (upload.error) { attachmentFailed = true; continue; }
      const attachment = await supabaseClient.from('request_attachments').insert({ request_id: data.id, uploaded_by: currentUser.id, file_name: file.name, file_path: path, file_type: file.type });
      if (attachment.error) attachmentFailed = true;
    }
    form.reset(); document.querySelector('#fileList').textContent = ''; showPage('tickets'); await loadRequests();
    window.alert(attachmentFailed ? '報修已送出，但部分附件上傳失敗。案件編號：' + ticketNumber(data.ticket_no) : '報修已成功送出。案件編號：' + ticketNumber(data.ticket_no));
  } finally { button.disabled = false; button.textContent = '送出報修'; }
});
document.querySelector('#uploadBox').addEventListener('click', () => document.querySelector('#requestFiles').click());
document.querySelector('#requestFiles').addEventListener('change', (event) => { const files = [...event.target.files]; const invalid = files.find((file) => file.size > MAX_FILE_SIZE || !ALLOWED_FILE_TYPES.includes(file.type)); if (invalid) { window.alert('附件僅支援 JPG、PNG、PDF，且單一檔案不可超過 10MB。'); event.target.value = ''; document.querySelector('#fileList').textContent = ''; return; } document.querySelector('#fileList').textContent = files.map((file) => file.name).join('、'); });
document.querySelector('#saveDraftButton').addEventListener('click', async () => { const title = document.querySelector('#requestTitle').value.trim(); if (!title) { window.alert('請先填寫問題標題。'); return; } const { error } = await supabaseClient.from('repair_requests').insert({ requester_id: currentUser.id, category: document.querySelector('#requestCategory').value || 'equipment', priority: document.querySelector('#requestPriority').value, title, description: document.querySelector('#requestDescription').value.trim() || '尚未補充', location_id: document.querySelector('#requestLocation').value || null, contact_time: document.querySelector('#requestContactTime').value.trim(), status: 'draft' }); if (error) { window.alert('草稿儲存失敗，請稍後再試。'); return; } window.alert('草稿已儲存。'); showPage('tickets'); await loadRequests(); });
async function initSupabase() { try { const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2'); supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY); const { data } = await supabaseClient.auth.getSession(); await startApp(data.session?.user); supabaseClient.auth.onAuthStateChange((_event, session) => { if (session?.user) startApp(session.user); }); } catch (error) { authError.textContent = '登入服務載入失敗，請重新整理頁面。'; console.error(error); } }
initSupabase();

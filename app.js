const pages = [...document.querySelectorAll('.page')];
const navItems = [...document.querySelectorAll('[data-page]')];
const breadcrumb = document.querySelector('#breadcrumb');
const labels = { dashboard: '總覽', tickets: '我的報修', create: '新增報修', team: '維修工作台', admin: '管理後台' };

function showPage(pageId) {
  pages.forEach((page) => page.classList.toggle('active-page', page.id === pageId));
  document.querySelectorAll('.nav-item[data-page]').forEach((item) => item.classList.toggle('active', item.dataset.page === pageId));
  breadcrumb.textContent = labels[pageId] || '總覽';
  document.querySelector('.sidebar').classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

navItems.forEach((item) => item.addEventListener('click', () => showPage(item.dataset.page)));
document.querySelector('.mobile-menu').addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('open'));
document.querySelectorAll('.ticket-row').forEach((row) => row.addEventListener('click', () => document.querySelector('#ticketModal').classList.add('open')));
document.querySelector('.modal-close').addEventListener('click', () => document.querySelector('#ticketModal').classList.remove('open'));
document.querySelector('#ticketModal').addEventListener('click', (event) => { if (event.target.id === 'ticketModal') event.target.classList.remove('open'); });

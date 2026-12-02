-- 公司報修系統資料庫預覽
-- 僅供確認設計，目前尚未執行於 Supabase

create type public.user_role as enum ('requester', 'technician', 'admin');
create type public.request_category as enum ('water_electricity', 'network', 'equipment');
create type public.request_priority as enum ('normal', 'important', 'urgent');
create type public.request_status as enum (
  'draft', 'submitted', 'assigned', 'in_progress',
  'pending_user_confirmation', 'completed', 'cancelled', 'reopened'
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  detail text,
  department_id uuid references public.departments(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  phone text,
  role public.user_role not null default 'requester',
  department_id uuid references public.departments(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assignment_rules (
  id uuid primary key default gen_random_uuid(),
  category public.request_category not null,
  location_id uuid references public.locations(id),
  department_id uuid references public.departments(id),
  technician_id uuid not null references public.profiles(id),
  priority smallint not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.repair_requests (
  id uuid primary key default gen_random_uuid(),
  ticket_no bigint generated always as identity unique,
  requester_id uuid not null references public.profiles(id),
  technician_id uuid references public.profiles(id),
  department_id uuid references public.departments(id),
  location_id uuid references public.locations(id),
  category public.request_category not null,
  priority public.request_priority not null default 'normal',
  status public.request_status not null default 'submitted',
  title text not null,
  description text not null,
  contact_time text,
  assigned_at timestamptz,
  started_at timestamptz,
  pending_confirmation_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.request_attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.repair_requests(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id),
  file_name text not null,
  file_path text not null,
  file_type text not null,
  created_at timestamptz not null default now()
);

create table public.request_updates (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.repair_requests(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  from_status public.request_status,
  to_status public.request_status,
  content text,
  created_at timestamptz not null default now()
);

create table public.parts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null default '個',
  unit_cost numeric(12,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.request_parts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.repair_requests(id) on delete cascade,
  part_id uuid not null references public.parts(id),
  quantity numeric(12,2) not null check (quantity > 0),
  unit_cost numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);

create table public.request_costs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.repair_requests(id) on delete cascade,
  cost_type text not null check (cost_type in ('labor', 'transport', 'other')),
  amount numeric(12,2) not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create table public.request_confirmations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.repair_requests(id) on delete cascade,
  confirmed_by uuid references public.profiles(id),
  rating smallint check (rating between 1 and 5),
  comment text,
  confirmed_at timestamptz
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid references public.repair_requests(id) on delete cascade,
  title text not null,
  content text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index repair_requests_requester_idx on public.repair_requests(requester_id);
create index repair_requests_technician_idx on public.repair_requests(technician_id);
create index repair_requests_status_idx on public.repair_requests(status);
create index repair_requests_location_idx on public.repair_requests(location_id);
create index request_updates_request_idx on public.request_updates(request_id, created_at desc);

-- 流程規則
-- 1. 新案件依 category、location_id、department_id 對應 assignment_rules 自動指派。
-- 2. 維修人員完成處理後，狀態只能進入 pending_user_confirmation。
-- 3. 報修人確認後才可將 repair_requests.status 改為 completed。
-- 4. request_parts 與 request_costs 用於計算案件總成本。
-- 5. RLS 權限將依 profiles.role 與案件 requester_id、technician_id 設定。

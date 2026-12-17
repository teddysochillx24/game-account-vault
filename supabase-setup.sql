-- Chạy đoạn SQL này 1 lần trong mục SQL Editor của Supabase (Gói Free 100%)
-- Dùng để lưu trữ bản sao lưu kho tài khoản đã mã hóa AES-256 theo từng tài khoản Google

create table if not exists public.user_vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  encrypted_payload text not null,
  account_count integer not null default 0,
  app_version text not null default '1.1.0',
  updated_at timestamptz not null default now()
);

alter table public.user_vaults enable row level security;

create policy "Nguoi dung chi doc duoc kho cua chinh minh"
  on public.user_vaults for select
  using (auth.uid() = user_id);

create policy "Nguoi dung tu tao kho sao luu cua minh"
  on public.user_vaults for insert
  with check (auth.uid() = user_id);

create policy "Nguoi dung tu cap nhat kho sao luu cua minh"
  on public.user_vaults for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

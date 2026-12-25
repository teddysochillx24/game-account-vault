-- Chạy đoạn SQL này 1 lần trong mục SQL Editor của Supabase (Gói Free 100%)
-- Hỗ trợ ĐỒNG BỘ 2 THIẾT BỊ không cần Google:
--   1) Đăng nhập bằng Email & Mật khẩu (bảng user_vaults)
--   2) Mã Đồng Bộ Kho / Sync Key không cần đăng ký tài khoản (bảng sync_rooms)
-- Toàn bộ dữ liệu được mã hóa đầu cuối AES-256-GCM ngay trên thiết bị trước khi gửi lên Cloud.

-- 1. Bảng cho chế độ Đăng nhập Email/Mật khẩu (hoặc OAuth)
create table if not exists public.user_vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  encrypted_payload text not null,
  account_count integer not null default 0,
  app_version text not null default '1.6.0',
  updated_at timestamptz not null default now()
);

alter table public.user_vaults enable row level security;

drop policy if exists "Nguoi dung chi doc duoc kho cua chinh minh" on public.user_vaults;
create policy "Nguoi dung chi doc duoc kho cua chinh minh"
  on public.user_vaults for select
  using (auth.uid() = user_id);

drop policy if exists "Nguoi dung tu tao kho sao luu cua minh" on public.user_vaults;
create policy "Nguoi dung tu tao kho sao luu cua minh"
  on public.user_vaults for insert
  with check (auth.uid() = user_id);

drop policy if exists "Nguoi dung tu cap nhat kho sao luu cua minh" on public.user_vaults;
create policy "Nguoi dung tu cap nhat kho sao luu cua minh"
  on public.user_vaults for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Bảng cho chế độ Mã Đồng Bộ (Sync Key) 2 thiết bị không cần đăng nhập
-- Server chỉ lưu SHA-256(Sync Key) làm khóa chính; nội dung được mã hóa AES-256-GCM bằng chính Sync Key.
create table if not exists public.sync_rooms (
  room_hash text primary key,
  encrypted_payload text not null,
  account_count integer not null default 0,
  phone_count integer not null default 0,
  app_version text not null default '1.6.0',
  updated_at timestamptz not null default now()
);

alter table public.sync_rooms enable row level security;

drop policy if exists "Doc phong dong bo bang ma hash" on public.sync_rooms;
create policy "Doc phong dong bo bang ma hash"
  on public.sync_rooms for select
  to anon, authenticated
  using (true);

drop policy if exists "Tao phong dong bo bang ma hash" on public.sync_rooms;
create policy "Tao phong dong bo bang ma hash"
  on public.sync_rooms for insert
  to anon, authenticated
  with check (char_length(room_hash) = 64);

drop policy if exists "Cap nhat phong dong bo bang ma hash" on public.sync_rooms;
create policy "Cap nhat phong dong bo bang ma hash"
  on public.sync_rooms for update
  to anon, authenticated
  using (char_length(room_hash) = 64)
  with check (char_length(room_hash) = 64);

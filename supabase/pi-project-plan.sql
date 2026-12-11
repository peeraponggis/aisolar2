-- ============================================================================
--  Pi Project Plan — ตารางฐานข้อมูลบน Supabase (ASC Cloud)
--  ----------------------------------------------------------------------------
--  โปรแกรม: Pi Project Plan (แยกจาก Project Plan เดิม · ลุงพีสั่ง 11 ธ.ค. 2569)
--  ทีม 7 คนเห็นและแก้ทุกโครงการร่วมกัน · เข้าได้เฉพาะรายชื่อใน pi_team เท่านั้น
--  แอดมิน Pi 2 คน: lungpee0945@gmail.com · peerapong@proinventive.co.th (แก้รายชื่อทีมได้)
--
--  วิธีใช้: Supabase Dashboard (โปรเจกต์ rcaslesvgilknupqmwrp)
--          > SQL Editor > New query > วางทั้งไฟล์ > Run · รันซ้ำได้ ไม่พัง
--          ลิงก์: https://supabase.com/dashboard/project/rcaslesvgilknupqmwrp/sql/new
--
--  ⚠ ไฟล์นี้สร้างตารางใหม่เท่านั้น (pi_*) ไม่แตะตารางเดิมของ ASC Cloud /
--    Project Plan ฉบับเดิมเลย · ก่อนรัน ให้ตรวจข้อ "ตรวจหลังรัน" ท้ายไฟล์
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
--  1. รายชื่อทีมที่เข้า Pi Project Plan ได้
--     อีเมลต้องตรงกับบัญชีใน auth.users (สมัครด้วยอีเมลเดียวกันก่อน)
--     is_admin = true เฉพาะ 2 คนที่ตั้งไว้ด้านล่าง แก้รายชื่อได้
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.pi_team (
    email      text        primary key,
    is_admin   boolean     not null default false,
    note       text        not null default '',
    updated_by uuid                 references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table public.pi_team is
    'รายชื่ออีเมลที่เข้า Pi Project Plan ได้ (ทีมงาน 7 คน · แอดมิน Pi แก้รายชื่อนี้ได้)';

-- ตั้งต้น 7 คน (แอดมิน 2 คนแรก)
insert into public.pi_team (email, is_admin, note) values
    ('lungpee0945@gmail.com',        true,  'แอดมิน Pi · ลุงพี'),
    ('peerapong@proinventive.co.th', true,  'แอดมิน Pi'),
    ('athit@proinventive.co.th',     false, 'ทีมงาน'),
    ('chakphanu@proinventive.co.th', false, 'ทีมงาน'),
    ('poonsak@proinventive.co.th',   false, 'ทีมงาน'),
    ('waraporn@proinventive.co.th',  false, 'ทีมงาน'),
    ('sudarat@proinventive.co.th',   false, 'ทีมงาน')
on conflict (email) do update
    set is_admin = excluded.is_admin,
        note     = excluded.note;

-- ────────────────────────────────────────────────────────────────────────────
--  2. โครงการ (1 โครงการ = 1 แถว · data เก็บก้อน JSON เดิมทั้งก้อน)
--     project_id ใช้ id เดิมของโปรแกรม (ข้อความ) ไม่ใช่ uuid
--     ทุกคนใน pi_team อ่าน/เขียนได้ทุกโครงการ · การลบโครงการไม่อนุญาตจากหน้านี้
--     (โปรแกรม Pi ไม่ส่งคำสั่งลบแถว — ลบโครงการทำในโปรแกรมเดิม / ลบแถวที่ SQL เท่านั้น)
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.pi_projects (
    project_id  text        primary key,
    name        text        not null default '',
    data        jsonb       not null default '{}'::jsonb,
    updated_by  uuid                 references auth.users(id) on delete set null,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

create index if not exists pi_projects_updated_idx on public.pi_projects(updated_at desc);

comment on table public.pi_projects is
    'โครงการของ Pi Project Plan: data = JSON โครงการทั้งก้อน (items/weeklyReports/team/notes)';

-- ────────────────────────────────────────────────────────────────────────────
--  3. ค่ากลางของโปรแกรม: รายการตัวอย่างกลาง (id = 'sample')
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.pi_settings (
    id            text        primary key,
    sample_items  jsonb       not null default '[]'::jsonb,
    updated_by    uuid                 references auth.users(id) on delete set null,
    updated_at    timestamptz not null default now()
);

comment on table public.pi_settings is
    'ค่ากลาง Pi Project Plan (แถว sample = รายการตัวอย่างของทีม)';

-- ────────────────────────────────────────────────────────────────────────────
--  4. ฟังก์ชันตรวจสิทธิ์ (security definer ข้าม RLS เพื่อไม่ให้วน)
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.pi_is_team()
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.pi_team t
        where t.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;

create or replace function public.pi_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.pi_team t
        where t.email = lower(coalesce(auth.jwt() ->> 'email', ''))
          and t.is_admin
    );
$$;

revoke all on function public.pi_is_team()  from public, anon;
revoke all on function public.pi_is_admin() from public, anon;
grant  execute on function public.pi_is_team()  to authenticated;
grant  execute on function public.pi_is_admin() to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
--  5. RLS
--     pi_team: ทีมอ่านรายชื่อได้ · แอดมิน Pi แก้ได้
--     pi_projects / pi_settings: ทีม 7 คนอ่าน+เขียนร่วมกัน (ไม่มี delete)
-- ────────────────────────────────────────────────────────────────────────────
alter table public.pi_team      enable row level security;
alter table public.pi_projects  enable row level security;
alter table public.pi_settings  enable row level security;

drop policy if exists pi_team_select on public.pi_team;
create policy pi_team_select on public.pi_team
    for select to authenticated using (public.pi_is_team());

drop policy if exists pi_team_write on public.pi_team;
create policy pi_team_write on public.pi_team
    for all to authenticated
    using (public.pi_is_admin()) with check (public.pi_is_admin());

drop policy if exists pi_projects_select on public.pi_projects;
create policy pi_projects_select on public.pi_projects
    for select to authenticated using (public.pi_is_team());

drop policy if exists pi_projects_write on public.pi_projects;
create policy pi_projects_write on public.pi_projects
    for insert to authenticated with check (public.pi_is_team());

drop policy if exists pi_projects_update on public.pi_projects;
create policy pi_projects_update on public.pi_projects
    for update to authenticated
    using (public.pi_is_team()) with check (public.pi_is_team());

-- ไม่มี policy delete ให้ pi_projects โดยตั้งใจ (กันลบโครงการจากเว็บ)

drop policy if exists pi_settings_select on public.pi_settings;
create policy pi_settings_select on public.pi_settings
    for select to authenticated using (public.pi_is_team());

drop policy if exists pi_settings_write on public.pi_settings;
create policy pi_settings_write on public.pi_settings
    for all to authenticated
    using (public.pi_is_team()) with check (public.pi_is_team());

-- ── ตรวจหลังรัน (ทุกคอลัมน์ ผ่าน เป็น boolean ให้ตรงชนิดกัน) ─────────────────
select 'ตาราง pi_team'        as รายการ, to_regclass('public.pi_team') is not null        as ผ่าน
union all
select 'ตาราง pi_projects',               to_regclass('public.pi_projects') is not null
union all
select 'ตาราง pi_settings',               to_regclass('public.pi_settings') is not null
union all
select 'RLS pi_team เปิดแล้ว',            relrowsecurity from pg_class where oid = 'public.pi_team'::regclass
union all
select 'ฟังก์ชัน pi_is_team',             exists (select 1 from pg_proc where proname = 'pi_is_team')
union all
select 'ฟังก์ชัน pi_is_admin',            exists (select 1 from pg_proc where proname = 'pi_is_admin')
union all
select 'จำนวนทีม = 7',                    (select count(*) from public.pi_team) = 7;

-- รายชื่อหลังรัน (ตรวจตาด้วย)
select email, is_admin, note from public.pi_team order by is_admin desc, email;

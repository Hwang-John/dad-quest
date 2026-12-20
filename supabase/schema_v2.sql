-- =====================================================================
-- v2: 범용 버전 (맞춤 정보 · 지역 혜택 · 휴직 조건)
-- schema.sql 다음에 실행하세요. 여러 번 실행해도 안전해요.
-- =====================================================================

-- 1) 가족 공간 맞춤 정보
alter table public.households
  add column if not exists due_date date,
  add column if not exists baby_sex text check (baby_sex in ('girl','boy','unknown')),
  add column if not exists birth_order smallint not null default 1 check (birth_order between 1 and 3),
  add column if not exists sido text check (sido is null or char_length(sido) <= 20),
  add column if not exists sigungu text check (sigungu is null or char_length(sigungu) <= 30),
  add column if not exists nickname text check (nickname is null or char_length(nickname) <= 20),
  add column if not exists leave_profile jsonb
    check (leave_profile is null or (jsonb_typeof(leave_profile) = 'object' and pg_column_size(leave_profile) < 4000));

create or replace function public.update_household_profile(
  p_due date, p_sex text, p_order int, p_sido text, p_sigungu text, p_nickname text)
returns void language plpgsql security definer set search_path = ''
as $$ declare hid uuid; begin
  select household_id into hid from public.household_members where user_id = (select auth.uid());
  if hid is null then raise exception '가족 공간에 먼저 참여해 주세요'; end if;
  if p_due is null or p_due < current_date - 400 or p_due > current_date + 300 then
    raise exception '출산 예정일을 확인해 주세요';
  end if;
  if p_sex not in ('girl','boy','unknown') then raise exception '성별 값을 확인해 주세요'; end if;
  if p_order not between 1 and 3 then raise exception '몇째 아이인지 확인해 주세요'; end if;
  if coalesce(trim(p_sido),'') = '' then raise exception '사는 지역을 골라 주세요'; end if;
  update public.households set
    due_date = p_due, baby_sex = p_sex, birth_order = p_order,
    sido = left(trim(p_sido), 20), sigungu = nullif(left(trim(coalesce(p_sigungu,'')), 30), ''),
    nickname = nullif(left(trim(coalesce(p_nickname,'')), 20), '')
  where id = hid;
end $$;

create or replace function public.update_leave_profile(p jsonb)
returns void language plpgsql security definer set search_path = ''
as $$ declare hid uuid; begin
  select household_id into hid from public.household_members where user_id = (select auth.uid());
  if hid is null then raise exception '가족 공간에 먼저 참여해 주세요'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) >= 4000 then
    raise exception '휴가 정보 형식이 올바르지 않아요';
  end if;
  update public.households set leave_profile = p where id = hid;
end $$;

revoke all on function public.update_household_profile(date,text,int,text,text,text), public.update_leave_profile(jsonb) from public, anon;
grant execute on function public.update_household_profile(date,text,int,text,text,text), public.update_leave_profile(jsonb) to authenticated;

-- 2) 정부24 혜택 캐시 (Edge Function sync-benefits가 매일 채워요. 쓰기는 서버만)
create table if not exists public.region_benefits (
  service_id text primary key, name text not null, field text, summary text, target text, criteria text,
  support text, apply_method text, deadline text, support_type text, org_name text, org_type text, org_code text,
  sido text, sigungu text, scope text check (scope in ('national','sido','sigungu')),
  dept text, phone text, receive_org text, detail_url text, modified_at text,
  synced_at timestamptz not null default now());
create index if not exists region_benefits_scope on public.region_benefits(scope, sido, sigungu);

create table if not exists public.regions (
  org_code text primary key, sido text not null, sigungu text, synced_at timestamptz not null default now());
create index if not exists regions_sido on public.regions(sido);

create table if not exists public.sync_runs (
  id bigint generated always as identity primary key, started_at timestamptz not null default now(),
  finished_at timestamptz, ok boolean, fetched int, kept int, note text);

alter table public.region_benefits enable row level security;
alter table public.regions enable row level security;
alter table public.sync_runs enable row level security;
drop policy if exists rb_select on public.region_benefits;
create policy rb_select on public.region_benefits for select to authenticated using (true);
drop policy if exists regions_select on public.regions;
create policy regions_select on public.regions for select to authenticated using (true);
revoke all on public.region_benefits, public.regions, public.sync_runs from anon;
revoke insert, update, delete on public.region_benefits, public.regions from authenticated;
revoke all on public.sync_runs from authenticated;

-- 3) 매일 새벽 4시 17분(KST) 자동 동기화
--    Edge Function 비밀값 DATA_GO_KR_KEY (공공데이터포털 '행정안전부_대한민국 공공서비스(혜택) 정보' 인증키) 필요
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
-- select cron.schedule('sync-benefits-daily', '17 19 * * *', $$
--   select net.http_get(url := 'https://<프로젝트>.supabase.co/functions/v1/sync-benefits',
--     headers := '{"Authorization":"Bearer <anon 키>"}'::jsonb, timeout_milliseconds := 150000); $$);

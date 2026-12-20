-- =====================================================================
-- 아빠 출산 준비 퀘스트 · Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다.
--
-- 보안 원칙
--  1. 모든 테이블에 RLS(행 수준 보안)를 켜고, "같은 가족 공간 구성원"만
--     읽고 쓸 수 있게 합니다. 로그인하지 않은 사용자(anon)는 아무것도 못 봅니다.
--  2. 내부 확인 함수는 API에 노출되지 않는 private 스키마에 둡니다.
--     가족 공간 생성·참여는 아래 함수(RPC)로만 가능합니다. 테이블에 직접
--     INSERT 해서 남의 가족 공간에 끼어드는 것을 막습니다.
--  3. 초대 코드는 무작위 10자리이며 7일 뒤 만료되고, 공간당 최대 4명입니다.
--  4. 작성자·수정 시각은 서버(트리거)가 기록하므로 클라이언트가 위조할 수 없습니다.
-- =====================================================================

-- ---------- 테이블 ----------
create table if not exists public.households (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 1 and 40),
  invite_code       text not null unique,
  invite_expires_at timestamptz not null default now() + interval '7 days',
  created_by        uuid not null references auth.users(id) on delete cascade,
  created_at        timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null default 'member' check (role in ('owner','member')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
-- 한 계정은 한 가족 공간에만 속합니다.
create unique index if not exists household_members_one_per_user on public.household_members(user_id);

create table if not exists public.mission_state (
  household_id uuid not null references public.households(id) on delete cascade,
  mission_id   text not null check (mission_id ~ '^([a-z][0-9]{1,3}|u:[0-9a-f-]{36})$'),
  done         boolean not null default false,
  done_at      timestamptz,
  memo         text check (memo is null or char_length(memo) <= 2000),
  flag         boolean not null default false,
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz not null default now(),
  primary key (household_id, mission_id)
);

create table if not exists public.custom_missions (
  id           uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  cat          text not null check (cat ~ '^[a-h]$'),
  dl           text not null check (dl in ('j11','j25','f8','f22','m8','due','after')),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists custom_missions_household on public.custom_missions(household_id);

create table if not exists public.weekly_checks (
  household_id uuid not null references public.households(id) on delete cascade,
  week         date not null,
  checked_by   uuid references auth.users(id) on delete set null,
  checked_at   timestamptz not null default now(),
  primary key (household_id, week)
);

-- ---------- 내부 함수 (API에 노출되지 않는 private 스키마) ----------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = (select auth.uid())
  );
$$;

create or replace function private.gen_invite_code()
returns text language sql volatile set search_path = ''
as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
$$;

-- 작성자/시각을 서버에서 기록
create or replace function public.stamp_mission_state()
returns trigger language plpgsql set search_path = ''
as $$ begin
  new.updated_by := (select auth.uid());
  new.updated_at := now();
  return new;
end $$;

create or replace function public.stamp_custom_mission()
returns trigger language plpgsql set search_path = ''
as $$ declare n int; begin
  new.created_by := (select auth.uid());
  new.created_at := now();
  select count(*) into n from public.custom_missions where household_id = new.household_id;
  if n >= 200 then raise exception '직접 추가한 미션은 200개까지 만들 수 있어요'; end if;
  return new;
end $$;

create or replace function public.stamp_weekly_check()
returns trigger language plpgsql set search_path = ''
as $$ begin
  new.checked_by := (select auth.uid());
  new.checked_at := now();
  return new;
end $$;

drop trigger if exists trg_stamp_mission_state on public.mission_state;
create trigger trg_stamp_mission_state before insert or update on public.mission_state
  for each row execute function public.stamp_mission_state();
drop trigger if exists trg_stamp_custom_mission on public.custom_missions;
create trigger trg_stamp_custom_mission before insert on public.custom_missions
  for each row execute function public.stamp_custom_mission();
drop trigger if exists trg_stamp_weekly_check on public.weekly_checks;
create trigger trg_stamp_weekly_check before insert or update on public.weekly_checks
  for each row execute function public.stamp_weekly_check();

-- ---------- 가족 공간 RPC ----------
create or replace function public.create_household(p_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$ declare hid uuid; uid uuid := (select auth.uid()); begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from public.household_members where user_id = uid) then
    raise exception '이미 가족 공간에 참여하고 있어요';
  end if;
  insert into public.households (name, invite_code, created_by)
  values (left(coalesce(nullif(trim(p_name), ''), '우리 가족'), 40), private.gen_invite_code(), uid)
  returning id into hid;
  insert into public.household_members (household_id, user_id, role) values (hid, uid, 'owner');
  return hid;
end $$;

create or replace function public.join_household(p_code text)
returns uuid language plpgsql security definer set search_path = ''
as $$ declare hid uuid; uid uuid := (select auth.uid()); n int; begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from public.household_members where user_id = uid) then
    raise exception '이미 가족 공간에 참여하고 있어요';
  end if;
  select id into hid from public.households
   where invite_code = upper(trim(p_code)) and invite_expires_at > now();
  if hid is null then raise exception '초대 코드가 맞지 않거나 만료됐어요'; end if;
  select count(*) into n from public.household_members where household_id = hid;
  if n >= 4 then raise exception '이 가족 공간은 인원이 가득 찼어요'; end if;
  insert into public.household_members (household_id, user_id, role) values (hid, uid, 'member');
  return hid;
end $$;

create or replace function public.regenerate_invite()
returns text language plpgsql security definer set search_path = ''
as $$ declare hid uuid; code text; begin
  select household_id into hid from public.household_members
   where user_id = (select auth.uid()) and role = 'owner';
  if hid is null then raise exception '가족 공간을 만든 사람만 코드를 바꿀 수 있어요'; end if;
  code := private.gen_invite_code();
  update public.households set invite_code = code, invite_expires_at = now() + interval '7 days' where id = hid;
  return code;
end $$;

-- ---------- 권한 ----------
revoke all on function private.is_member(uuid), private.gen_invite_code() from public, anon, authenticated;
grant execute on function private.is_member(uuid) to authenticated;
revoke all on function public.create_household(text), public.join_household(text), public.regenerate_invite() from public, anon;
grant execute on function public.create_household(text), public.join_household(text), public.regenerate_invite() to authenticated;
revoke all on function public.stamp_mission_state(), public.stamp_custom_mission(), public.stamp_weekly_check() from public, anon, authenticated;

revoke all on public.households, public.household_members, public.mission_state,
  public.custom_missions, public.weekly_checks from anon;
-- 가족 공간과 구성원은 RPC로만 바꿀 수 있습니다.
revoke insert, update, delete on public.households, public.household_members from authenticated;

-- ---------- RLS ----------
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.mission_state     enable row level security;
alter table public.custom_missions   enable row level security;
alter table public.weekly_checks     enable row level security;

drop policy if exists hh_select on public.households;
create policy hh_select on public.households for select to authenticated
  using (private.is_member(id));

drop policy if exists hm_select on public.household_members;
create policy hm_select on public.household_members for select to authenticated
  using (private.is_member(household_id));

do $$ declare t text; begin
  foreach t in array array['mission_state','custom_missions','weekly_checks'] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated using (private.is_member(household_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (private.is_member(household_id))', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (private.is_member(household_id)) with check (private.is_member(household_id))', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated using (private.is_member(household_id))', t, t);
  end loop;
end $$;

-- ---------- 실시간 동기화 ----------
do $$ declare t text; begin
  foreach t in array array['mission_state','custom_missions','weekly_checks'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

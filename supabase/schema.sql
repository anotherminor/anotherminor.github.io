-- ============================================================
-- minorupdates.com Supabase Schema (Idempotent SSOT)
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- 앞으로 public 스키마에 새로 만드는 객체에 anon·authenticated 기본 권한이
-- 자동 부여되지 않도록 기본 권한을 먼저 회수한다. 명시적 GRANT가 있는 객체만 열린다.
alter default privileges in schema public revoke all on tables    from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
-- 새 함수의 PUBLIC 실행 권한은 전역 기본값이라 스키마 단위로는 회수되지 않는다.
-- 이후 이 역할이 만드는 함수는 어느 스키마든 필요한 역할에 직접 GRANT해야 한다.
alter default privileges revoke execute on functions from public;

-- ============================================================
-- 1. 테이블 및 제약 조건
-- ============================================================

-- 실제 공개된 포스트 슬러그 허용 목록 (sync-posts Edge Function이 갱신)
create table if not exists public.published_posts (
  slug         text        primary key,
  is_published boolean     not null default true,
  synced_at    timestamptz not null default now(),
  constraint published_posts_slug_format_chk
    check (char_length(slug) <= 200 and slug ~ '^/posts/[a-z0-9]+(-[a-z0-9]+)*/$')
);

create table if not exists public.page_views (
  slug  text    primary key,
  count integer not null default 0
);

create table if not exists public.page_likes (
  slug  text    primary key,
  count integer not null default 0
);

-- 좋아요 한 번에 한 행. 누가 눌렀는지는 브라우저가 글마다 만든 임의 번호(like_id)의 해시로만 구분한다.
-- network_hash는 한 회선의 무더기 좋아요를 막는 데만 쓰고 24시간이 지나면 비운다.
create table if not exists public.post_like_actors (
  slug         text        not null,
  actor_hash   text        not null,
  network_hash text,
  created_at   timestamptz not null default now(),
  primary key (slug, actor_hash)
);

create index if not exists post_like_actors_network_idx
  on public.post_like_actors (network_hash, created_at)
  where network_hash is not null;

create table if not exists public.comments (
  id              uuid        primary key default gen_random_uuid(),
  slug            text        not null,
  name            text        not null,
  content         text        not null,
  password_hash   text        not null,
  password_salt   text        not null,
  created_at      timestamptz not null default now(),
  failed_attempts smallint    not null default 0,
  locked_until    timestamptz
);

-- 기존 운영 테이블에 누락된 컬럼·기본값·제약 조건을 멱등하게 보강한다.
alter table public.comments add column if not exists failed_attempts smallint not null default 0;
alter table public.comments add column if not exists locked_until timestamptz;
alter table public.comments alter column password_salt drop default;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'page_views_count_nonneg_chk' and conrelid = 'public.page_views'::regclass
  ) then
    alter table public.page_views
      add constraint page_views_count_nonneg_chk check (count >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'page_likes_count_nonneg_chk' and conrelid = 'public.page_likes'::regclass
  ) then
    alter table public.page_likes
      add constraint page_likes_count_nonneg_chk check (count >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_slug_format_chk' and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_slug_format_chk
        check (char_length(slug) <= 200 and slug ~ '^/posts/[a-z0-9]+(-[a-z0-9]+)*/$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_name_len_chk' and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_name_len_chk
        check (
          name ~ '\S'
          and char_length(name) <= 20
          and name !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]'
        );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_content_len_chk' and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_content_len_chk
        check (
          content ~ '\S'
          and char_length(content) <= 500
          and content !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]'
        );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_password_hash_chk' and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_password_hash_chk
        check (password_hash ~ '^pbkdf2_sha256\$210000\$[0-9a-f]{64}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_password_salt_chk' and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_password_salt_chk
        check (
          char_length(password_salt) between 16 and 64
          and password_salt ~ '^[A-Za-z0-9_-]+$'
        );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'comments_failed_attempts_chk' and conrelid = 'public.comments'::regclass
  ) then
    alter table public.comments
      add constraint comments_failed_attempts_chk check (failed_attempts >= 0);
  end if;
end $$;

create index if not exists comments_slug_created_at_idx
  on public.comments (slug, created_at);

-- 요청자 IP를 원문 저장 없이 단방향 해시로 바꾸기 위한 내부 비밀 솔트(pepper)와 속도 제한 기록
create table if not exists public.rate_limit_secret (
  id         boolean     primary key default true,
  pepper     text        not null default encode(extensions.gen_random_bytes(32), 'hex'),
  created_at timestamptz not null default now(),
  constraint rate_limit_secret_singleton check (id)
);

create table if not exists public.rate_limit_events (
  id         bigserial   primary key,
  action     text        not null,
  actor_hash text        not null,
  target     text        not null default '',
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_lookup_idx
  on public.rate_limit_events (action, actor_hash, created_at desc);

create index if not exists rate_limit_events_target_idx
  on public.rate_limit_events (action, actor_hash, target, created_at desc);

create index if not exists rate_limit_events_created_at_idx
  on public.rate_limit_events (created_at);

-- Keep-Alive 전용 싱글턴 테이블 (활성 신호 외 재활용 금지 — ADR 004)
create table if not exists public.keep_alive_state (
  id         boolean     primary key default true,
  last_ping  timestamptz not null default now(),
  constraint keep_alive_state_singleton check (id)
);

-- ============================================================
-- 2. RLS 및 정책 (익명 블로그 구조: anon 역할만 필요한 범위로 허용)
-- ============================================================

alter table public.published_posts   enable row level security;
alter table public.page_views        enable row level security;
alter table public.page_likes        enable row level security;
alter table public.post_like_actors  enable row level security;
alter table public.comments          enable row level security;
alter table public.rate_limit_secret enable row level security;
alter table public.rate_limit_events enable row level security;
alter table public.keep_alive_state  enable row level security;

drop policy if exists "public read"   on public.page_views;
drop policy if exists "anon read"     on public.page_views;
create policy "anon read" on public.page_views for select to anon using (true);

drop policy if exists "public read"   on public.page_likes;
drop policy if exists "anon read"     on public.page_likes;
create policy "anon read" on public.page_likes for select to anon using (true);

drop policy if exists "public read"   on public.comments;
drop policy if exists "public insert" on public.comments;
drop policy if exists "anon read"     on public.comments;
drop policy if exists "anon insert"   on public.comments;
create policy "anon read"   on public.comments for select to anon using (true);
create policy "anon insert" on public.comments for insert to anon with check (true);

-- ============================================================
-- 3. 내부 보조 함수 및 공개/서비스 RPC 함수
-- ============================================================

-- 요청 헤더(PostgREST) 또는 Edge Function이 넘긴 IP를 서버 전용 pepper로 단방향 해싱한다.
-- IPv6는 한 회선이 /64 대역 전체를 쓰므로 대역 단위로 묶고, IP로 읽을 수 없는 값은 모두 'unknown'으로 모은다.
create or replace function public.client_actor_hash(override_ip text default null)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_headers jsonb;
  v_ip      text;
  v_addr    inet;
  v_pepper  text;
begin
  if override_ip is not null and btrim(override_ip) <> '' then
    v_ip := btrim(override_ip);
  else
    begin
      v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then
      v_headers := null;
    end;

    if v_headers is not null then
      v_ip := coalesce(
        nullif(btrim(v_headers->>'cf-connecting-ip'), ''),
        nullif(btrim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), '')
      );
    end if;
  end if;

  begin
    v_addr := regexp_replace(v_ip, '^::ffff:(?=\d+\.)', '', 'i')::inet;
    v_ip := case
      when family(v_addr) = 6 then network(set_masklen(v_addr, 64))::text
      else host(v_addr)
    end;
  exception when others then
    v_ip := null;
  end;
  v_ip := coalesce(v_ip, 'unknown');

  insert into public.rate_limit_secret (id)
  values (true)
  on conflict (id) do nothing;

  select pepper into v_pepper
  from public.rate_limit_secret
  where id = true;

  return encode(extensions.digest(v_pepper || ':' || v_ip, 'sha256'), 'hex');
end;
$$;

-- 슬라이딩 윈도우 속도 제한 및 만료 이벤트(24시간 경과) 소량 정리
create or replace function public.consume_rate_limit(
  p_action    text,
  p_actor     text,
  p_target    text,
  p_window    interval,
  p_max_count integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_action || ':' || p_actor || ':' || coalesce(p_target, '')));

  delete from public.rate_limit_events
  where id in (
    select id
    from public.rate_limit_events
    where created_at < now() - interval '24 hours'
    limit 100
    for update skip locked
  );

  select count(*)::integer into v_recent
  from public.rate_limit_events
  where action = p_action
    and actor_hash = p_actor
    and (p_target is null or p_target = '' or target = p_target)
    and created_at >= now() - p_window;

  if v_recent >= p_max_count then
    return false;
  end if;

  insert into public.rate_limit_events (action, actor_hash, target)
  values (p_action, p_actor, coalesce(p_target, ''));

  return true;
end;
$$;

-- 조회수 증가: 실제 공개 글만 허용하며, 동일 요청자의 30분 내 반복 열람·분당 과다 호출은 중복 가산하지 않는다.
create or replace function public.increment_views(page_slug text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor   text;
  new_count integer;
begin
  if page_slug is null
     or char_length(page_slug) > 200
     or page_slug !~ '^/posts/[a-z0-9]+(-[a-z0-9]+)*/$'
     or not exists (
       select 1 from public.published_posts p
       where p.slug = page_slug and p.is_published
     )
  then
    raise exception 'unpublished or unknown post slug' using errcode = '22023';
  end if;

  v_actor := public.client_actor_hash();

  if not public.consume_rate_limit('view_dedup', v_actor, page_slug, interval '30 minutes', 1)
     or not public.consume_rate_limit('view_burst', v_actor, '', interval '1 minute', 60)
  then
    select coalesce((select pv.count from public.page_views pv where pv.slug = page_slug), 0)
      into new_count;
    return new_count;
  end if;

  insert into public.page_views (slug, count)
  values (page_slug, 1)
  on conflict (slug)
  do update set count = public.page_views.count + 1
  returning count into new_count;

  return new_count;
end;
$$;

-- 좋아요 토글: 사람은 like_id로, 남용은 접속 회선(IP 해시)으로 따로 판단한다.
-- 본인의 like_id로 누른 좋아요는 회선이 바뀌거나 제한에 걸려 있어도 언제나 취소할 수 있다.
-- like_id를 보내지 않는 옛 화면(인자 2개)에는 새로고침을 안내한다.
drop function if exists public.toggle_like(text, integer);

create or replace function public.toggle_like(page_slug text, delta integer, like_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor         text;
  v_network       text;
  v_post_likes    integer;
  v_network_likes integer;
  new_count       integer;
begin
  if delta is null or delta not in (1, -1) then
    raise exception 'delta must be 1 or -1' using errcode = '22023';
  end if;

  if page_slug is null
     or char_length(page_slug) > 200
     or page_slug !~ '^/posts/[a-z0-9]+(-[a-z0-9]+)*/$'
     or not exists (
       select 1 from public.published_posts p
       where p.slug = page_slug and p.is_published
     )
  then
    raise exception 'unpublished or unknown post slug' using errcode = '22023';
  end if;

  if like_id is null then
    raise exception '화면을 새로고침한 뒤 다시 시도해주세요.' using errcode = 'P0001';
  end if;

  v_actor := encode(sha256(convert_to(page_slug || ':' || like_id::text, 'UTF8')), 'hex');

  if delta = -1 then
    delete from public.post_like_actors
    where slug = page_slug and actor_hash = v_actor;

    if found then
      update public.page_likes
      set count = greatest(0, count - 1)
      where slug = page_slug
      returning count into new_count;
      return coalesce(new_count, 0);
    end if;
  elsif not exists (
    select 1 from public.post_like_actors
    where slug = page_slug and actor_hash = v_actor
  ) then
    v_network := public.client_actor_hash();

    -- 이 제한이 잡는 잠금이 끝까지 유지되어, 같은 회선의 아래 개수 확인도 한 번에 하나씩 처리된다.
    if not public.consume_rate_limit('like_burst', v_network, '', interval '1 minute', 20) then
      raise exception '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' using errcode = 'P0001';
    end if;

    update public.post_like_actors
    set network_hash = null
    where (slug, actor_hash) in (
      select a.slug, a.actor_hash
      from public.post_like_actors a
      where a.network_hash is not null and a.created_at < now() - interval '24 hours'
      limit 100
      for update skip locked
    );

    -- 취소한 좋아요는 행이 없으므로 세지 않는다. 눌렀다 취소하기를 반복해도 한도가 줄지 않는다.
    select count(*) filter (where slug = page_slug), count(*)
      into v_post_likes, v_network_likes
    from public.post_like_actors
    where network_hash = v_network and created_at >= now() - interval '24 hours';

    if v_post_likes >= 10 or v_network_likes >= 100 then
      raise exception '같은 네트워크에서 좋아요를 너무 많이 눌렀습니다. 내일 다시 시도해주세요.' using errcode = 'P0001';
    end if;

    insert into public.post_like_actors (slug, actor_hash, network_hash)
    values (page_slug, v_actor, v_network)
    on conflict (slug, actor_hash) do nothing;

    if found then
      insert into public.page_likes (slug, count)
      values (page_slug, 1)
      on conflict (slug)
      do update set count = public.page_likes.count + 1
      returning count into new_count;
      return new_count;
    end if;
  end if;

  select coalesce((select pl.count from public.page_likes pl where pl.slug = page_slug), 0)
    into new_count;
  return new_count;
end;
$$;

-- 댓글 등록 보호 트리거: 공개 글 여부, 서버 타임스탬프/UUID 강제, 도배·중복 방지
create or replace function public.guard_comment_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
begin
  if NEW.slug is null
     or not exists (
       select 1 from public.published_posts p
       where p.slug = NEW.slug and p.is_published
     )
  then
    raise exception 'unpublished or unknown post slug' using errcode = '22023';
  end if;

  -- 이미 열려 있던 옛 화면은 SHA-256 해시를 보낸다.
  if NEW.password_hash ~ '^[0-9a-f]{64}$' then
    raise exception '화면을 새로고침한 뒤 다시 시도해주세요.' using errcode = 'P0001';
  end if;

  NEW.id := gen_random_uuid();
  NEW.name := btrim(NEW.name);
  NEW.content := btrim(NEW.content);
  NEW.created_at := now();
  NEW.failed_attempts := 0;
  NEW.locked_until := null;

  v_actor := public.client_actor_hash();

  if not public.consume_rate_limit('comment_cooldown', v_actor, '', interval '15 seconds', 1)
     or not public.consume_rate_limit('comment_window', v_actor, '', interval '10 minutes', 5)
     or not public.consume_rate_limit('comment_global', 'global', '', interval '1 minute', 20)
  then
    raise exception '댓글을 너무 빠르게 등록하고 있습니다. 잠시 후 다시 시도해주세요.' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.comments c
    where c.slug = NEW.slug
      and c.content = NEW.content
      and c.created_at >= now() - interval '10 minutes'
  ) then
    raise exception '같은 내용의 댓글이 이미 등록되었습니다.' using errcode = 'P0001';
  end if;

  return NEW;
end;
$$;

drop trigger if exists comments_guard_insert_trg on public.comments;
create trigger comments_guard_insert_trg
  before insert on public.comments
  for each row
  execute function public.guard_comment_insert();

-- 댓글 삭제 시도 원자적 차감 및 잠금 (Edge Function 전용: 5회 실패 시 15분 잠금, IP별 5분당 10회 제한)
create or replace function public.claim_comment_delete_attempt(
  p_id        uuid,
  p_client_ip text default null
)
returns table (
  status          text,
  password_hash   text,
  password_salt   text,
  failed_attempts smallint,
  locked_until    timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
  v_row   public.comments%rowtype;
  v_next  smallint;
  v_lock  timestamptz;
begin
  v_actor := public.client_actor_hash(p_client_ip);

  if not public.consume_rate_limit('comment_del_ip', v_actor, '', interval '5 minutes', 10) then
    return query select 'rate_limited'::text, null::text, null::text, 0::smallint, null::timestamptz;
    return;
  end if;

  select * into v_row
  from public.comments c
  where c.id = p_id
  for update;

  if not found then
    return query select 'not_found'::text, null::text, null::text, 0::smallint, null::timestamptz;
    return;
  end if;

  if v_row.locked_until is not null and v_row.locked_until > now() then
    return query select 'locked'::text, null::text, null::text, v_row.failed_attempts, v_row.locked_until;
    return;
  end if;

  if v_row.locked_until is not null and v_row.locked_until <= now() then
    v_next := 1;
  else
    v_next := v_row.failed_attempts + 1;
  end if;

  if v_next >= 5 then
    v_lock := now() + interval '15 minutes';
  else
    v_lock := null;
  end if;

  update public.comments c
  set failed_attempts = v_next,
      locked_until = v_lock
  where c.id = p_id;

  return query select 'ok'::text, v_row.password_hash, v_row.password_salt, v_next, v_lock;
end;
$$;

-- sync-posts Edge Function 호출 빈도 제한 (외부 반복 호출로 인한 사이트 조회 남용 방지)
create or replace function public.check_sync_rate_limit(
  p_mode      text,
  p_client_ip text default null,
  p_slug      text default ''
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
begin
  if p_mode = 'sitemap' then
    return public.consume_rate_limit('sync_sitemap', 'global', '', interval '30 seconds', 1);
  end if;

  v_actor := public.client_actor_hash(p_client_ip);
  if not public.consume_rate_limit('sync_slug_ip', v_actor, '', interval '1 minute', 10) then
    return false;
  end if;

  if p_slug is not null and p_slug <> '' then
    if not public.consume_rate_limit('sync_slug_target', 'global', p_slug, interval '30 seconds', 1) then
      return false;
    end if;
  end if;

  return true;
end;
$$;

-- Keep-Alive (무료 플랜 일시정지 방지 — ADR 004)
create or replace function public.keep_alive()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  pinged_at timestamptz;
begin
  insert into public.keep_alive_state (id, last_ping)
  values (true, now())
  on conflict (id) do update set last_ping = excluded.last_ping
  returning last_ping into pinged_at;

  return pinged_at;
end;
$$;

-- ============================================================
-- 4. 최소 권한 원칙(Least Privilege) 테이블·열·함수 권한 정리
-- ============================================================

revoke all on
  public.published_posts,
  public.page_views,
  public.page_likes,
  public.post_like_actors,
  public.comments,
  public.rate_limit_secret,
  public.rate_limit_events,
  public.keep_alive_state
from public, anon, authenticated;

revoke all on all sequences in schema public from public, anon, authenticated;

grant select on public.page_views to anon;
grant select on public.page_likes to anon;

-- 댓글은 공개 5개 열만 SELECT 허용, 작성 시에는 입력 5개 열만 INSERT 허용 (id·created_at·잠금 열 변조 차단)
grant select (id, slug, name, content, created_at) on public.comments to anon;
grant insert (slug, name, content, password_hash, password_salt) on public.comments to anon;

grant all on
  public.published_posts,
  public.page_views,
  public.page_likes,
  public.post_like_actors,
  public.comments,
  public.rate_limit_secret,
  public.rate_limit_events,
  public.keep_alive_state
to service_role;

grant usage, select on all sequences in schema public to service_role;

-- 함수 실행 권한: 기존 pg_default_acl로 부여된 authenticated·service_role·public 권한까지 모두 먼저 회수
revoke all on function public.client_actor_hash(text)                           from public, anon, authenticated, service_role;
revoke all on function public.consume_rate_limit(text, text, text, interval, integer) from public, anon, authenticated, service_role;
revoke all on function public.guard_comment_insert()                            from public, anon, authenticated, service_role;
revoke all on function public.increment_views(text)                             from public, anon, authenticated, service_role;
revoke all on function public.toggle_like(text, integer, uuid)                  from public, anon, authenticated, service_role;
revoke all on function public.claim_comment_delete_attempt(uuid, text)          from public, anon, authenticated, service_role;
revoke all on function public.check_sync_rate_limit(text, text, text)           from public, anon, authenticated, service_role;
revoke all on function public.keep_alive()                                      from public, anon, authenticated, service_role;

grant execute on function public.increment_views(text)                    to anon;
grant execute on function public.toggle_like(text, integer, uuid)         to anon;
grant execute on function public.keep_alive()                             to anon;
grant execute on function public.claim_comment_delete_attempt(uuid, text) to service_role;
grant execute on function public.check_sync_rate_limit(text, text, text)  to service_role;

-- ============================================================
-- 5. 새 댓글·좋아요 이메일 알림 (발송은 notify-reactions Edge Function)
-- ============================================================

-- 보낼 알림 대기열. 댓글 본문은 복사하지 않고 발송할 때 comments에서 읽는다.
create table if not exists public.notification_queue (
  id         bigserial   primary key,
  kind       text        not null check (kind in ('comment', 'like')),
  slug       text        not null,
  comment_id uuid,
  actor_hash text,
  created_at timestamptz not null default now(),
  batch_id   uuid,
  claimed_at timestamptz,
  sent_at    timestamptz
);

create index if not exists notification_queue_unsent_idx
  on public.notification_queue (created_at) where sent_at is null;
create index if not exists notification_queue_like_idx
  on public.notification_queue (slug, actor_hash) where kind = 'like';

alter table public.notification_queue enable row level security;
revoke all on public.notification_queue from public, anon, authenticated, service_role;
revoke all on sequence public.notification_queue_id_seq from public, anon, authenticated, service_role;

-- 알림 기록이 실패해도 댓글 등록과 좋아요는 그대로 성공해야 하므로 오류를 경고로만 남긴다.
create or replace function public.queue_comment_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notification_queue (kind, slug, comment_id)
  values ('comment', NEW.slug, NEW.id);
  return null;
exception when others then
  raise warning 'comment notification not queued: %', sqlstate;
  return null;
end;
$$;

-- 발송 전에 취소한 좋아요는 빼고, 같은 브라우저가 24시간 안에 다시 누른 좋아요는 알리지 않는다.
create or replace function public.queue_like_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'DELETE' then
    delete from public.notification_queue
    where kind = 'like' and slug = OLD.slug and actor_hash = OLD.actor_hash and batch_id is null;
  elsif not exists (
    select 1 from public.notification_queue
    where kind = 'like' and slug = NEW.slug and actor_hash = NEW.actor_hash
      and created_at >= now() - interval '24 hours'
  ) then
    insert into public.notification_queue (kind, slug, actor_hash)
    values ('like', NEW.slug, NEW.actor_hash);
  end if;
  return null;
exception when others then
  raise warning 'like notification not queued: %', sqlstate;
  return null;
end;
$$;

drop trigger if exists comments_notify_trg on public.comments;
create trigger comments_notify_trg
  after insert on public.comments
  for each row execute function public.queue_comment_notification();

drop trigger if exists post_like_actors_notify_trg on public.post_like_actors;
create trigger post_like_actors_notify_trg
  after insert or delete on public.post_like_actors
  for each row execute function public.queue_like_notification();

-- 호출 암호는 Vault에만 있다. 함수 주소를 아는 외부인이 불러도 여기서 막힌다.
create or replace function public.assert_notify_secret(p_secret text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_secret is null or not exists (
    select 1 from vault.decrypted_secrets
    where name = 'notify_secret' and decrypted_secret = p_secret
  ) then
    raise exception 'invalid notify secret' using errcode = '42501';
  end if;
end;
$$;

-- 보낼 묶음 하나를 점유해 돌려준다. 4분 넘게 완료되지 않은 묶음은 같은 번호로 다시 내주고,
-- 24시간이 지난 알림은 포기한다(Resend가 중복 방지 번호를 24시간만 기억한다).
create or replace function public.claim_notifications(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch uuid;
  v_items jsonb;
begin
  perform public.assert_notify_secret(p_secret);
  perform pg_advisory_xact_lock(hashtext('claim_notifications'));

  delete from public.notification_queue q
  where q.kind = 'comment' and q.sent_at is null
    and not exists (select 1 from public.comments c where c.id = q.comment_id);

  select q.batch_id into v_batch
  from public.notification_queue q
  where q.sent_at is null and q.batch_id is not null
    and q.claimed_at < now() - interval '4 minutes'
    and q.created_at >= now() - interval '23 hours'
  order by q.claimed_at
  limit 1;

  if v_batch is null then
    v_batch := gen_random_uuid();
    update public.notification_queue
    set batch_id = v_batch
    where id in (
      select q.id from public.notification_queue q
      where q.sent_at is null and q.batch_id is null
        and q.created_at >= now() - interval '23 hours'
      order by q.id
      limit 100
      for update skip locked
    );
    if not found then
      return null;
    end if;
  end if;

  update public.notification_queue set claimed_at = now() where batch_id = v_batch;

  select jsonb_agg(jsonb_build_object(
      'kind', q.kind, 'slug', q.slug,
      'name', c.name, 'content', c.content, 'created_at', q.created_at
    ) order by q.id)
    into v_items
  from public.notification_queue q
  left join public.comments c on c.id = q.comment_id
  where q.batch_id = v_batch;

  return jsonb_build_object('batch_id', v_batch, 'items', v_items);
end;
$$;

create or replace function public.complete_notifications(p_secret text, p_batch_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform public.assert_notify_secret(p_secret);
  update public.notification_queue
  set sent_at = now()
  where batch_id = p_batch_id and sent_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- pg_cron이 5분마다 부른다. 보낼 것이 있을 때만 Edge Function을 깨운다.
create or replace function public.dispatch_notifications()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notification_queue where created_at < now() - interval '7 days';

  if not exists (
    select 1 from public.notification_queue
    where sent_at is null
      and created_at >= now() - interval '23 hours'
      and (claimed_at is null or claimed_at < now() - interval '4 minutes')
  ) then
    return false;
  end if;

  perform net.http_post(
    url := 'https://tcfrrkwmnpwsatpxvlbx.supabase.co/functions/v1/notify-reactions',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notify-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  return true;
end;
$$;

revoke all on function public.queue_comment_notification()       from public, anon, authenticated, service_role;
revoke all on function public.queue_like_notification()          from public, anon, authenticated, service_role;
revoke all on function public.assert_notify_secret(text)         from public, anon, authenticated, service_role;
revoke all on function public.claim_notifications(text)          from public, anon, authenticated, service_role;
revoke all on function public.complete_notifications(text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.dispatch_notifications()           from public, anon, authenticated, service_role;
grant execute on function public.claim_notifications(text)          to service_role;
grant execute on function public.complete_notifications(text, uuid) to service_role;

-- 격리 시험용 DB에는 이 확장들이 없으므로 건너뛴다.
-- 알림만 멈추려면: select cron.unschedule('notify-reactions');
do $$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net', 'supabase_vault')) = 3 then
    create extension if not exists pg_cron;
    create extension if not exists pg_net with schema extensions;
    if not exists (select 1 from vault.secrets where name = 'notify_secret') then
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notify_secret', 'notify-reactions 호출 암호');
    end if;
    perform cron.schedule('notify-reactions', '*/5 * * * *', 'select public.dispatch_notifications()');
  end if;
end $$;

-- PostgREST가 새 함수와 열을 바로 인식하게 한다.
notify pgrst, 'reload schema';

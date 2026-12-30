// Supabase 백엔드 격리 시험. 사용법은 supabase/CLAUDE.md의 "격리 시험"을 본다.
//   deno run -A --config supabase/tests/deno.json supabase/tests/verify-backend.ts [--postgres] [백업 폴더]
// --postgres를 주면 흉내 서버 대신 임시로 띄운 실제 PostgreSQL·PostgREST에서 돌리고 동시 요청까지 시험한다.
// 백업 폴더를 주면 그 데이터를 복원한 위에서 이전(migration)과 되돌리기까지 시험한다.
import { handleDeleteComment } from "../functions/delete-comment/handler.ts";
import { handleSyncPosts } from "../functions/sync-posts/handler.ts";
import { createDatabase, LEGACY_SERVICE_KEY, SECRET_KEY, startPostgrest } from "./mock-backend.ts";
import { startPostgres } from "./postgres-backend.ts";

const ROOT = new URL("../../", import.meta.url);
const read = (path: string) => Deno.readTextFile(new URL(path, ROOT));
const backupDir = Deno.args.find((arg) => !arg.startsWith("--"));

type Database = {
  exec: (sql: string) => Promise<unknown>;
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

let passed = 0;
function check(actual: unknown, expected: unknown, label: string) {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== e) throw new Error(`실패: ${label}\n  기대 ${e}\n  실제 ${a}`);
  passed++;
}
function checkError(res: { status: number; body: { message?: string } | null }, part: string, label: string) {
  if (res.status < 400 || !res.body?.message?.includes(part)) {
    throw new Error(`실패: ${label}\n  기대 오류 "${part}"\n  실제 ${res.status} ${JSON.stringify(res.body)}`);
  }
  passed++;
}
const section = (title: string) => console.log(`\n■ ${title}`);

// 관리자(소유자) 자격으로 직접 조회·준비한다.
const admin = async <T>(db: Database, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T>(db: Database, sql: string, params: unknown[] = []) => Object.values((await admin<Record<string, T>>(db, sql, params))[0])[0];

// 실제 배포되는 interactions.js에서 해시 함수를 그대로 꺼내 쓴다(양쪽 계산이 어긋나면 시험이 실패한다).
const browserSource = await read("assets/js/interactions.js");
const hashSource = browserSource.match(/const PBKDF2_ITERATIONS[\s\S]*?\n {2}};\n/)?.[0];
if (!hashSource) throw new Error("interactions.js에서 hashPassword를 찾지 못했습니다.");
const hashPassword = new Function(`${hashSource}; return hashPassword;`)() as (salt: string, password: string) => Promise<string>;

const schema = await read("supabase/schema.sql");
const DATA_SQL = `select json_build_object(
  'views', (select json_agg(json_build_array(slug, count) order by slug) from public.page_views),
  'likes', (select json_agg(json_build_array(slug, count) order by slug) from public.page_likes),
  'comments', (select count(*) from public.comments),
  'ping', (select json_agg(extract(epoch from last_ping)) from public.keep_alive_state))::text`;

const real = Deno.args.includes("--postgres") ? await startPostgres() : null;
const pglite = real ? null : await createDatabase();
const db: Database = real?.db ?? pglite!;
const openRest = () => real ? real.openRest() : Promise.resolve(startPostgrest(pglite!));

try {
let slugs = ["/posts/alpha/", "/posts/beta/", "/posts/gamma/"];

if (backupDir) {
  section("백업 복원과 이전");
  const backup = (name: string) => Deno.readTextFile(`${backupDir}/${name}`);
  await db.exec(await backup("pre-hardening-schema.sql"));
  // 운영 DB에는 예전 스키마의 인라인 CHECK 두 개가 실제로 적용돼 있지 않다.
  await db.exec("alter table public.comments drop constraint comments_name_check, drop constraint comments_content_check");
  await db.exec(await backup("restore-data.sql"));
  const { row_counts } = JSON.parse(await backup("manifest.json"));
  const before = await one<string>(db, DATA_SQL);
  check(await one(db, "select sum(count)::int from public.page_views"), row_counts.page_views_sum, "복원한 조회수 합계");
  check(await one(db, "select count(*)::int from public.page_views"), row_counts.page_views, "복원한 조회수 행");

  const seed = await backup("seed-published-posts.sql");
  await db.exec(`begin;\n${schema}\n${seed}\ncommit;`);
  check(await one(db, DATA_SQL), before, "이전 뒤에도 데이터가 그대로다");
  await db.exec(schema);
  check(await one(db, DATA_SQL), before, "두 번째 실행 뒤에도 데이터가 그대로다");

  let rollback: string | null = null;
  try {
    rollback = await backup("rollback-to-pre-hardening.sql");
  } catch {
    console.log("  (rollback-to-pre-hardening.sql이 없어 되돌리기 시험은 건너뜀)");
  }
  if (rollback) {
    await db.exec(rollback);
    check(await one(db, DATA_SQL), before, "되돌린 뒤에도 데이터가 그대로다");
    const old = await openRest();
    const oldComment = { slug: slugs[0], name: "이름", content: "옛 방식", password_hash: "a".repeat(64), password_salt: crypto.randomUUID() };
    check((await old.call("POST", "comments", oldComment)).status, 201, "되돌린 뒤 옛 화면의 댓글 등록");
    check((await old.call("POST", "rpc/increment_views", { page_slug: "/posts/any/" })).body, 1, "되돌린 뒤 옛 조회수 함수");
    check((await old.call("POST", "rpc/toggle_like", { page_slug: "/posts/any/", delta: 1 })).body, 1, "되돌린 뒤 옛 좋아요 함수");
    checkError(await old.call("GET", "comments?select=password_hash"), "permission denied", "되돌린 뒤에도 해시는 비공개");
    await old.shutdown();
    await db.exec("delete from public.comments where true; delete from public.page_views where slug = '/posts/any/'; delete from public.page_likes where slug = '/posts/any/'");
    await db.exec(`begin;\n${schema}\n${seed}\ncommit;`);
    check(await one(db, DATA_SQL), before, "되돌렸다가 다시 적용해도 데이터가 그대로다");
  }
  slugs = (await admin<{ slug: string }>(db, "select slug from public.published_posts order by slug")).map((r) => r.slug);
  console.log(`  공개 슬러그 ${slugs.length}개`);
} else {
  await db.exec(schema);
  await db.exec(schema);
  await db.query("insert into public.published_posts (slug) select unnest($1::text[])", [slugs]);
}
const [slugA, slugB, slugC] = slugs;
const rest = await openRest();
const count = (table: string, slug: string) => one<number>(db, `select coalesce((select count from public.${table} where slug = $1), 0)`, [slug]);

section("권한");
await db.exec("create table public._probe (x int); create function public._probe_fn() returns int language sql as 'select 1';");
for (const role of ["anon", "authenticated"]) {
  check(await one(db, `select has_table_privilege('${role}', 'public._probe', 'select, insert, update, delete, truncate')`), false, `${role}: 새 테이블 자동 개방 없음`);
  check(await one(db, `select has_function_privilege('${role}', 'public._probe_fn()', 'execute')`), false, `${role}: 새 함수 자동 개방 없음`);
}
await db.exec("drop table public._probe; drop function public._probe_fn();");

const executable = (role: string) =>
  one<string>(db, `select coalesce(string_agg(proname::text, ',' order by proname), '') from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('${role}', oid, 'execute')`);
check(await executable("anon"), "increment_views,keep_alive,toggle_like", "anon이 실행할 수 있는 함수");
check(await executable("authenticated"), "", "authenticated가 실행할 수 있는 함수");
check(await executable("service_role"), "check_sync_rate_limit,claim_comment_delete_attempt,claim_notifications,complete_notifications", "service_role이 실행할 수 있는 함수");
const columnGrants = (role: string) =>
  one<string>(db, `select coalesce(string_agg(distinct table_name || ':' || privilege_type, ',' order by table_name || ':' || privilege_type), '') from (
    select table_name::text, privilege_type::text from information_schema.column_privileges where grantee = '${role}' and table_schema = 'public'
    union select table_name::text, privilege_type::text from information_schema.role_table_grants where grantee = '${role}' and table_schema = 'public') g`);
check(await columnGrants("anon"), "comments:INSERT,comments:SELECT,page_likes:SELECT,page_views:SELECT", "anon 테이블 권한");
check(await columnGrants("authenticated"), "", "authenticated 테이블 권한");
check(await one(db, "select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"), 0, "모든 테이블에 RLS");
for (const path of ["published_posts", "post_like_actors", "rate_limit_secret", "rate_limit_events", "keep_alive_state", "comments", "comments?select=password_hash", "comments?select=locked_until"]) {
  checkError(await rest.call("GET", path), "permission denied", `anon GET ${path}`);
}
check((await rest.call("GET", "comments?select=id,slug,name,content,created_at")).status, 200, "anon이 공개 열 다섯 개를 읽음");
checkError(await rest.call("POST", "page_views", { slug: slugA, count: 999 }), "permission denied", "anon 조회수 직접 쓰기");
checkError(await rest.call("DELETE", `comments?slug=eq.${slugA}`), "permission denied", "anon 댓글 직접 삭제");
for (const [fn, args] of Object.entries({
  client_actor_hash: {},
  consume_rate_limit: { p_action: "x", p_actor: "x", p_target: "", p_window: "1 minute", p_max_count: 1 },
  claim_comment_delete_attempt: { p_id: crypto.randomUUID() },
  check_sync_rate_limit: { p_mode: "sitemap" },
})) {
  checkError(await rest.call("POST", `rpc/${fn}`, args), "permission denied", `anon이 내부 함수 ${fn} 호출`);
}
check((await rest.call("GET", "page_views?select=slug&limit=1", undefined, { key: "wrong" })).status, 401, "잘못된 키");
check((await rest.call("POST", "rpc/keep_alive", {})).status, 200, "keep_alive");

section("댓글 제약과 도배 방지");
const salt = crypto.randomUUID();
const hash = await hashPassword(salt, "pw1234");
const comment = (extra: Record<string, unknown> = {}) => ({ slug: slugA, name: "이름", content: "내용", password_hash: hash, password_salt: salt, ...extra });
const post = (extra: Record<string, unknown>, ip: string) => rest.call("POST", "comments", comment(extra), { ip });
const IP = "203.0.113.10";
checkError(await post({ created_at: "1999-01-01T00:00:00Z" }, IP), "permission denied", "작성 시각 위조");
checkError(await post({ id: crypto.randomUUID() }, IP), "permission denied", "댓글 번호 위조");
for (const slug of ["/posts/not-published/", "/posts/1/01/", `/posts/${"a".repeat(300)}/`, "' or 1=1 --"]) {
  checkError(await post({ slug }, IP), "unpublished or unknown post slug", `공개되지 않은 주소: ${slug.slice(0, 30)}`);
}
checkError(await post({ name: "가".repeat(21) }, IP), "comments_name_len_chk", "이름 21자");
for (const blank of ["", "   ", "\n\t\n"]) {
  checkError(await post({ name: blank }, IP), "comments_name_len_chk", `빈 이름 ${JSON.stringify(blank)}`);
  checkError(await post({ content: blank }, IP), "comments_content_len_chk", `빈 내용 ${JSON.stringify(blank)}`);
}
checkError(await post({ content: "나".repeat(501) }, IP), "comments_content_len_chk", "내용 501자");
checkError(await post({ content: "제어\u0007문자" }, IP), "comments_content_len_chk", "제어 문자");
checkError(await post({ password_hash: "a".repeat(64) }, IP), "새로고침", "옛 화면의 SHA-256 해시");
checkError(await post({ password_hash: "pbkdf2_sha256$1$" + "a".repeat(64) }, IP), "comments_password_hash_chk", "반복 횟수를 낮춘 해시");
checkError(await post({ password_salt: "short" }, IP), "comments_password_salt_chk", "짧은 솔트");

check((await post({ name: "  홍길동  ", content: "  첫 줄\n둘째 줄\t끝 😀  " }, IP)).status, 201, "정상 댓글(거절된 시도는 횟수에 들지 않음)");
const [saved] = await admin<{ id: string; name: string; content: string }>(db, "select id, name, content from public.comments");
check([saved.name, saved.content], ["홍길동", "첫 줄\n둘째 줄\t끝 😀"], "앞뒤 공백 정리");
checkError(await post({ content: "연달아" }, IP), "너무 빠르게", "15초 안 연속 등록");
checkError(await post({ content: "첫 줄\n둘째 줄\t끝 😀" }, "203.0.113.11"), "같은 내용의 댓글", "같은 내용 반복");
check((await post({ name: "가".repeat(20), content: "나".repeat(500) }, "203.0.113.12")).status, 201, "최대 길이 허용");
const rewind = (interval: string) => db.query(`update public.rate_limit_events set created_at = created_at - $1::interval where true`, [interval]);
for (let i = 2; i <= 5; i++) {
  await rewind("16 seconds");
  check((await post({ content: `댓글 ${i}` }, IP)).status, 201, `15초 간격 ${i}번째 댓글`);
}
await rewind("16 seconds");
checkError(await post({ content: "댓글 6" }, IP), "너무 빠르게", "10분에 5개 초과");
await rewind("10 minutes");
check((await post({ content: "댓글 7" }, IP)).status, 201, "10분 뒤 다시 등록");

section("조회수와 좋아요");
const view = (slug: string, ip: string, headers = {}) => rest.call("POST", "rpc/increment_views", { page_slug: slug }, { ip, headers });
const like = (slug: string, delta: unknown, ip: string, like_id: unknown = crypto.randomUUID()) =>
  rest.call("POST", "rpc/toggle_like", { page_slug: slug, delta, like_id }, { ip });
const newId = () => crypto.randomUUID();
checkError(await view("/posts/fake/", "198.51.100.1"), "unpublished", "공개되지 않은 글의 조회수");
checkError(await like("/posts/fake/", 1, "198.51.100.1"), "unpublished", "공개되지 않은 글의 좋아요");
checkError(await like(slugB, 5, "198.51.100.1"), "delta must be 1 or -1", "잘못된 증감값");
const viewsB = await count("page_views", slugB);
check((await view(slugB, "198.51.100.1")).body, viewsB + 1, "기존 조회수에 이어서 증가");
check((await view(slugB, "198.51.100.1")).body, viewsB + 1, "30분 안 재방문은 제외");
check((await view(slugB, "198.51.100.1", { "x-forwarded-for": "9.9.9.9" })).body, viewsB + 1, "X-Forwarded-For를 꾸며도 같은 사람");
check((await view(slugB, "198.51.100.2")).body, viewsB + 2, "다른 사람은 증가");
check((await view(slugB, "2001:db8:1:2::1")).body, viewsB + 3, "IPv6 방문자");
check((await view(slugB, "2001:db8:1:2:ffff::9")).body, viewsB + 3, "같은 /64 대역의 다른 IPv6는 같은 회선");
check((await view(slugB, "2001:db8:1:3::1")).body, viewsB + 4, "다른 /64 대역");
check((await view(slugB, "::ffff:198.51.100.2")).body, viewsB + 4, "IPv4를 감싼 IPv6 표기는 원래 IPv4와 같음");
await rewind("31 minutes");
check((await view(slugB, "198.51.100.1")).body, viewsB + 5, "30분 뒤 재방문은 증가");

const likesB = await count("page_likes", slugB);
const [me, family] = [newId(), newId()];
check((await like(slugB, 1, "198.51.100.1", me)).body, likesB + 1, "좋아요");
check((await like(slugB, 1, "198.51.100.1", me)).body, likesB + 1, "응답을 못 받아 다시 눌러도 한 번만 셈");
check((await like(slugB, 1, "198.51.100.1", family)).body, likesB + 2, "같은 공유기의 다른 사람도 따로 셈");
check((await like(slugB, -1, "198.51.100.1")).body, likesB + 2, "모르는 번호로는 같은 회선에서도 취소할 수 없음");
check((await like(slugB, -1, "203.0.113.200", me)).body, likesB + 1, "회선이 바뀌어도 본인 취소");
check((await like(slugB, -1, "203.0.113.200", me)).body, likesB + 1, "두 번 취소해도 한 번만 줄어듦");
check((await like(slugB, 1, "203.0.113.200", me)).body, likesB + 2, "취소 뒤 다시 좋아요");
checkError(await rest.call("POST", "rpc/toggle_like", { page_slug: slugB, delta: 1 }, { ip: "198.51.100.1" }), "새로고침", "번호를 보내지 않는 옛 화면");
check((await like(slugB, 1, "198.51.100.1", "not-a-uuid")).status, 400, "잘못된 번호");

const crowd = "198.51.100.30";
const ids = Array.from({ length: 12 }, newId);
const crowdStatus = [];
for (const id of ids) crowdStatus.push((await like(slugC, 1, crowd, id)).status);
check(crowdStatus, [...Array(10).fill(200), 400, 400], "한 회선은 글 하나에 하루 10개까지");
checkError(await like(slugC, 1, crowd), "같은 네트워크", "한도 안내");
check((await like(slugC, -1, crowd, ids[0])).body, 9, "한도에 걸린 회선에서도 취소는 됨");
check((await like(slugC, 1, crowd, ids[0])).body, 10, "취소한 자리는 다시 쓸 수 있음");
check((await like(slugC, 1, "198.51.100.31")).body, 11, "다른 회선은 영향 없음");
await db.query("update public.post_like_actors set created_at = created_at - interval '25 hours' where slug = $1", [slugC]);
check((await like(slugC, 1, crowd)).body, 12, "하루가 지나면 다시 가능");
check(await one(db, "select count(*)::int from public.post_like_actors where slug = $1 and network_hash is not null", [slugC]), 1, "24시간 지난 회선 기록은 비움");
check((await like(slugC, -1, crowd, ids[1])).body, 11, "회선 기록이 비워진 뒤에도 본인 취소");
await db.query(
  `insert into public.post_like_actors (slug, actor_hash, network_hash)
   select '/posts/x' || n || '/', 'x', (select network_hash from public.post_like_actors where slug = $1 and network_hash is not null limit 1) from generate_series(1, 99) n`,
  [slugC],
);
checkError(await like(slugA, 1, crowd), "같은 네트워크", "한 회선은 모든 글을 합쳐 하루 100개까지");
await db.exec("delete from public.post_like_actors where actor_hash = 'x'");

const toggler = newId();
let blocked = 0;
for (let i = 0; i < 50; i++) if ((await like(slugA, i % 2 ? -1 : 1, "198.51.100.50", toggler)).status !== 200) blocked++;
check(blocked, 5, "눌렀다 취소하기 반복은 1분에 20번까지");

await db.exec(`insert into public.rate_limit_events (action, actor_hash, created_at) select 'old', 'x', now() - interval '25 hours' from generate_series(1, 150)`);
await view(slugC, "198.51.100.60");
check(await one(db, "select count(*)::int from public.rate_limit_events where action = 'old'"), 0, "24시간 지난 기록 정리");
check(await one(db, "select count(*)::int from public.rate_limit_events where actor_hash !~ '^([0-9a-f]{64}|global)$'"), 0, "IP 원문을 저장하지 않음");

section("댓글 삭제 함수");
let siteMode: "normal" | "down" | "partial" = "normal";
const live = new Set(slugs);
const sitemap = new Set(slugs);
const site = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) => {
  const { pathname, origin } = new URL(req.url);
  if (pathname === "/sitemap.xml") {
    const listed = siteMode === "partial" ? [...sitemap].slice(0, 1) : [...sitemap];
    return new Response(`<urlset>${listed.map((s) => `<url><loc>${origin}${s}</loc></url>`).join("")}<url><loc>${origin}/tags/x/</loc></url></urlset>`);
  }
  if (siteMode !== "normal") return new Response("error", { status: 503 });
  if (pathname === "/posts/old-alias/") return new Response(`<meta http-equiv=refresh content="0; url=/posts/x/">`);
  if (!live.has(pathname)) return new Response("not found", { status: 404 });
  return new Response(`<section class=interactions data-slug=${pathname} data-url=x></section>`);
});
Deno.env.set("SUPABASE_URL", rest.url);
Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: SECRET_KEY }));
Deno.env.set("SITE_ORIGIN", `http://127.0.0.1:${site.addr.port}`);

const invoke = async (handler: (req: Request) => Promise<Response>, body: unknown, ip: string, init: RequestInit = {}, origin = "https://minorupdates.com") => {
  const res = await handler(new Request("http://localhost/fn", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin, "cf-connecting-ip": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...init,
  }));
  return { status: res.status, cors: res.headers.get("Access-Control-Allow-Origin"), body: await res.json().catch(() => null) };
};
const del = (id: string, password: unknown, ip: string) => invoke(handleDeleteComment, { id, password }, ip);
check((await invoke(handleDeleteComment, undefined, IP, { method: "GET", body: undefined })).status, 405, "GET 거절");
check((await invoke(handleDeleteComment, { id: saved.id, password: "x" }, IP, {}, "https://evil.example")).status, 403, "다른 사이트의 호출 거절");
check((await invoke(handleDeleteComment, "{", IP)).status, 400, "깨진 본문");
check((await invoke(handleDeleteComment, "null", IP)).status, 400, "빈 JSON");
check((await del("not-a-uuid", "x", IP)).status, 400, "잘못된 번호");
check((await del(saved.id, "x".repeat(101), IP)).status, 400, "너무 긴 비밀번호");
check((await del(crypto.randomUUID(), "x", IP)).status, 404, "없는 댓글");
for (let i = 1; i <= 4; i++) check((await del(saved.id, `wrong${i}`, `192.0.2.${i}`)).status, 403, `틀린 비밀번호 ${i}회`);
check((await del(saved.id, "wrong5", "192.0.2.5")).status, 429, "5회째에 잠김");
check((await del(saved.id, "pw1234", "192.0.2.6")).status, 429, "잠긴 동안에는 맞는 비밀번호도 거절");
await db.query("update public.comments set locked_until = now() - interval '1 second' where id = $1", [saved.id]);
check((await del(saved.id, "wrong", "192.0.2.7")).status, 403, "잠금이 풀리면 횟수를 다시 셈");
Deno.env.delete("SUPABASE_SECRET_KEYS");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", LEGACY_SERVICE_KEY);
check((await del(saved.id, "pw1234", "192.0.2.8")).status, 200, "맞는 비밀번호로 삭제(예전 키로 대체 동작)");
check(await one(db, "select count(*)::int from public.comments where id = $1", [saved.id]), 0, "댓글이 실제로 지워짐");
Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: SECRET_KEY }));
const statuses = [];
for (let i = 0; i < 11; i++) statuses.push((await del(crypto.randomUUID(), "x", "192.0.2.99")).status);
check(statuses.at(-1), 429, "한 사람의 삭제 시도 5분 10회 제한");

section("공개 슬러그 동기화");
const sync = (body: unknown, ip = "192.0.2.80") => invoke(handleSyncPosts, body, ip);
const clearSyncLimit = () => db.exec("delete from public.rate_limit_events where action like 'sync_%'");
const isPublished = (slug: string) => one<boolean | null>(db, "select (select is_published from public.published_posts where slug = $1)", [slug]);
const NEW = "/posts/brand-new/";
check((await sync({ slug: NEW })).status, 404, "아직 없는 글은 등록하지 않음");
check((await sync({ slug: "/posts/old-alias/" })).status, 404, "다른 주소로 넘기는 페이지는 등록하지 않음");
check((await sync({ slug: "/posts/../admin/" })).status, 400, "잘못된 경로");
check((await sync("{")).status, 400, "깨진 본문");
check((await sync({ slug: NEW })).status, 429, "같은 글 반복 확인 제한");
await clearSyncLimit();
siteMode = "down";
check((await sync({ slug: NEW })).status, 502, "사이트 장애 때는 판단을 미룸");
siteMode = "normal";
await clearSyncLimit();
live.add(NEW);
check((await sync({ slug: NEW })).status, 200, "배포된 새 글을 첫 방문 때 등록");
check([(await view(NEW, "198.51.100.77")).body, (await like(NEW, 1, "198.51.100.77")).body], [1, 1], "새 글의 조회수와 좋아요");
check((await post({ slug: NEW, content: "새 글 댓글" }, "198.51.100.77")).status, 201, "새 글의 댓글");

const LATE = "/posts/late-in-cdn/";
live.add(LATE);
check((await sync({ mode: "sitemap", hints: [LATE, "/posts/fake-hint/", 3] })).status, 200, "sitemap 동기화");
check([await isPublished(LATE), await isPublished("/posts/fake-hint/"), await isPublished(NEW)], [true, null, true], "sitemap에 늦게 뜬 새 글도 등록, 가짜 힌트는 제외");
check((await sync({ mode: "sitemap" })).status, 429, "30초 안 재동기화 제한");
check((await sync("null")).status, 429, "빈 JSON도 sitemap 요청으로 처리");
sitemap.add(NEW).add(LATE);

siteMode = "partial";
await clearSyncLimit();
const publishedBefore = await one(db, "select count(*)::int from public.published_posts where is_published");
check((await sync({ mode: "sitemap" })).body?.unpublished_count, 0, "sitemap이 잘리고 사이트가 5xx여도 내린 글로 보지 않음");
check(await one(db, "select count(*)::int from public.published_posts where is_published"), publishedBefore, "공개 글 수 유지");
siteMode = "normal";

const viewsBeforeWithdraw = await count("page_views", slugB);
live.delete(slugB);
await clearSyncLimit();
await sync({ mode: "sitemap" });
check(await isPublished(slugB), true, "옛 sitemap이 남아 있으면 다음 동기화까지 유지");
sitemap.delete(slugB);
await clearSyncLimit();
check((await sync({ mode: "sitemap" })).body?.unpublished_count, 1, "내린 글 반영");
checkError(await view(slugB, "198.51.100.88"), "unpublished", "내린 글의 조회수 거절");
checkError(await post({ slug: slugB, content: "내린 글" }, "198.51.100.88"), "unpublished", "내린 글의 댓글 거절");
check(await count("page_views", slugB), viewsBeforeWithdraw, "내린 글의 기존 조회수 보존");
sitemap.add(slugB);
await clearSyncLimit();
await sync({ mode: "sitemap" });
check(await isPublished(slugB), false, "옛 sitemap이 다시 나와도 내린 글이 되살아나지 않음");
live.add(slugB);
await clearSyncLimit();
await sync({ mode: "sitemap" });
check(await isPublished(slugB), true, "다시 올린 글은 되살아남");

for (let i = 0; i < 1200; i++) {
  live.add(`/posts/bulk-${i}/`);
  sitemap.add(`/posts/bulk-${i}/`);
}
await clearSyncLimit();
check((await sync({ mode: "sitemap" })).status, 200, "1,000편이 넘는 동기화");
live.delete("/posts/zz-last/");
await db.exec("insert into public.published_posts (slug) values ('/posts/zz-last/')");
await clearSyncLimit();
check((await sync({ mode: "sitemap" })).body?.unpublished_count, 1, "1,000번째 뒤의 내린 글도 찾음");

if (real) {
  section("동시 요청");
  const all = <T>(n: number, run: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => run(i)));
  const ok = (results: { status: number }[]) => results.filter((r) => r.status < 300).length;
  const ipOf = (i: number) => `100.64.${i >> 8}.${i & 255}`;
  const reset = () => db.exec("delete from public.rate_limit_events; delete from public.comments;");
  const P = "/posts/parallel/";
  await db.query("insert into public.published_posts (slug) values ($1)", [P]);
  await reset();

  await db.exec("insert into public.rate_limit_events (action, actor_hash, created_at) select 'old', 'x', now() - interval '25 hours' from generate_series(1, 3000)");
  check(ok(await all(100, (i) => view(P, ipOf(i)))), 100, "100명이 동시에 열람(만료 기록 정리와 겹침)");
  check(await count("page_views", P), 100, "조회수가 빠짐없이 100");
  await all(40, () => view(P, "100.65.0.1"));
  check(await count("page_views", P), 101, "한 사람의 동시 40번 열람은 1");

  const same = newId();
  await all(30, () => like(P, 1, "100.65.0.2", same));
  check(await count("page_likes", P), 1, "같은 번호의 동시 좋아요 30번은 1");
  check(ok(await all(30, (i) => like(P, -1, ipOf(i), same))), 30, "동시 취소 30번 모두 정상 응답");
  check(await count("page_likes", P), 0, "동시 취소 30번은 한 번만 줄어듦");
  await reset();
  check(ok(await all(40, () => like(P, 1, "100.65.0.3"))), 10, "한 회선이 번호를 바꿔 동시에 40번 눌러도 10개까지");
  check(await count("page_likes", P), 10, "좋아요 수도 10");

  const people = Array.from({ length: 60 }, newId);
  check(ok(await all(60, (i) => like(P, 1, ipOf(i), people[i]))), 60, "60명의 동시 좋아요");
  const mixed = await all(90, (i) => i < 60 ? like(P, -1, ipOf(200 + i), people[i]) : like(P, 1, ipOf(i)));
  check(ok(mixed), 90, "60명 취소와 30명 좋아요가 섞여도 모두 성공");
  check(await count("page_likes", P), 40, "섞인 뒤 좋아요 수");
  check(await one(db, "select count(*)::int from public.post_like_actors where slug = $1", [P]), 40, "좋아요 수와 누른 기록의 수가 일치");

  check(ok(await all(20, (i) => post({ slug: P, content: `동시 ${i}` }, "100.65.0.4"))), 1, "한 사람의 동시 댓글 20개는 1개만");
  await reset();
  check(ok(await all(20, (i) => post({ slug: P, content: "같은 내용" }, ipOf(i)))), 1, "여러 회선의 같은 내용 동시 등록은 1개만");
  await reset();
  check(ok(await all(40, (i) => post({ slug: P, content: `서로 다른 ${i}` }, ipOf(i)))), 20, "블로그 전체 댓글은 1분에 20개까지");

  const [{ id: target }] = await admin<{ id: string }>(db, "select id from public.comments limit 1");
  const claims = await all(40, (i) => rest.call("POST", "rpc/claim_comment_delete_attempt", { p_id: target, p_client_ip: ipOf(i) }, { key: SECRET_KEY }));
  check(claims.filter((c) => c.body?.[0]?.status === "ok").length, 5, "동시에 40번 시도해도 비밀번호 확인 기회는 5번");
  check(claims.filter((c) => c.body?.[0]?.status === "locked").length, 35, "나머지는 잠김");
  const [{ id: victim }] = await admin<{ id: string }>(db, "select id from public.comments where id <> $1 limit 1", [target]);
  const deletes = await all(4, (i) => del(victim, "pw1234", ipOf(i)));
  check(deletes.filter((d) => d.status === 200).length >= 1, true, "맞는 비밀번호로 동시에 삭제");
  check(await one(db, "select count(*)::int from public.comments where id = $1", [victim]), 0, "댓글이 지워짐");

  const log = await real.serverLog();
  check(/deadlock detected|statement timeout|lock timeout|PANIC|terminated by signal/.test(log), false, "교착·시간 초과 없음");
}

await site.shutdown();
await rest.shutdown();
} finally {
  await real?.close();
  await pglite?.close();
}
console.log(`\n모두 통과: ${passed}개 확인${real ? " (실제 PostgreSQL·PostgREST)" : ""}`);

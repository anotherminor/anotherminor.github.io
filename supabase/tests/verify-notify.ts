// 이메일 알림 격리 시험. 운영과 Resend에 접속하지 않는다. 사용법은 supabase/CLAUDE.md의 "격리 시험"을 본다.
//   deno run -A --config supabase/tests/deno.json supabase/tests/verify-notify.ts [--postgres]
import { createDatabase, LEGACY_SERVICE_KEY, SECRET_KEY, startPostgrest } from "./mock-backend.ts";
import { startPostgres } from "./postgres-backend.ts";
import { handleNotifyReactions } from "../functions/notify-reactions/handler.ts";

let passed = 0;
function check(actual: unknown, expected: unknown, label: string) {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== e) throw new Error(`실패: ${label}\n  기대 ${e}\n  실제 ${a}`);
  passed++;
}
const schema = await Deno.readTextFile(new URL("../schema.sql", import.meta.url));
const real = Deno.args.includes("--postgres") ? await startPostgres() : null;
const pglite = real ? null : await createDatabase();
const db = (real?.db ?? pglite!) as {
  exec: (sql: string) => Promise<unknown>;
  query: <T>(sql: string) => Promise<{ rows: T[] }>;
};

try {
await db.exec(schema);
// Vault와 pg_net 대역
const SECRET = "s".repeat(64);
const owner = real ? "postgres" : "app_owner";
await db.exec(`reset role; create schema vault; create schema net;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  insert into vault.decrypted_secrets values ('notify_secret', '${SECRET}');
  create table net.calls (url text, headers jsonb);
  create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language sql as
    'insert into net.calls values (url, headers); select 1::bigint';
  grant usage on schema vault, net to ${owner}; grant all on all tables in schema vault, net to ${owner};
  grant execute on all functions in schema net to ${owner}; set role ${owner};`);
await db.exec(schema);
check(true, true, "두 번 실행해도 오류가 없다");
const one = async (sql: string) => Object.values((await db.query<Record<string, unknown>>(sql)).rows[0])[0];
const [A, B] = ["/posts/alpha/", "/posts/beta/"];
await db.exec(`insert into public.published_posts (slug) values ('${A}'), ('${B}')`);

const rest = real ? await real.openRest() : startPostgrest(pglite!);
const site = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) =>
  new URL(req.url).pathname === A
    ? new Response("<title>글 &amp; 제목 | minorupdates</title>", { headers: { "Content-Type": "text/html" } })
    : new Response("없음", { status: 404 }));
type Mail = { key: string; body: { subject: string; text: string; html?: string; to: string[] } };
let mails: Mail[] = [];
let mode: number | "conflict" = 200;
const resend = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
  mails.push({ key: req.headers.get("idempotency-key")!, body: await req.json() });
  if (mode === 200) return Response.json({ id: "x" });
  if (mode === "conflict") return Response.json({ name: "invalid_idempotent_request" }, { status: 409 });
  return Response.json({ name: "application_error" }, { status: mode });
});
Deno.env.set("SUPABASE_URL", rest.url);
Deno.env.set("SUPABASE_SECRET_KEYS", JSON.stringify({ default: SECRET_KEY }));
Deno.env.set("SITE_ORIGIN", `http://127.0.0.1:${site.addr.port}`);
Deno.env.set("RESEND_API_URL", `http://127.0.0.1:${resend.addr.port}`);
Deno.env.set("RESEND_API_KEY", "test");
Deno.env.set("NOTIFY_EMAIL_TO", "owner@example.test");

const run = async (secret: string | null = SECRET) => {
  mails = [];
  const res = await handleNotifyReactions(new Request("http://x/", { method: "POST", headers: secret ? { "x-notify-secret": secret } : {} }));
  await res.body?.cancel();
  return res.status;
};
let ip = 1;
const comment = (slug: string, name: string, content: string) =>
  rest.call("POST", "comments", { slug, name, content, password_hash: `pbkdf2_sha256$210000$${"a".repeat(64)}`, password_salt: crypto.randomUUID() }, { ip: `198.51.100.${ip++}` });
const like = (slug: string, delta: number, id: string) =>
  rest.call("POST", "rpc/toggle_like", { page_slug: slug, delta, like_id: id }, { ip: `198.51.100.${ip++}` });
const expire = () => db.exec("update public.notification_queue set claimed_at = claimed_at - interval '5 minutes' where claimed_at is not null");

// 권한
for (const [path, body] of [["rpc/claim_notifications", { p_secret: SECRET }], ["rpc/complete_notifications", { p_secret: SECRET, p_batch_id: crypto.randomUUID() }], ["rpc/dispatch_notifications", {}]] as const) {
  check((await rest.call("POST", path, body)).status, 401, `anon은 ${path}를 부를 수 없다`);
}
check((await rest.call("GET", "notification_queue?select=slug")).status, 401, "anon은 대기열을 읽을 수 없다");
check((await rest.call("GET", "notification_queue?select=slug", undefined, { key: LEGACY_SERVICE_KEY })).status >= 400, true, "service_role도 대기열을 직접 읽을 수 없다");

// 빈 대기열
check(await one("select public.dispatch_notifications()"), false, "보낼 것이 없으면 함수를 부르지 않는다");
check([await run(), mails.length], [200, 0], "보낼 것이 없으면 메일도 없다");

// 묶음
const [u1, u2, u3] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
check((await comment(A, "독자", "<b>첫 줄</b>\n둘째 줄")).status, 201, "댓글 등록");
await like(A, 1, u1); await like(B, 1, u2); await like(B, 1, u3); await like(B, -1, u3);
check(await one("select public.dispatch_notifications()"), true, "보낼 것이 있으면 함수를 부른다");
check(await one("select headers->>'x-notify-secret' from net.calls"), SECRET, "호출 암호를 함께 보낸다");
check([await run("wrong"), mails.length], [403, 0], "틀린 암호");
check([await run(null), mails.length], [403, 0], "암호 없음");
check([await run(), mails.length], [200, 1], "한 통으로 묶는다");
check(mails[0].body.subject, "[minorupdates] 댓글 1개, 좋아요 2개", "취소한 좋아요는 빠진다");
const text = mails[0].body.text;
for (const part of ["■ 글 & 제목", A, B, "댓글: 독자 (", "  <b>첫 줄</b>\n  둘째 줄"]) check(text.includes(part), true, `본문에 ${part}`);
check([mails[0].body.html, mails[0].body.to], [undefined, ["owner@example.test"]], "일반 텍스트로만 보낸다");
await expire();
check([await run(), mails.length], [200, 0], "보낸 묶음은 다시 보내지 않는다");
await like(A, -1, u1); await like(A, 1, u1);
check([await run(), mails.length], [200, 0], "24시간 안에 다시 누른 좋아요는 알리지 않는다");

// 실패와 재시도
await comment(A, "둘", "재시도");
mode = 500;
check([await run(), mails.length], [502, 1], "발송 실패");
const key = mails[0].key;
check([await run(), mails.length], [200, 0], "점유 중에는 다시 집지 않는다");
await like(B, 1, crypto.randomUUID());
mode = 200;
await expire();
check([await run(), mails.length], [200, 2], "실패한 묶음과 새 묶음을 함께 처리한다");
check([mails[0].key === key, mails[1].key === key], [true, false], "재시도는 같은 번호를 쓴다");
await comment(A, "셋", "이미 접수됨");
mode = "conflict";
check([await run(), mails.length], [200, 1], "이미 접수된 번호는 성공으로 본다");
await expire();
check([await run(), mails.length], [200, 0], "다시 보내지 않는다");
mode = 200;

// 삭제한 댓글, 오래된 알림
await comment(A, "넷", "지울 댓글");
await db.exec("delete from public.comments where content = '지울 댓글'");
check([await run(), mails.length], [200, 0], "발송 전에 지운 댓글은 빠진다");
await comment(A, "다섯", "오래된 댓글");
await db.exec("update public.notification_queue set created_at = now() - interval '25 hours' where sent_at is null");
check([await run(), mails.length], [200, 0], "24시간이 지난 알림은 포기한다");

// 비밀값이 없으면 묶음을 점유하지 않는다
await comment(A, "여섯", "설정 누락");
Deno.env.delete("RESEND_API_KEY");
check(await run(), 500, "키가 없으면 실패한다");
Deno.env.set("RESEND_API_KEY", "test");
check([await run(), mails.length], [200, 1], "키를 넣으면 바로 보낸다");

// 동시에 불러도 같은 묶음을 두 번 내주지 않는다
if (real) {
  await comment(A, "동시", "동시 요청");
  const claims = await Promise.all(Array.from({ length: 20 }, () => rest.call("POST", "rpc/claim_notifications", { p_secret: SECRET }, { key: SECRET_KEY })));
  check(claims.filter((c) => c.status === 200 && c.body).length, 1, "동시에 20번 점유해도 한 번만 내준다");
}

// 대기열 고장
await db.exec("alter table public.notification_queue rename to broken_queue");
check((await comment(B, "일곱", "대기열 고장")).status, 201, "대기열이 고장 나도 댓글은 저장된다");
const broken = crypto.randomUUID();
check([(await like(B, 1, broken)).status, (await like(B, -1, broken)).status], [200, 200], "대기열이 고장 나도 좋아요와 취소가 된다");

await Promise.all([rest.shutdown(), site.shutdown(), resend.shutdown()]);
} finally {
  await real?.close();
  await pglite?.close();
}
console.log(`모두 통과: ${passed}개 확인${real ? " (실제 PostgreSQL·PostgREST)" : ""}`);

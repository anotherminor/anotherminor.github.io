import { createClient } from "npm:@supabase/supabase-js@2.49.1";

// 새 댓글·좋아요를 한 통으로 묶어 글쓴이에게 보낸다. DB의 pg_cron만 부르며 브라우저에서는 쓰지 않는다.
// 로그에는 댓글 내용, 이메일 주소, 키를 남기지 않는다.

type Item = { kind: "comment" | "like"; slug: string; name: string | null; content: string | null; created_at: string };
type Batch = { batch_id: string; items: Item[] };

const MAX_BATCHES = 3;
const MAX_TITLES = 10;

const json = (body: Record<string, unknown>, status: number) => Response.json(body, { status });

function getAdminKey(): string {
  const rawSecrets = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (rawSecrets) {
    try {
      const parsed = JSON.parse(rawSecrets) as Record<string, unknown>;
      if (typeof parsed?.default === "string" && parsed.default.length > 0) return parsed.default;
      const first = Object.values(parsed).find((v): v is string => typeof v === "string" && v.length > 0);
      if (first) return first;
    } catch {
      // fall through
    }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Missing SUPABASE_SECRET_KEYS and SUPABASE_SERVICE_ROLE_KEY");
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? all;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : all;
  });
}

// 글 제목은 DB에 없으므로 공개된 화면에서 읽는다. 못 읽으면 주소만 적는다.
async function fetchTitle(siteOrigin: string, slug: string): Promise<string | null> {
  try {
    const res = await fetch(`${siteOrigin}${slug}`, {
      headers: { "Accept": "text/html", "User-Agent": "minorupdates-notify/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    const html = await res.text();
    if (!res.ok) return null;
    const raw = html.match(/<title>([^<]*)<\/title>/i)?.[1];
    return raw ? decodeEntities(raw).replace(/\s*\|\s*minorupdates\s*$/, "").trim() || null : null;
  } catch {
    return null;
  }
}

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  });

async function buildEmail(items: Item[], siteOrigin: string): Promise<{ subject: string; text: string }> {
  const comments = items.filter((item) => item.kind === "comment").length;
  const likes = items.length - comments;
  const summary = [comments && `댓글 ${comments}개`, likes && `좋아요 ${likes}개`].filter(Boolean).join(", ");

  const slugs = [...new Set(items.map((item) => item.slug))];
  const titles = await Promise.all(slugs.map((slug, i) => i < MAX_TITLES ? fetchTitle(siteOrigin, slug) : null));

  const sections = slugs.map((slug, i) => {
    const own = items.filter((item) => item.slug === slug);
    const ownLikes = own.filter((item) => item.kind === "like").length;
    const lines = [...(titles[i] ? [`■ ${titles[i]}`] : ["■ 제목을 불러오지 못한 글"]), `${siteOrigin}${slug}`];
    if (ownLikes) lines.push("", `좋아요 ${ownLikes}개`);
    for (const item of own) {
      if (item.kind !== "comment") continue;
      const name = (item.name ?? "").replace(/\s+/g, " ");
      const content = (item.content ?? "").split(/\r?\n/).map((line) => `  ${line}`).join("\n");
      lines.push("", `댓글: ${name} (${formatTime(item.created_at)})`, content);
    }
    return lines.join("\n");
  });

  return { subject: `[minorupdates] ${summary}`, text: `${sections.join("\n\n\n")}\n` };
}

type SendResult = "sent" | "retry" | "stop";

async function sendEmail(batchId: string, email: { subject: string; text: string }): Promise<SendResult> {
  let res: Response;
  let errorName = "";
  try {
    res = await fetch(Deno.env.get("RESEND_API_URL") ?? "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `notify-${batchId}`,
        "User-Agent": "minorupdates-notify/1.0",
      },
      body: JSON.stringify({
        from: Deno.env.get("NOTIFY_EMAIL_FROM") ?? "minorupdates <onboarding@resend.dev>",
        to: [Deno.env.get("NOTIFY_EMAIL_TO")],
        ...email,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const body = await res.json().catch(() => null);
    if (typeof body?.name === "string") errorName = body.name;
  } catch {
    console.error("resend request failed: network or timeout");
    return "retry";
  }
  if (res.ok) return "sent";
  // 같은 번호의 메일이 이미 접수됐고 그 사이 내용만 달라진 경우다(댓글 삭제 등). 다시 보내지 않는다.
  if (res.status === 409 && errorName === "invalid_idempotent_request") return "sent";
  console.error(`resend request failed: ${res.status} ${errorName}`);
  return res.status === 429 || res.status === 401 || res.status === 403 ? "stop" : "retry";
}

export async function handleNotifyReactions(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const secret = req.headers.get("x-notify-secret");
  if (!secret) return json({ ok: false }, 403);

  if (!Deno.env.get("RESEND_API_KEY") || !Deno.env.get("NOTIFY_EMAIL_TO")) {
    console.error("missing RESEND_API_KEY or NOTIFY_EMAIL_TO");
    return json({ ok: false }, 500);
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, getAdminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const siteOrigin = (Deno.env.get("SITE_ORIGIN") ?? "https://minorupdates.com").replace(/\/+$/, "");

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { data, error } = await sb.rpc("claim_notifications", { p_secret: secret });
    if (error) {
      if (error.code === "42501") return json({ ok: false }, 403);
      console.error(`claim failed: ${error.code}`);
      return json({ ok: false }, 500);
    }
    const batch = data as Batch | null;
    if (!batch) break;

    const result = await sendEmail(batch.batch_id, await buildEmail(batch.items, siteOrigin));
    if (result === "sent") {
      sent++;
      const { error: doneError } = await sb.rpc("complete_notifications", { p_secret: secret, p_batch_id: batch.batch_id });
      if (doneError) console.error(`complete failed: ${doneError.code}`);
    } else {
      failed++;
      if (result === "stop") break;
    }
  }
  return json({ ok: failed === 0, sent, failed }, failed ? 502 : 200);
}

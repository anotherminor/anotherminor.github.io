import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const ALLOWED_ORIGINS = new Set([
  "https://minorupdates.com",
  "http://localhost:1313",
  "http://127.0.0.1:1313",
  "http://localhost:1318",
  "http://127.0.0.1:1318",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PBKDF2_PREFIX = "pbkdf2_sha256$";

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://minorupdates.com";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin",
  };
}

function json(body: Record<string, unknown>, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildCorsHeaders(origin),
  });
}

// 신규 SUPABASE_SECRET_KEYS(sb_secret_*)를 우선 읽고, 전환 과도기 동안 레거시 SUPABASE_SERVICE_ROLE_KEY로 폴백한다.
function getAdminKey(): string {
  const rawSecrets = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (rawSecrets) {
    try {
      const parsed = JSON.parse(rawSecrets) as Record<string, unknown>;
      if (typeof parsed?.default === "string" && parsed.default.length > 0) {
        return parsed.default;
      }
      const first = Object.values(parsed).find((v): v is string => typeof v === "string" && v.length > 0);
      if (first) return first;
    } catch {
      // JSON 파싱 실패 시 레거시 키로 폴백
    }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Missing SUPABASE_SECRET_KEYS and SUPABASE_SERVICE_ROLE_KEY");
}

function extractClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || "unknown";
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

async function computeExpectedHash(storedHash: string, salt: string, password: string): Promise<string | null> {
  const enc = new TextEncoder();
  if (storedHash.startsWith(PBKDF2_PREFIX)) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) return null;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 1000000) return null;
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: enc.encode(salt),
        iterations,
      },
      keyMaterial,
      256,
    );
    const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
    return `pbkdf2_sha256$${iterations}$${hex}`;
  }

  // 레거시 SHA-256(salt + password) 하위 호환
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(salt + password));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handleDeleteComment(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return json({ message: "허용되지 않는 요청 방식입니다." }, 405, origin);
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return json({ message: "허용되지 않은 출처의 요청입니다." }, 403, origin);
  }

  let payload: { id?: unknown; password?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ message: "잘못된 요청 본문입니다." }, 400, origin);
  }

  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  const password = typeof payload?.password === "string" ? payload.password : "";

  if (!id || !password) {
    return json({ message: "댓글 ID와 비밀번호를 모두 입력해주세요." }, 400, origin);
  }
  if (!UUID_RE.test(id)) {
    return json({ message: "올바르지 않은 댓글 ID입니다." }, 400, origin);
  }
  if (password.length > 100) {
    return json({ message: "비밀번호 길이가 허용 범위를 초과했습니다." }, 400, origin);
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, getAdminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: rows, error: claimError } = await sb.rpc("claim_comment_delete_attempt", {
    p_id: id,
    p_client_ip: extractClientIp(req),
  });

  if (claimError || !Array.isArray(rows) || rows.length === 0) {
    return json({ message: "댓글을 조회하지 못했습니다." }, 500, origin);
  }

  const attempt = rows[0] as {
    status: string;
    password_hash: string | null;
    password_salt: string | null;
    failed_attempts: number;
    locked_until: string | null;
  };

  if (attempt.status === "rate_limited") {
    return json({ message: "삭제 시도가 너무 많습니다. 잠시 후 다시 시도해주세요." }, 429, origin);
  }
  if (attempt.status === "not_found") {
    return json({ message: "댓글을 찾을 수 없습니다." }, 404, origin);
  }
  if (attempt.status === "locked") {
    return json({ message: "비밀번호를 여러 번 틀려 잠시 잠겼습니다. 15분 후 다시 시도해주세요." }, 429, origin);
  }

  const storedHash = attempt.password_hash ?? "";
  const storedSalt = attempt.password_salt ?? "";
  const computed = await computeExpectedHash(storedHash, storedSalt, password);

  if (!computed || !timingSafeEqualHex(computed, storedHash)) {
    if (attempt.locked_until) {
      return json({ message: "비밀번호를 5회 틀려 15분 동안 삭제가 잠겼습니다." }, 429, origin);
    }
    return json({ message: "비밀번호가 틀렸습니다." }, 403, origin);
  }

  const { error: deleteError } = await sb.from("comments").delete().eq("id", id);
  if (deleteError) {
    return json({ message: "댓글을 삭제하지 못했습니다." }, 500, origin);
  }

  return json({ ok: true }, 200, origin);
}

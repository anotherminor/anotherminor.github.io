import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.1";

const ALLOWED_ORIGINS = new Set([
  "https://minorupdates.com",
  "http://localhost:1313",
  "http://127.0.0.1:1313",
  "http://localhost:1318",
  "http://127.0.0.1:1318",
]);

const SLUG_RE = /^\/posts\/[a-z0-9]+(-[a-z0-9]+)*\/$/;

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
      // fall through
    }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Missing SUPABASE_SECRET_KEYS and SUPABASE_SERVICE_ROLE_KEY");
}

function getSiteOrigin(): string {
  return (Deno.env.get("SITE_ORIGIN") ?? "https://minorupdates.com").replace(/\/+$/, "");
}

function extractClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || "unknown";
}

function isValidPostSlug(slug: string): boolean {
  return slug.length <= 200 && SLUG_RE.test(slug);
}

type PostState = "live" | "gone" | "unknown";

// 운영 사이트에서 글의 실제 상태를 확인한다.
// 404·410이거나 다른 주소로 넘기는 alias 페이지일 때만 "gone"이고, 시간 초과·5xx 등은 "unknown"이다.
async function checkLivePost(siteOrigin: string, slug: string): Promise<PostState> {
  if (!isValidPostSlug(slug)) return "unknown";
  const target = new URL(`${slug}?_=${Date.now()}`, `${siteOrigin}/`);
  if (target.origin !== new URL(siteOrigin).origin) return "unknown";

  try {
    const res = await fetch(target.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "Accept": "text/html",
        "Cache-Control": "no-cache",
        "User-Agent": "minorupdates-sync/1.0",
      },
      signal: AbortSignal.timeout(5000),
    });
    const html = await res.text();
    if (res.status === 404 || res.status === 410) return "gone";
    if (res.status !== 200) return "unknown";
    if (/http-equiv\s*=\s*["']?refresh/i.test(html)) return "gone";
    return html.includes(`data-slug="${slug}"`) || html.includes(`data-slug=${slug}`) ? "live" : "unknown";
  } catch {
    return "unknown";
  }
}

// PostgREST는 한 번에 최대 1,000행만 돌려주므로 끝까지 나눠 읽는다.
async function listSlugs(sb: SupabaseClient, isPublished: boolean): Promise<string[] | null> {
  const slugs: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from("published_posts")
      .select("slug")
      .eq("is_published", isPublished)
      .order("slug")
      .range(from, from + 999);
    if (error || !Array.isArray(data)) return null;
    slugs.push(...data.map((row: { slug: string }) => row.slug));
    if (data.length < 1000) return slugs;
  }
}

export async function handleSyncPosts(req: Request): Promise<Response> {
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

  let payload: { mode?: unknown; slug?: unknown; hints?: unknown } = {};
  try {
    const text = await req.text();
    if (text.trim()) payload = JSON.parse(text) ?? {};
  } catch {
    return json({ message: "잘못된 요청 본문입니다." }, 400, origin);
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, getAdminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const siteOrigin = getSiteOrigin();
  const clientIp = extractClientIp(req);

  // 1. 단일 신규 슬러그 즉시 검증 모드 (배포 직후 방문 시 자동 보완)
  if (typeof payload.slug === "string" && payload.slug.length > 0) {
    const slug = payload.slug.trim();
    if (!isValidPostSlug(slug)) {
      return json({ ok: false, message: "유효하지 않은 포스트 경로입니다." }, 400, origin);
    }

    const { data: existing } = await sb
      .from("published_posts")
      .select("is_published")
      .eq("slug", slug)
      .maybeSingle();

    if (existing?.is_published === true) {
      return json({ ok: true, published: true, cached: true }, 200, origin);
    }

    const { data: allowed, error: rlErr } = await sb.rpc("check_sync_rate_limit", {
      p_mode: "slug",
      p_client_ip: clientIp,
      p_slug: slug,
    });
    if (rlErr || allowed !== true) {
      return json({ ok: false, message: "확인 요청이 너무 많습니다. 잠시 후 다시 시도해주세요." }, 429, origin);
    }

    const state = await checkLivePost(siteOrigin, slug);
    if (state === "unknown") {
      return json({ ok: false, message: "사이트를 확인하지 못했습니다. 잠시 후 다시 시도해주세요." }, 502, origin);
    }
    if (state === "gone") {
      return json({ ok: false, published: false }, 404, origin);
    }

    const { error: upsertErr } = await sb
      .from("published_posts")
      .upsert({ slug, is_published: true, synced_at: new Date().toISOString() }, { onConflict: "slug" });

    if (upsertErr) {
      return json({ ok: false, message: "슬러그 등록에 실패했습니다." }, 500, origin);
    }
    return json({ ok: true, published: true, cached: false }, 200, origin);
  }

  // 2. 전체 sitemap 동기화 모드 (GitHub Actions 배포 직후 호출)
  const { data: allowed, error: rlErr } = await sb.rpc("check_sync_rate_limit", {
    p_mode: "sitemap",
    p_client_ip: clientIp,
    p_slug: "",
  });
  if (rlErr || allowed !== true) {
    return json({ ok: false, message: "동기화가 방금 실행되었습니다. 잠시 후 다시 시도해주세요." }, 429, origin);
  }

  let sitemapXml = "";
  try {
    const res = await fetch(`${siteOrigin}/sitemap.xml?_=${Date.now()}`, {
      method: "GET",
      redirect: "manual",
      headers: {
        "Accept": "application/xml, text/xml",
        "Cache-Control": "no-cache",
        "User-Agent": "minorupdates-sync/1.0",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status !== 200) {
      return json({ ok: false, message: `sitemap 응답 오류 (${res.status})` }, 502, origin);
    }
    sitemapXml = await res.text();
  } catch {
    return json({ ok: false, message: "sitemap을 불러오지 못했습니다." }, 502, origin);
  }

  const discovered = new Set<string>();
  const locRe = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  for (const match of sitemapXml.matchAll(locRe)) {
    try {
      const parsed = new URL(match[1]);
      if (isValidPostSlug(parsed.pathname)) {
        discovered.add(parsed.pathname);
      }
    } catch {
      // ignore invalid URLs
    }
  }

  // 배포 직후 CDN에 이전 sitemap.xml이 캐시되어 있을 때를 대비해 hints의 신규 슬러그도 직접 검증한다.
  if (Array.isArray(payload.hints)) {
    for (const rawHint of payload.hints.slice(0, 30)) {
      if (typeof rawHint !== "string") continue;
      const hint = rawHint.trim();
      if (!isValidPostSlug(hint) || discovered.has(hint)) continue;
      if (await checkLivePost(siteOrigin, hint) === "live") {
        discovered.add(hint);
      }
    }
  }

  if (discovered.size === 0) {
    return json({ ok: false, message: "발견된 포스트 슬러그가 없습니다." }, 502, origin);
  }

  // 내린 글이 CDN에 남은 옛 sitemap 때문에 되살아나지 않도록, 비공개였던 글은 실제 화면을 확인한 뒤에만 다시 연다.
  const withdrawn = await listSlugs(sb, false);
  if (!withdrawn) {
    return json({ ok: false, message: "슬러그 목록을 불러오지 못했습니다." }, 500, origin);
  }
  let recheckBudget = 20;
  for (const slug of withdrawn) {
    if (!discovered.has(slug)) continue;
    if (recheckBudget-- <= 0 || await checkLivePost(siteOrigin, slug) !== "live") {
      discovered.delete(slug);
    }
  }

  const nowIso = new Date().toISOString();
  const upsertRows = Array.from(discovered, (slug) => ({
    slug,
    is_published: true,
    synced_at: nowIso,
  }));

  for (let i = 0; i < upsertRows.length; i += 500) {
    const chunk = upsertRows.slice(i, i + 500);
    const { error } = await sb.from("published_posts").upsert(chunk, { onConflict: "slug" });
    if (error) {
      return json({ ok: false, message: "슬러그 목록 갱신에 실패했습니다." }, 500, origin);
    }
  }

  // sitemap에서 빠진 공개 슬러그는 실제로 404(또는 alias)인 것만 비공개로 전환한다.
  // 사이트 장애나 sitemap 오류만으로는 내리지 않으며, 통계 행은 건드리지 않는다.
  const active = await listSlugs(sb, true);
  if (!active) {
    return json({ ok: false, message: "슬러그 목록을 불러오지 못했습니다." }, 500, origin);
  }
  const missing = active.filter((slug) => !discovered.has(slug)).slice(0, 20);
  let unpublishedCount = 0;
  for (const slug of missing) {
    if (await checkLivePost(siteOrigin, slug) !== "gone") continue;
    const { error } = await sb
      .from("published_posts")
      .update({ is_published: false, synced_at: nowIso })
      .eq("slug", slug);
    if (error) {
      return json({ ok: false, message: "내린 글 반영에 실패했습니다." }, 500, origin);
    }
    unpublishedCount++;
  }

  return json({
    ok: true,
    published_count: discovered.size,
    unpublished_count: unpublishedCount,
  }, 200, origin);
}

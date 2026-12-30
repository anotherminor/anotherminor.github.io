// 격리 시험용 Supabase 대역. 메모리 안의 PostgreSQL(PGlite)과 PostgREST 흉내 서버를 띄우며 운영 서버에는 접속하지 않는다.
// 실제 환경과 다른 점: DB 연결이 하나뿐이라 동시 요청은 순서대로 처리된다.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

export const PUBLISHABLE_KEY = "sb_publishable_mock";
export const SECRET_KEY = "sb_secret_mock";
export const LEGACY_SERVICE_KEY = "legacy_service_role_mock";
const MAX_ROWS = 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*, authorization",
  "Access-Control-Allow-Methods": "*",
};

// 운영과 같은 조건: 스키마는 슈퍼유저가 아닌 소유자가 적용하고, 새 객체에 anon·authenticated 권한이 자동으로 붙는다.
export async function createDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role app_owner nologin;
    alter schema public owner to app_owner;
    grant usage on schema public, extensions to anon, authenticated, service_role, app_owner;
    set role app_owner;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  return db;
}

// 브라우저 대신 호출한다. ip는 Cloudflare가 붙이는 헤더 자리에 들어간다.
export const makeCall = (url: string) =>
  async (method: string, path: string, body?: unknown, options: { key?: string; headers?: Record<string, string>; ip?: string } = {}) => {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: options.key ?? PUBLISHABLE_KEY,
        "Content-Type": "application/json",
        ...(options.ip && { "cf-connecting-ip": options.ip }),
        ...options.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

export function startPostgrest(db: PGlite) {
  let queue: Promise<unknown> = Promise.resolve();
  const ident = (name: string) => {
    if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`bad identifier: ${name}`);
    return `"${name}"`;
  };

  const run = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const key = req.headers.get("apikey");
    const role = key === PUBLISHABLE_KEY ? "anon" : key === SECRET_KEY || key === LEGACY_SERVICE_KEY ? "service_role" : null;
    if (!role) return Response.json({ message: "Invalid API key" }, { status: 401 });

    const text = await req.text();
    const body = text ? JSON.parse(text) : null;
    const headers = JSON.stringify(Object.fromEntries(req.headers));

    return await db.transaction(async (tx) => {
      await tx.query("select set_config('request.headers', $1, true)", [headers]);
      await tx.exec(`set local role ${role}`);
      const path = url.pathname.replace("/rest/v1/", "");

      if (path.startsWith("rpc/")) {
        const fn = ident(path.slice(4));
        const names = Object.keys(body ?? {});
        const args = names.map((name, i) => `${ident(name)} => $${i + 1}`).join(", ");
        const { rows, fields } = await tx.query<Record<string, unknown>>(`select * from public.${fn}(${args})`, Object.values(body ?? {}));
        return Response.json(fields.length === 1 ? rows[0][fields[0].name] : rows);
      }

      const table = `public.${ident(path)}`;
      const params: unknown[] = [];
      const filters = [...url.searchParams].flatMap(([column, raw]) => {
        if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(column)) return [];
        if (raw.startsWith("eq.")) {
          params.push(raw.slice(3));
          return [`${ident(column)}::text = $${params.length}`];
        }
        if (raw.startsWith("in.(")) {
          params.push(raw.slice(4, -1).split(",").map((v) => v.replace(/^"|"$/g, "")));
          return [`${ident(column)}::text = any($${params.length}::text[])`];
        }
        throw new Error(`unsupported filter: ${column}=${raw}`);
      });
      const where = filters.length ? ` where ${filters.join(" and ")}` : "";

      if (req.method === "GET") {
        const columns = (url.searchParams.get("select") ?? "*").split(",").map((c) => c === "*" ? "*" : ident(c)).join(", ");
        const order = (url.searchParams.get("order") ?? "").split(",").filter(Boolean)
          .map((part) => `${ident(part.split(".")[0])} ${part.includes(".desc") ? "desc" : "asc"}`).join(", ");
        const limit = Math.min(Number(url.searchParams.get("limit") ?? MAX_ROWS), MAX_ROWS);
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const { rows } = await tx.query(`select ${columns} from ${table}${where}${order && ` order by ${order}`} limit ${limit} offset ${offset}`, params);
        if (req.headers.get("accept")?.includes("vnd.pgrst.object")) {
          return rows.length === 1 ? Response.json(rows[0]) : Response.json({ code: "PGRST116", message: "not one row", details: `The result contains ${rows.length} rows` }, { status: 406 });
        }
        return Response.json(rows);
      }
      if (req.method === "POST") {
        const rows = Array.isArray(body) ? body : [body];
        const columns = Object.keys(rows[0]).map(ident);
        const conflict = url.searchParams.get("on_conflict");
        const upsert = conflict
          ? ` on conflict (${ident(conflict)}) do update set ${columns.map((c) => `${c} = excluded.${c}`).join(", ")}`
          : "";
        await tx.query(
          `insert into ${table} (${columns.join(", ")}) select ${columns.join(", ")} from json_populate_recordset(null::${table}, $1::json)${upsert}`,
          [JSON.stringify(rows)],
        );
        return new Response(null, { status: 201 });
      }
      if (req.method === "PATCH") {
        const sets = Object.entries(body).map(([column, value]) => {
          params.push(value);
          return `${ident(column)} = $${params.length}`;
        });
        await tx.query(`update ${table} set ${sets.join(", ")}${where}`, params);
        return new Response(null, { status: 204 });
      }
      if (req.method === "DELETE") {
        await tx.query(`delete from ${table}${where}`, params);
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 405 });
    });
  };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const result = queue.then(() => run(req)).catch((err) => {
      const code = err?.code ?? "XX000";
      return Response.json({ code, message: err?.message ?? String(err) }, { status: code === "42501" ? 401 : 400 });
    });
    queue = result;
    const res = await result;
    for (const [name, value] of Object.entries(CORS)) res.headers.set(name, value);
    return res;
  });

  const url = `http://127.0.0.1:${server.addr.port}`;
  return { url, call: makeCall(url), shutdown: () => server.shutdown() };
}

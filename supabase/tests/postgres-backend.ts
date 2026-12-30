// 실제 PostgreSQL과 PostgREST를 임시 폴더에서 띄우는 시험 환경. 끝나면 프로세스와 폴더를 모두 지운다.
// 필요한 프로그램: brew install postgresql@17 postgrest (자동 시작 서비스는 등록하지 않는다)
import pg from "pg";
import { LEGACY_SERVICE_KEY, makeCall, PUBLISHABLE_KEY, SECRET_KEY } from "./mock-backend.ts";

const PG_BIN = Deno.env.get("PG_BIN") ?? "/opt/homebrew/opt/postgresql@17/bin";
const JWT_SECRET = "local-test-only-jwt-secret-0123456789abcdef";

const freePort = () => {
  const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
  const { port } = listener.addr as Deno.NetAddr;
  listener.close();
  return port;
};

async function sh(command: string, args: string[]) {
  const { success, stderr, stdout } = await new Deno.Command(command, { args, env: { LC_ALL: "en_US.UTF-8" }, stdout: "piped", stderr: "piped" }).output();
  if (!success) throw new Error(`${command} 실패\n${new TextDecoder().decode(stdout)}${new TextDecoder().decode(stderr)}`);
}

async function signJwt(role: string) {
  const encode = (value: Uint8Array | string) => btoa(typeof value === "string" ? value : String.fromCharCode(...value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unsigned = `${encode(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${encode(JSON.stringify({ role }))}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(JWT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${unsigned}.${encode(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(unsigned))))}`;
}

export async function startPostgres() {
  const dir = await Deno.makeTempDir({ prefix: "blog-pg-" });
  const [dbPort, apiPort, adminPort] = [freePort(), freePort(), freePort()];
  let postgrest: Deno.ChildProcess | undefined;
  let gateway: Deno.HttpServer<Deno.NetAddr> | undefined;
  let client: pg.Client | undefined;
  let started = false;

  const close = async () => {
    await client?.end().catch(() => {});
    await gateway?.shutdown();
    if (postgrest) {
      postgrest.kill("SIGTERM");
      await postgrest.status;
    }
    if (started) await sh(`${PG_BIN}/pg_ctl`, ["-D", `${dir}/data`, "-m", "immediate", "-w", "stop"]);
    await Deno.remove(dir, { recursive: true });
  };

  try {
    await sh(`${PG_BIN}/initdb`, ["-D", `${dir}/data`, "-U", "supabase_admin", "--auth=trust", "--no-sync", "-E", "UTF8", "--locale=en_US.UTF-8"]);
    await sh(`${PG_BIN}/pg_ctl`, [
      "-D", `${dir}/data`, "-l", `${dir}/postgres.log`, "-w",
      "-o", `-c listen_addresses=127.0.0.1 -c port=${dbPort} -c unix_socket_directories='' -c fsync=off -c deadlock_timeout=200ms`,
      "start",
    ]);
    started = true;

    // 운영과 같은 역할 구성: postgres는 슈퍼유저가 아니며, 접속 역할 authenticator가 anon·service_role로 전환한다.
    const url = (user: string) => `postgres://${user}@127.0.0.1:${dbPort}/postgres`;
    const superuser = new pg.Client({ connectionString: url("supabase_admin") });
    await superuser.connect();
    await superuser.query(`
      create role postgres login createdb createrole bypassrls;
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role authenticator login noinherit;
      grant anon, authenticated, service_role to authenticator;
      alter role anon set statement_timeout = '3s';
      alter role authenticated set statement_timeout = '8s';
      alter role authenticator set statement_timeout = '8s';
      alter role authenticator set lock_timeout = '8s';
      alter schema public owner to postgres;
      grant create on database postgres to postgres;
      create schema extensions;
      create extension pgcrypto with schema extensions;
      grant usage on schema public, extensions to postgres, anon, authenticated, service_role;
    `);
    for (const role of ["postgres", "supabase_admin"]) {
      for (const kind of ["tables", "functions", "sequences"]) {
        await superuser.query(`alter default privileges for role ${role} in schema public grant all on ${kind} to postgres, anon, authenticated, service_role`);
      }
    }
    await superuser.end();

    client = new pg.Client({ connectionString: url("postgres") });
    await client.connect();
    const db = {
      exec: async (sql: string) => void await client!.query(sql),
      query: async <T>(sql: string, params: unknown[] = []) => ({ rows: (await client!.query(sql, params)).rows as T[] }),
    };

    // 스키마를 적용하기 전부터 켜 둔다. 새 함수를 알아보는지(notify pgrst)까지 함께 시험된다.
    postgrest = new Deno.Command("postgrest", {
      env: {
        PGRST_DB_URI: url("authenticator"),
        PGRST_DB_SCHEMAS: "public",
        PGRST_DB_ANON_ROLE: "anon",
        PGRST_DB_MAX_ROWS: "1000",
        PGRST_DB_POOL: "30",
        PGRST_JWT_SECRET: JWT_SECRET,
        PGRST_SERVER_HOST: "127.0.0.1",
        PGRST_SERVER_PORT: String(apiPort),
        PGRST_ADMIN_SERVER_PORT: String(adminPort),
        PGRST_LOG_LEVEL: "crit",
      },
      stdout: "null",
      stderr: "null",
    }).spawn();
    for (let i = 0;; i++) {
      if (await fetch(`http://127.0.0.1:${adminPort}/ready`).then(async (r) => (await r.body?.cancel(), r.ok)).catch(() => false)) break;
      if (i > 100) throw new Error("PostgREST가 켜지지 않았습니다.");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    // Supabase 게이트웨이처럼 apikey를 역할이 담긴 JWT로 바꿔 넘긴다.
    const [anonJwt, serviceJwt] = [await signJwt("anon"), await signJwt("service_role")];
    gateway = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
      const key = req.headers.get("apikey");
      const jwt = key === PUBLISHABLE_KEY ? anonJwt : key === SECRET_KEY || key === LEGACY_SERVICE_KEY ? serviceJwt : null;
      if (!jwt) return Response.json({ message: "Invalid API key" }, { status: 401 });
      const { pathname, search } = new URL(req.url);
      const headers = new Headers(req.headers);
      headers.delete("host");
      headers.set("authorization", `Bearer ${jwt}`);
      const body = req.method === "GET" ? undefined : await req.arrayBuffer();
      const res = await fetch(`http://127.0.0.1:${apiPort}${pathname.replace("/rest/v1", "")}${search}`, { method: req.method, headers, body });
      return new Response(res.body, { status: res.status, headers: res.headers });
    });
    const gatewayUrl = `http://127.0.0.1:${gateway.addr.port}`;

    return {
      db,
      close,
      openRest: async () => {
        await new Promise((resolve) => setTimeout(resolve, 1000)); // 스키마 새로 읽기를 기다린다
        return { url: gatewayUrl, call: makeCall(gatewayUrl), shutdown: async () => {} };
      },
      serverLog: () => Deno.readTextFile(`${dir}/postgres.log`),
    };
  } catch (err) {
    await close();
    throw err;
  }
}

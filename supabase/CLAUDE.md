# CLAUDE.md — supabase/ (위험 구역)

이 디렉터리는 **프로덕션 데이터베이스**와 직접 연결된 코드를 포함한다.  
잘못된 변경은 실제 사용자 데이터(조회수, 좋아요, 댓글)에 영구적 영향을 준다.

## 포함 파일

| 파일 | 역할 | 위험도 |
|---|---|---|
| `schema.sql` | DB 테이블, 제약 조건, RLS 정책, RPC·트리거 함수, 최소 권한 정의 | 높음 — 프로덕션 DB에 직접 적용 |
| `functions/delete-comment/handler.ts` | 댓글 비밀번호(`PBKDF2`) 검증·잠금·삭제 Edge Function (Deno) | 중간 |
| `functions/sync-posts/handler.ts` | 실제 공개된 포스트 슬러그 동기화·검증 Edge Function (Deno) | 중간 |
| `functions/notify-reactions/handler.ts` | 새 댓글·좋아요 이메일 발송 Edge Function (Deno, Resend) | 중간 |
| `functions/*/index.ts` | `handler.ts`를 실행만 하는 진입점 | 낮음 |
| `tests/` | 운영에 접속하지 않는 격리 시험 | 낮음 |

## 핵심 구조

### 테이블

```sql
published_posts   -- 실제 공개된 포스트 슬러그 허용 목록 (slug PK, is_published, synced_at)
page_views        -- 포스트별 조회수 (slug PK, count >= 0)
page_likes        -- 포스트별 좋아요 (slug PK, count >= 0)
post_like_actors  -- 좋아요 한 번에 한 행 (slug, 브라우저 번호의 해시, 24시간 뒤 비우는 회선 해시, created_at)
comments          -- 댓글 (id, slug, name, content, password_hash, password_salt, created_at, failed_attempts, locked_until)
rate_limit_secret -- 요청자 IP 단방향 해싱용 내부 비밀 pepper 싱글턴
rate_limit_events -- 속도 제한 슬라이딩 윈도우 기록 (24시간 경과분 자동 정리)
notification_queue -- 이메일 알림 대기열 (댓글 본문 없이 id만, 7일 뒤 자동 정리)
keep_alive_state  -- keep-alive 전용 싱글턴 테이블 (id=true 고정, last_ping timestamptz)
```

### RPC 및 트리거 함수

```sql
increment_views(page_slug text)                        -- 공개 글 확인 + 30분 중복 방지 + 조회수 원자적 증가 (anon)
toggle_like(page_slug text, delta integer, like_id uuid) -- 공개 글 확인 + 브라우저 번호로 좋아요/취소, 회선별 개수 제한 (anon)
keep_alive()                                           -- 활성 신호 (GitHub Actions가 주 2회 호출, anon)
guard_comment_insert()                                 -- comments BEFORE INSERT 트리거 (공개 글·타임스탬프·도배 검증)
claim_comment_delete_attempt(p_id uuid, p_client_ip text) -- 댓글 삭제 시도 차감·5회 실패 시 15분 잠금 (service_role)
check_sync_rate_limit(p_mode text, p_client_ip text, p_slug text) -- sync-posts 호출 빈도 제한 (service_role)
queue_comment_notification() / queue_like_notification() -- 알림 대기열 AFTER 트리거 (오류가 나도 원래 요청은 성공)
dispatch_notifications()                               -- pg_cron이 5분마다 실행, 보낼 것이 있을 때만 notify-reactions 호출
claim_notifications(p_secret text)                     -- 알림 묶음 점유 (service_role)
complete_notifications(p_secret text, p_batch_id uuid) -- 알림 묶음 발송 완료 표시 (service_role)
```

`keep_alive()`는 `keep_alive_state`에 `(id: true, last_ping: now())`를 upsert하는 SECURITY DEFINER 함수다(2026-09-27부터, 경위는 `docs/decisions/site-and-backend.md#adr-004`). `.github/workflows/keep-alive.yml`이 호출 주체. `keep_alive_state` 외의 실사용 데이터 테이블에 쓰거나 활성 신호 외 목적으로 재활용하지 않는다. 상세 명세: `docs/spec.md` § 7.8.

### 권한 및 RLS 정책 요약

- 익명 블로그이므로 회원 로그인(`authenticated`) 권한은 부여하지 않고(Supabase Auth 신규 가입도 비활성화), `anon`과 `service_role`만 사용한다.
- `alter default privileges in schema public revoke all ... from public, anon, authenticated`와 `alter default privileges revoke execute on functions from public`(함수의 `PUBLIC` 권한은 스키마 단위로 회수되지 않는다)로 신규 객체의 자동 권한 개방을 막고 명시적 `GRANT`만 허용한다.
- `anon` 역할:
  - `page_views`, `page_likes`: `SELECT`만 허용 (쓰기는 `increment_views`, `toggle_like` RPC로만 수행)
  - `comments`: `SELECT`는 `id, slug, name, content, created_at` 5개 열만 허용 (`password_hash`·`password_salt`·`failed_attempts`·`locked_until` 비공개), `INSERT`는 `slug, name, content, password_hash, password_salt` 5개 열만 허용 (`id`·`created_at` 위조 차단), `DELETE`/`UPDATE` 불허
  - 내부 전용 테이블(`published_posts`, `post_like_actors`, `rate_limit_secret`, `rate_limit_events`, `notification_queue`, `keep_alive_state`): `anon` 접근 전면 차단
- `service_role`: 모든 권한 (`delete-comment`, `sync-posts` Edge Function에서 사용). `notification_queue`만은 직접 접근을 막고 `notify-reactions`가 위 두 RPC로만 다룬다.

### 요청자 구분과 한계

- 접속 회선은 `cf-connecting-ip`(Cloudflare가 붙여 외부에서 꾸밀 수 없음)로 구분하고, IPv6는 `/64` 대역으로 묶는다. IP 원문은 저장하지 않고 pepper를 섞은 SHA-256 해시만 남긴다.
- 좋아요는 "누가 눌렀나"와 "너무 많이 누르나"를 따로 본다. 누른 사람은 브라우저가 글마다 만들어 `localStorage`에 둔 임의 번호(`like_id_<slug>`)로 알아보고, 회선은 개수 제한(1분 20번, 글마다 하루 10개, 전체 하루 100개)에만 쓴다. 취소에는 회선 제한을 걸지 않는다.
- `like_id`는 글마다 달라 한 사람이 어떤 글들에 눌렀는지 이을 수 없다. 서버에는 해시만 있고 API로 읽을 수 없으므로 남의 좋아요를 취소할 수 없다.
- 조회수와 댓글은 회선으로만 구분한다. 조회수를 위해 독자를 따라다니는 번호를 만들지 않는다.
- pepper가 같은 DB에 있으므로 이 해시는 익명 정보가 아니라 가명 정보다. DB 전체가 유출되면 IPv4는 되짚을 수 있다. `rate_limit_events`와 `post_like_actors.network_hash`는 24시간이 지난 뒤 다음 요청 때 지워진다.
- 같은 공유기·회사·통신사 IP를 쓰는 사람들이 30분 안에 같은 글을 열면 조회수는 1만 오른다. 브라우저 저장 내용을 지우면 이미 누른 좋아요는 취소할 수 없고, 다시 누르면 새로 센다.
- 브라우저 번호를 쓰기 전(2026-12-31 00:43 커밋 `31688f6` 이전)에 누른 좋아요도 누가 눌렀는지 알 수 없어 취소되지 않는다. 하트를 끄더라도 수는 그대로이고, 다시 누르면 새로 센다. 기존 기록은 고치지 않는다.
- 여러 IP를 쓰는 공격은 완전히 막지 못한다. 댓글 전체 상한(1분 20개)이 마지막 방어선이다. 남의 댓글에 일부러 비밀번호를 틀려 15분씩 삭제를 막는 것도 가능하다.

### 공개 글 목록(`published_posts`) 동기화

- 배포 워크플로가 끝에 `sync-posts`를 부르고, 실패하면 두 번 더 시도한다. 그래도 빠진 새 글은 첫 방문자의 화면이 `sync-posts`를 불러 등록한다.
- 글을 내린 것으로 처리하는 조건은 sitemap에 없고 실제 주소도 404·410이거나 alias 페이지일 때뿐이다. 시간 초과·5xx·잘린 sitemap으로는 내리지 않으며, 통계 행은 어느 경우에도 지우지 않는다.

### 이메일 알림

- 구조와 비밀값은 `docs/spec.md` § 7.9, 선택 이유는 `docs/decisions/site-and-backend.md#adr-013`를 따른다.
- 호출 암호(`notify_secret`)는 `schema.sql`이 DB 안에서 만들어 Vault에 둔다. 꺼내서 저장소나 대화에 적지 않는다.
- 알림만 멈추기: `select cron.unschedule('notify-reactions');` 다시 켜기: `schema.sql`을 다시 실행한다.
- 발송 기록 확인: Edge Function 로그, `cron.job_run_details`, `net._http_response`.

## 격리 시험

`schema.sql`, `functions/`, `interactions.js`의 해시 계산을 고치면 실행한다. 운영에는 접속하지 않는다. 기본은 메모리 안의 PostgreSQL과 흉내 서버를 쓰고, `--postgres`를 주면 실제 PostgreSQL·PostgREST를 임시 폴더에 띄워 동시 요청까지 시험한 뒤 지운다. **SQL을 고쳤으면 `--postgres`까지 통과해야 한다.**

```bash
deno run -A --config supabase/tests/deno.json supabase/tests/verify-backend.ts
# 실제 PostgreSQL·PostgREST (처음 한 번: brew install postgresql@17 postgrest, 서비스 등록은 하지 않는다)
deno run -A --config supabase/tests/deno.json supabase/tests/verify-backend.ts --postgres
# 이메일 알림 (--postgres도 받는다)
deno run -A --config supabase/tests/deno.json supabase/tests/verify-notify.ts
# 백업 데이터로 이전·되돌리기까지 시험할 때는 끝에 백업 폴더를 붙인다
deno run -A --config supabase/tests/deno.json supabase/tests/verify-backend.ts --postgres "$PWD/local/supabase-backups/<폴더>"
```

Supabase 게이트웨이와 Edge Runtime의 동작은 확인하지 못한다. 운영 적용 직후 실제 호출로 따로 확인한다.

## 작업 전 필독 규칙

1. **schema.sql 변경 = 프로덕션 마이그레이션**
   기존 테이블의 제약 조건·컬럼 변경은 `CREATE TABLE IF NOT EXISTS`로 반영되지 않으므로 반드시 멱등 `ALTER TABLE` / `DO $$ ... $$` 블록을 함께 작성하고, 변경 후 Supabase SQL Editor에서 실행 및 카탈로그(`pg_constraint`, `role_table_grants`) 반영을 확인한다.

2. **RLS 및 기본 권한 주의**
   변경 전후 `pg_policies`, `information_schema.role_table_grants`, `information_schema.column_privileges`를 확인한다.

3. **공개 키(publishable) vs 비밀 키(secret / service_role)**
   - 공개 키(`sb_publishable_...`): `hugo.yaml`에 포함, 클라이언트에 노출됨 (의도적, 비-JWT이므로 `apikey` 헤더로 전송)
   - 비밀 키(`SUPABASE_SECRET_KEYS` / 과도기 폴백 `SUPABASE_SERVICE_ROLE_KEY`): Edge Function 런타임 환경변수에만 존재, 절대 저장소·클라이언트·GitHub Actions Secrets에 넣지 않는다

4. **Edge Function 배포**
   함수 변경 후 Supabase CLI로 배포:
   ```bash
   supabase functions deploy delete-comment --use-api --remote=<project-ref>
   supabase functions deploy sync-posts --use-api --remote=<project-ref>
   supabase functions deploy notify-reactions --use-api --remote=<project-ref>
   ```
   로컬 파일 변경만으로는 배포되지 않는다.

5. **데이터 삭제 불가역성**
   무료 플랜은 자동 일일 백업이 없으므로 스키마·데이터 작업 전 반드시 비공개 경로(`local/supabase-backups/`, Git 추적 제외)에 스냅샷을 남기고 격리 환경에서 먼저 검증한다.

## 연결 설정 위치

`hugo.yaml`:
```yaml
params:
  supabase:
    enabled: true
    url: "https://xxxx.supabase.co"
    anonKey: "sb_publishable_..."
    edgeFunctionUrl: "https://xxxx.supabase.co/functions/v1/delete-comment"
```

Edge Function 내부에서는 `SUPABASE_SECRET_KEYS`(`default`)를 우선 읽고, 레거시 키 비활성화 전 과도기 동안 `SUPABASE_SERVICE_ROLE_KEY`로 폴백한다.

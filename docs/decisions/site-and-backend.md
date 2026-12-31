# 사이트·백엔드 기반

기존 ADR 번호, 날짜, 상태와 결정문을 유지한다. 아래 목차에서 결정별 항목을 열 수 있다.

- [ADR 001: Hugo를 정적 사이트 생성기로 선택](#adr-001)
- [ADR 002: Supabase로 동적 인터랙션 구현](#adr-002)
- [ADR 004: keep_alive() select-1 no-op → 실제 I/O 방식으로 교체](#adr-004)
- [ADR 013. 댓글과 좋아요를 5분마다 묶어 이메일로 알린다](#adr-013)

---

<a name="adr-001"></a>

## ADR 001: Hugo를 정적 사이트 생성기로 선택

**상태:** 채택됨  
**날짜:** 초기 설정 시점

### 맥락

개인 블로그를 위한 SSG가 필요했다. 주요 후보: Hugo, Jekyll, Eleventy, Next.js.

### 결정

**Hugo**를 선택했다.

### 이유

- **빌드 속도**: 수백 개 포스트도 수초 내 빌드 완료. 콘텐츠가 늘어도 CI/CD 시간이 선형적으로 증가하지 않는다.
- **의존성 없음**: Go 단일 바이너리. Node.js/Ruby 없이도 `hugo` 명령 하나로 작동.
- **Page Bundle 구조**: `content/posts/{entry_id}/` 형태로 포스트와 이미지를 함께 관리. 이미지 처리(`images/`) 내장.
- **Go 템플릿**: 강한 타입, nil 안전성. 잘못된 변수 참조 시 빌드 타임에 오류 발생.
- **Permalinks 완전 제어**: URL 구조를 `hugo.yaml` 한 곳에서 명시적으로 선언. 우발적 변경 방지.

### 트레이드오프

- Go 템플릿 문법의 학습 곡선
- 플러그인 생태계는 Jekyll/Eleventy보다 작음
- 실시간 동적 기능(댓글, 좋아요)은 외부 서비스(Supabase) 필요

### 영향

- 콘텐츠는 반드시 Hugo가 인식하는 front matter 형식을 따라야 함
- 배포 산출물은 `public/` (빌드 후 정적 파일)
- 검색 기능은 빌드 후 Pagefind 인덱싱으로 구현

글 파일과 첨부 경로의 후속 결정은 [ADR 012](publishing-and-urls.md#adr-012)에 기록한다.

---

<a name="adr-002"></a>

## ADR 002: Supabase로 동적 인터랙션 구현

**상태:** 채택됨  
**날짜:** 소셜 기능 추가 시점

### 맥락

정적 사이트임에도 조회수, 좋아요, 댓글 기능이 필요했다.  
서버 없이 운영 가능한 BaaS(Backend as a Service)가 필요했다.

### 결정

**Supabase**를 동적 데이터 레이어로 선택.

### 이유

- **PostgreSQL**: 강력한 RLS(Row Level Security)로 클라이언트 직접 접근 시에도 보안 유지
- **Edge Functions**: 댓글 삭제 같은 서버 사이드 로직을 Deno 기반으로 실행
- **익명 API 키 노출 안전**: RLS 덕분에 anon 키를 클라이언트에 노출해도 허용된 작업만 가능
- **무료 티어**: 개인 블로그 트래픽 수준에서 비용 없이 운영 가능

### 구현

```sql
-- 조회수: page_views 테이블, increment_views() RPC
-- 좋아요: page_likes 테이블, toggle_like() RPC
-- 댓글: comments 테이블, RLS로 삭제는 Edge Function만 허용
```

자세한 내용 → `supabase/schema.sql`, `supabase/CLAUDE.md`

### 트레이드오프

- Supabase 서비스 다운 시 인터랙션 기능 전체 불가 (글 읽기는 정상)
- 댓글은 비밀번호 기반 → 계정 없는 익명 참여 가능하지만 비밀번호 분실 시 삭제 불가
- `hugo.yaml`에 Supabase URL/anon 키 포함 → 공개 저장소에서 의도적 노출 (RLS로 보호)

### 금지 사항

- `service_role` 키는 절대 클라이언트에 노출 금지
- `schema.sql` 변경 시 프로덕션 DB에 직접 영향 → `supabase/CLAUDE.md` 필독

---

<a name="adr-004"></a>

## ADR 004: keep_alive() select-1 no-op → 실제 I/O 방식으로 교체

**상태:** 채택됨
**날짜:** 2026-09-27

### 맥락

Supabase 무료 플랜은 7일간 DB 활동이 없으면 프로젝트를 자동 일시정지한다. 이를 막기 위해 `.github/workflows/keep-alive.yml`이 매주 월·목 `public.keep_alive()` RPC를 호출해왔고, 이 함수는 최초 도입 시점부터 `select 1;`만 반환하는 순수 no-op이었다(§ 7.8).

그런데 다음 세 시점에 "프로젝트가 곧 일시정지될 예정"이라는 경고 메일이 반복 수신되었다.

- 2026-06-19
- 2026-08-19
- 2026-09-27

세 번째 발생 시점에 GitHub 저장소의 `last-run.txt` 커밋 히스토리를 4월 25일부터 전수 조사했다. 결과: 월·목 스케줄대로 4일 이상 간격이 벌어진 적이 단 한 번도 없었다. 워크플로우 구조상 `curl --fail`이 실패하면 다음 스텝(커밋·푸시)이 실행되지 않으므로, 이 커밋들이 존재한다는 것 자체가 매번 RPC 호출이 200으로 성공했다는 증거다.

즉 **워크플로우도 RPC 호출도 한 번도 끊기지 않았다.** 그런데도 경고가 반복된다는 것은, Supabase의 "sufficient activity" 판정 로직이 `select 1`처럼 실제 테이블 I/O가 없는 상수 반환 호출을 활동으로 인정하지 않는다는 뜻으로 해석할 수밖에 없다.

### 결정

`keep_alive()`를 전용 싱글턴 테이블에 대한 실제 `INSERT ... ON CONFLICT DO UPDATE`(WAL 발생)를 일으키는 함수로 교체한다.

```sql
create table if not exists public.keep_alive_state (
  id         boolean     primary key default true,
  last_ping  timestamptz not null default now(),
  constraint keep_alive_state_singleton check (id)
);

alter table public.keep_alive_state enable row level security;
-- 의도적으로 정책 없음 + anon 테이블 GRANT 없음: Data API 직접 접근 불가.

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

revoke all on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon;
```

### 이유

- **기존 방식의 실증적 실패**: 3개월간 3회 반복 발생. 워크플로우 자체는 완벽히 정상 동작했으므로, 문제는 스케줄링이 아니라 RPC의 내용물이었다.
- **실사용 데이터와 분리**: `page_views`/`page_likes`에 인위적인 값을 흘려보내는 대안(예: `increment_views`를 keep-alive가 직접 호출)은 조회수·좋아요 통계를 오염시킨다. 전용 싱글턴 테이블은 이 부작용이 없다.
- **기존 보안 패턴 재사용**: `increment_views`/`toggle_like`와 동일하게 SECURITY DEFINER + RLS 활성화(정책 없음) 조합을 사용해, 이 프로젝트에 이미 확립된 "쓰기는 함수를 통해서만, 테이블 직접 노출 없음" 컨벤션을 그대로 따른다.
- **워크플로우 인터페이스 불변**: `POST /rest/v1/rpc/keep_alive` 호출 형태와 `{}` 바디는 그대로이며, `.github/workflows/keep-alive.yml`은 응답 바디를 검사하지 않으므로 워크플로우 파일 자체는 수정하지 않았다.

### 구현

```sql
-- supabase/schema.sql 참조 (Keep-Alive 섹션)
```

Supabase 프로덕션 프로젝트(`tcfrrkwmnpwsatpxvlbx`)에 마이그레이션으로 직접 적용 완료(2026-09-27). `select public.keep_alive();` 테스트 호출로 `keep_alive_state.last_ping`이 갱신됨을 확인.

### 트레이드오프

- 검증 항목이 하나 늘었다: 워크플로우 성공 여부(그린 체크)만으로는 부족하고, `keep_alive_state.last_ping`이 실제로 갱신되는지까지 확인해야 한다(§ 12.10 갱신).
- 그럼에도 불구하고 Supabase가 이 방식조차 활동으로 인정하지 않을 가능성은 완전히 배제할 수 없다. 재발 시 이 ADR을 갱신하고, Pro 플랜 전환(§ 11.5)을 재고한다.

### 이전에 검토했던 대안

- **Supabase Pro 업그레이드**: 일시정지 정책 자체를 회피할 수 있으나, 운영자가 비용 문제로 배제함.
- **`increment_views`/`toggle_like`를 keep-alive가 직접 호출**: 실사용 통계 오염 우려로 기각.
- **사람이 주기적으로 대시보드 방문**: 자동화 원칙에 어긋나고 재발 방지가 되지 않아 최후 수단으로만 남겨둠.

### 금지 사항

- `keep_alive()`는 `keep_alive_state` 외의 테이블에 쓰지 않는다.
- `keep_alive_state`에 anon용 SELECT/INSERT GRANT를 추가하지 않는다 (Data API로 노출할 이유가 없음).

---

<a name="adr-013"></a>

## ADR 013. 댓글과 좋아요를 5분마다 묶어 이메일로 알린다

**상태:** 채택됨 · 2026-12-31 00:50 (KST)

댓글과 좋아요는 Supabase DB에 저장되므로 알림도 Supabase 안에서 처리한다. DB 트리거가 대기열에 기록하고, `pg_cron`이 5분마다 확인해 새 기록이 있을 때만 Edge Function이 Resend로 메일을 보낸다. 구조와 비밀값은 `docs/spec.md` § 7.9를 따른다.

### 이유

- **5분 묶음:** 반응마다 보내면 댓글 도배가 그대로 메일로 온다. 묶으면 메일 수가 제한되고, 실패한 발송도 다음 차례에 다시 시도할 수 있다.
- **Resend:** 도메인을 인증하지 않아도 가입한 본인 주소로 보낼 수 있고, 무료 한도(하루 100통, 월 3,000통)로 충분하다. `Idempotency-Key`로 재시도 때 중복 발송을 막는다.
- **GitHub Actions를 쓰지 않음:** 정기 실행 시각이 보장되지 않고, DB를 읽을 비밀 키를 GitHub에 두어야 한다.

### 감수하는 점

- 익명 블로그라 글쓴이 본인의 댓글과 좋아요도 알림이 온다.
- 댓글의 이름과 내용이 발송을 위해 Resend를 거친다.
- 메일에 답장해도 독자에게 전달되지 않는다.

# 시스템 아키텍처

## 개요

```
작성자 (로컬)
    │
    ├─ 초안: 저장소 밖(노트 앱)에서 작성, 커밋하지 않음
    │
    ├─ hugo server ─────────────────────── localhost:1313 (최종본 프리뷰)
    │
    └─ git push origin main (또는 workflow_dispatch / PR은 validate-pr.yml)
           │
           ▼
    GitHub Actions (CI/CD)
           │
           ├─ npm ci                   (의존성 설치)
           ├─ npm run validate:content (front matter·경로·첨부 계약 검증)
           ├─ npm run test:content     (검증기 회귀 테스트)
           ├─ strip_metadata.py check  (이미지·영상 메타데이터 검사)
           ├─ npm run generate-tags    (발행 글 기준 태그 _index.md 생성)
           ├─ hugo --gc --minify       (정적 파일 빌드 → public/)
           ├─ pagefind --site public   (글 페이지만 검색 인덱스 생성)
           └─ GitHub Pages 배포 + sync-posts 호출 (push / workflow_dispatch)
                  │
                  ▼
           https://minorupdates.com
                  │
    브라우저 ◄──── HTML/CSS/JS (정적)
                  │
                  └─ Supabase API (조회수, 좋아요, 댓글) ──► Supabase DB
                                                              ▲
                                                              │ keep_alive() RPC
                                                              │
    GitHub Actions (cron, 매주 월·목 KST 10:17) ──────────────┘
           │
           └─ last-run.txt 자동 커밋 (저장소 활동 갱신 → 60일 워크플로우 비활성화 차단)
```

## 레이어별 역할

### 콘텐츠 레이어 (`content/`)

- 모든 글은 `content/posts/YYYY/MM-DD/<slug>.md` 본문 파일과(첨부가 있을 때만) 동명 폴더 `<slug>/`로 구성
- YAML front matter가 메타데이터 계약 정의
- Markdown 본문 + 소셜 임베드·자체 영상 단축코드
- 이미지·영상은 해당 글의 동명 폴더 `<slug>/images/`, `<slug>/videos/` 하위에 보관 (Hugo Page Resources)

### 템플릿 레이어 (`layouts/`)

- `_default/baseof.html`: 전체 HTML 껍데기 (head, header, main, footer)
- `single.html`: 개별 포스트 렌더링
- `_markup/render-link.html`: 다른 사이트로 가는 본문 링크를 새 탭으로 열게 함
- `partials/prose-content.html`: 이미지 바로 다음 줄의 글을 캡션으로 바꿈
- `partials/interactions.html`: Supabase 연동 UI (조회수, 좋아요, 댓글 폼)
- `shortcodes/`: 소셜 플랫폼 임베드 단축코드 9종 + 자체 호스팅 `video`; 유튜브 구간 재생은 지원하되 구간 반복은 지원하지 않음 ([ADR 015](decisions/video-and-media.md#adr-015))

### 스타일 레이어 (`assets/css/site.css`)

- OKLCH 색공간 CSS 커스텀 프로퍼티 기반 디자인 시스템
- 라이트/다크 모드는 `prefers-color-scheme`으로 시스템 설정을 따름 (토글 없음)
- 디자인 원칙: `.impeccable.md` 참조

### 스크립트 레이어 (`assets/js/`)

- `site.js`: 상대 시간, 임베드 높이·테마, 요약 눌러 들어가기, 코드 복사 (모든 페이지)
- `interactions.js`: 조회수·좋아요·댓글 (글 페이지만)
- `reaction-counts.js`: 글 끝의 ♥와 댓글 수 (홈·카테고리만)
- `search-init.js`: 검색 화면 (검색 페이지만)
- 빌드할 때 끝낼 수 있는 일은 템플릿에서 하고 스크립트로 하지 않음 (`docs/spec.md` § 11.4)

### 검색 레이어

- Pagefind: 빌드 산출물 중 글 페이지(`public/posts/`)만 인덱싱, 클라이언트 사이드 검색
- 관련 글: `layouts/partials/search-names.html`이 글의 태그와 `data/search_names.json`(승인한 태그 별칭)으로 표를 만들고, `search-init.js`가 직접 일치한 결과 아래에 보여 줌 ([ADR 014](decisions/search-and-discovery.md#adr-014))
- 개발 서버(`hugo server`)에서는 미작동 — 빌드 후 확인 필요

### 백엔드 레이어 (`supabase/`)

- **조회수**: 포스트 로드 시 RPC 호출로 자동 증가 (실제 블로그 주소가 아닌 미리보기는 읽기만 함)
- **좋아요**: 익명 토글 (글마다 만든 브라우저 번호로 중복 방지·취소, 접속 회선별 개수 제한). 좋아요 수와 댓글은 글 끝이 가까워질 때 불러옴
- **댓글**: 비밀번호 기반. 작성은 브라우저가 DB에 직접 저장하고, 삭제만 Edge Function(`delete-comment`)을 거침. 굵게·기울임·코드·목록·인용만 Markdown으로 표시
- **글 주소 등록**: 배포 직후 `sync-posts` Edge Function을 호출해 공개 글 주소를 DB에 등록 (등록 전인 글은 첫 방문 때 보완)
- **이메일 알림**: 새 댓글·좋아요를 DB 대기열에 모아 5분마다 Edge Function과 Resend로 글쓴이에게 발송 (`docs/spec.md` § 7.9)
- RLS 정책: `anon` 역할만 허용, 직접 삭제는 Edge Function만 가능
- **활성 유지**: `keep_alive()` RPC를 GitHub Actions가 주 2회 호출 (무료 플랜 7일 일시정지 회피)

### Keep-Alive 레이어 (`.github/workflows/keep-alive.yml`)

- 매주 월·목 KST 10:17 cron 트리거 + 수동 실행
- Supabase `rpc/keep_alive` POST → 무료 플랜 자동 일시정지 차단
- `last-run.txt`를 `github-actions[bot]` 명의로 자동 커밋·push → public 저장소 60일 비활성화에 따른 워크플로우 자동 비활성화 차단
- 상세 명세: `docs/spec.md` § 7.8

## 데이터 흐름: 새 글 발행

```
1. content/posts/YYYY/MM-DD/<slug>.md 작성 (새 태그가 있으면 scripts/tag-map.json에 매핑 추가)
2. npm run generate-tags             → content/tags/<slug>/_index.md 생성 (새 태그가 있을 때)
3. npm run validate:content          → front matter·경로·첨부 계약 검증
4. npm run test:content              → 검증기 회귀 테스트
5. 변경된 파일만 지정해 git add & git commit
6. git push origin main
7. GitHub Actions:
   a. npm ci
   b. validate:content & test:content (계약·회귀 검증)
   c. strip_metadata.py check (이미지·영상 메타데이터 검사)
   d. generate-tags (태그 페이지 최신화)
   e. hugo --gc --minify (빌드)
   f. pagefind (검색 인덱싱)
   g. GitHub Pages 배포
   h. sync-posts 호출 (새 글 주소를 Supabase에 등록, 실패해도 배포는 유지)
8. https://minorupdates.com/posts/{slug}/ 접근 가능
```

## URL 구조

```
https://minorupdates.com/
├── /posts/{slug}/             ← 개별 포스트 (영구 URL)
├── /categories/{category}/    ← 카테고리 목록
├── /tags/{slug}/              ← 태그 목록
├── /formats/link/             ← 외부 링크 모아보기
├── /archive/                  ← 전체 아카이브
├── /search/                   ← 검색 결과
├── /index.xml                 ← RSS
├── /posts/                    ← /archive/로 넘김
└── /about/                    ← 소개 페이지
```

퍼머링크 구조는 `hugo.yaml`의 `permalinks.posts`가 결정.  
**변경 시 기존 URL이 모두 깨지므로 절대 수정 금지.**

## 의존성 관계

```
post-files.js + tag-map.json ──► validate-content.js (계약·경로·첨부 검증)
                             └─► generate-tag-pages.js ──► content/tags/*/_index.md
                                                                 │
hugo.yaml ────────────────────────────────────────────────────── ┤
layouts/ ─────────────────────────────────────────────────────── ┤ ──► public/ (배포 산출물)
content/ ─────────────────────────────────────────────────────── ┤
static/ ──────────────────────────────────────────────────────── ┘
```

## 설계 결정 기록 (ADR)

결정 번호는 파일을 통합해도 유지한다. 아래 목록은 모든 결정의 현재 위치이며, 문서나 코드에 남은 ADR 번호만으로도 같은 항목을 찾을 수 있다.

| 주제 | 결정 |
|---|---|
| [사이트·백엔드 기반](decisions/site-and-backend.md) | [ADR 001](decisions/site-and-backend.md#adr-001) · [ADR 002](decisions/site-and-backend.md#adr-002) · [ADR 004](decisions/site-and-backend.md#adr-004) · [ADR 013](decisions/site-and-backend.md#adr-013) |
| [게시·파일 구조·URL](decisions/publishing-and-urls.md) | [ADR 003](decisions/publishing-and-urls.md#adr-003) · [ADR 006](decisions/publishing-and-urls.md#adr-006) · [ADR 009](decisions/publishing-and-urls.md#adr-009) · [ADR 012](decisions/publishing-and-urls.md#adr-012) |
| [화면·타이포그래피](decisions/presentation-and-typography.md) | [ADR 007](decisions/presentation-and-typography.md#adr-007) · [ADR 008](decisions/presentation-and-typography.md#adr-008) · [ADR 011](decisions/presentation-and-typography.md#adr-011) |
| [영상·미디어](decisions/video-and-media.md) | [ADR 010](decisions/video-and-media.md#adr-010) · [ADR 015](decisions/video-and-media.md#adr-015) |
| [검색·외부 탐색 정책](decisions/search-and-discovery.md) | [ADR 005](decisions/search-and-discovery.md#adr-005) · [ADR 014](decisions/search-and-discovery.md#adr-014) |

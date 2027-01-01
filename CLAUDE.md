# CLAUDE.md — anotherminor.github.io

## 왜 이 프로젝트가 존재하는가

개인 한국어 블로그. 글쓰기(단상), 미디어(영화·음악·게임), 테크 세 범주로 일상을 아카이빙한다.  
독자는 오롯이 글에 집중할 수 있어야 하며, URL은 영구적이어야 한다.

## 스택

| 레이어 | 기술 |
|---|---|
| SSG | Hugo |
| 배포 | GitHub Pages (`main` 브랜치 push → 자동 배포) |
| 검색 | Pagefind |
| 백엔드 | Supabase (조회수, 좋아요, 댓글) |
| Keep-Alive | GitHub Actions (`.github/workflows/keep-alive.yml`, 주 2회 cron) |
| 검증 | Node.js (`validate-content.js`) |

## 저장소 맵

```
CLAUDE.md               ← 지금 이 파일 (북극성)
hugo.yaml               ← Hugo 전역 설정
content/                ← 모든 글 (Markdown + YAML front matter)
  posts/YYYY/MM-DD/<slug>.md  ← 포스트 본문 (첨부가 있을 때만 동명 폴더 <slug>/images/, videos/)
  categories/           ← 카테고리 _index.md (thoughts / entertainment / tech)
  tags/                 ← 자동 생성 (generate-tag-pages.js, <slug>/_index.md)
data/search_names.json  ← 검색에 쓰는 태그 별칭. 승인한 것만 넣는다 (docs/spec.md 14.2)
layouts/                ← Hugo 템플릿
  partials/             ← 재사용 HTML 조각
  shortcodes/           ← 소셜 임베드 단축코드
  robots.txt            ← 크롤러 정책 (검색·AI 검색 허용, AI 학습 차단 → ADR 005)
assets/
  css/site.css          ← 디자인 시스템 (OKLCH 토큰 + 다크 모드, 시스템 설정 추종)
  js/                   ← 검색 초기화, 상호작용, 본문 보정
  icons/                ← 좋아요·조회수·댓글 아이콘 (SVG, partials/icon.html로 넣음)
static/                 ← CNAME, 로고, OG 이미지, 본문용 좁힌 글꼴(fonts/)
scripts/
  tag-map.json          ← 태그 한국어 표시명 ↔ 영어 슬러그 매핑 (진실의 원천)
  post-files.js         ← 글·첨부 경로 열거 및 날짜·동명 충돌·참조 검증
  validate-content.js   ← front matter 및 미디어 계약 검증
  validate-content.test.js ← 콘텐츠 검증기 회귀 테스트
  generate-tag-pages.js ← 태그 _index.md 자동 생성
  migrate-tags.js       ← front matter 한국어 태그 슬러그 변환 도구
  strip_metadata.py     ← 이미지·영상 메타데이터 제거·검사
  narrow_webfont.py     ← 본문 글꼴을 가로로 좁힌 웹폰트 생성 (ADR 011)
  prepare_video.py      ← 직접 찍은 영상을 올릴 수 있게 변환 (ADR 010)
supabase/               ← DB 스키마 + Edge Function (위험 구역 → supabase/CLAUDE.md)
.github/workflows/
  deploy-github-pages.yml ← Hugo 빌드·배포 (main push, workflow_dispatch)
  validate-pr.yml       ← main 대상 PR 검증·빌드
  keep-alive.yml        ← Supabase 무료 플랜 일시정지 방지 (주 2회 RPC ping + last-run.txt 자동 커밋)
last-run.txt            ← keep-alive 워크플로우가 자동 갱신 (수동 편집 금지)
docs/
  spec.md               ← 마스터 명세 (모든 규칙의 근거)
  architecture.md       ← 시스템 구조 개요
  decisions/            ← ADR (주제별 5문서, 기존 결정 번호 유지; docs/architecture.md의 ADR 목록 참조)
  runbooks/             ← 운영 절차서
.claude/
  hooks/                ← 자동 가드레일
```

## 규칙 & 제약

### URL 불변 원칙 (최우선)
- 퍼머링크 형식: `/posts/{slug}/` (2026-12-25 이전 형식 `/posts/YYYY/MM/{slug}/`은 연결하지 않아 404다 → [ADR 009](docs/decisions/publishing-and-urls.md#adr-009))
- **한 번 배포된 URL(slug)은 원칙적으로 변경하지 않는다** (예외 절차: `docs/decisions/publishing-and-urls.md#adr-003`)
- `slug`는 모든 글을 통틀어 하나뿐이어야 하며 예약어(`index`, `page`)는 쓸 수 없다 (`post-files.js`와 `validate-content.js`가 검사)
- 슬러그는 `hugo.yaml`의 permalinks 설정이 결정하며, front matter의 `slug` 필드가 최종 URL이 된다

### 태그 슬러그 시스템
- 태그는 front matter에 **영어 슬러그**로만 기입 (`tags: [film, disney-plus]`)
- 표시명 ↔ 슬러그 매핑은 `scripts/tag-map.json`이 진실의 원천
- 새 태그 추가 시: `tag-map.json` 수정 및 발행 글(`draft: false`)에 슬러그 기입 → `npm run generate-tags` 실행 (발행 글에서 사용된 태그만 `_index.md`가 생성된다)
- 한국어 태그를 직접 front matter에 쓰지 않는다
- 태그를 고르는 기준은 `docs/spec.md` 5.5를 따른다

### 초안 비공개 원칙
- 저장소는 공개이므로, 커밋된 내용은 나중에 지워도 기록에 남는다
- **최종본 이전의 초안은 저장소에 커밋하지 않는다.** 초안은 저장소 밖(로컬 노트 앱, 별도 비공개 공간)에서 쓰고, 완성된 최종본만 올린다
- `draft: true` 상태로 커밋하는 것도 금지한다(시범기간 운영 동안 한시적 허용). 저장소에 들어가는 글은 첫 커밋부터 `draft: false`다
- 에이전트가 글 작성을 도울 때도 같다: 초안은 대화나 저장소 밖 파일로 주고받고, 사용자가 최종본이라고 확인한 뒤에만 `content/posts/`에 커밋한다. 작업 중간 저장 커밋(WIP)도 만들지 않는다
- 근거: `docs/decisions/publishing-and-urls.md#adr-006`

### 글 올리기
- 직접 쓰는 글 → `docs/runbooks/content-publishing.md`
- 작업 폴더에서 옮겨 오는 글 → 절차와 산출물 모두 저장소 밖에 두고, 최종본만 `content/posts/`로 복사한다 (폴더와 절차 문서의 위치는 커밋하지 않는 `CLAUDE.local.md`에 적는다)

### 콘텐츠 계약
```yaml
title: "제목"                     # 필수
date: 2026-01-01T00:00:00+09:00  # 필수, KST
draft: false                     # 필수, 저장소에는 항상 false (초안 비공개 원칙. true는 시범기간 운영 동안 한시적 허용)
slug: "url-slug"                 # 필수, 한 번 설정 후 불변
categories: ["thoughts"]         # 필수, 셋 중 하나만
tags: [slug1, slug2]             # 영어 슬러그
summary: "한 줄 요약"             # 권장 (subtitle과 동시 사용 금지)
cover: "images/cover.webp"       # 선택, 현재 템플릿은 쓰지 않음
subtitle: "서브헤드라인"           # 선택, 글 페이지와 홈·카테고리 목록의 제목 바로 아래 표시 + 링크 미리보기 설명으로 사용 (summary와 택일, ADR 007)
```

### 이미지
- `content/`에 이미지(webp, jpg, png)를 넣거나 바꾸기 전에 반드시 `python3 scripts/strip_metadata.py strip <해당 포스트 첨부 폴더(content/posts/YYYY/MM-DD/<slug>) 또는 파일>`로 메타데이터(위치, 기기, 촬영 시각, XMP, ICC, 텍스트 등)를 지우고, 같은 대상에 `check`를 돌려 "남은 파일 0장, 오류 0장"이 나와야 커밋한다. 이 사이트는 이미지를 다시 만들지 않고 파일을 그대로 내보내므로, 파일에 남은 정보가 그대로 공개된다.

### 영상
- 직접 찍은 영상이고 멈춘 장면만으로 글의 뜻이 통하지 않을 때만 파일로 올린다. 남의 영상은 임베드하고, 60초가 넘으면 유튜브에 올려 임베드한다 (`docs/decisions/video-and-media.md#adr-010`)
- 예외: 유튜브에서 같은 장면을 찾지 못하면 작성자의 인스타그램 아카이브 폴더(저장소 밖, 읽기 전용)에 남은 원본 스토리 영상(60초 이하)을 작성자 확인을 거쳐 파일로 올린다
- 반드시 `python3 scripts/prepare_video.py <원본> <해당 포스트 Markdown 파일> <영어 이름>`으로 만든 파일만 넣는다. 원본은 저장소에 두지 않는다
- 만든 영상을 끝까지 보고, 얼굴·이름·주소·번호와 배경 음악이 들어 있으면 `--crop`, `--cover`, `--start`/`--end`, `--mute`로 뺀다
- 커밋 전에 이미지와 같은 `check`를 통과해야 한다. 한 개 10MB, 사이트 전체 300MB까지다

### 웹폰트
- 글꼴을 추가·교체하기 전에 라이선스의 변형·재배포 허용 여부를 확인하고, 허용되면 분할된 woff2를 쓴다
- 본문은 `Gothic A1`을 가로 95%로 좁힌 `Gothic A1 Narrow`(`static/fonts/`), 나머지 UI는 `Gothic A1`, 제목은 `Gowun Batang`(400·700)이다. 뒤의 둘은 Google Fonts 분할판이다 (`docs/decisions/presentation-and-typography.md#adr-008`, `docs/decisions/presentation-and-typography.md#adr-011`)
- 본문 장평을 `transform: scaleX()`로 조절하지 않는다 (인라인 코드가 겹치거나 눌린다)

### 문서의 일자 표기
- 문서를 보강하며 이정표나 기준이 되는 일자를 남길 때는 시각도 24시간제로 함께 적는다: `YYYY-MM-DD HH:MM` (KST). 시각은 기억이나 추측이 아니라 실제 시계(`date`)나 커밋 기록에서 확인한다

### 금지 사항
- `public/` 폴더를 직접 편집하지 않는다 (빌드 산출물)
- `node_modules/`를 건드리지 않는다
- 저장소의 어떤 파일에도 컴퓨터의 절대경로(`/Users/<사용자명>/...`)를 쓰지 않는다. 홈 아래는 `~/` 표기, 저장소 안은 상대경로로 쓴다. 커밋 전에 `git grep "Users/"`로 확인한다 (저장소가 공개라 한 번 올리면 기록에 남는다)
- `supabase/schema.sql`은 프로덕션 DB와 직결 — 반드시 supabase/CLAUDE.md 읽고 작업
- 사용자 승인 없이 배포된 글의 slug·date를 바꾸지 않는다
- 초안(`draft: true` 포함)이나 미완성 글을 커밋하지 않는다 (초안 비공개 원칙. `draft: true`는 시범기간 운영 동안 한시적 허용)
- `last-run.txt`를 직접 편집·삭제하지 않는다 (keep-alive 워크플로우 전용)
- `keep_alive()` RPC는 `keep_alive_state` 싱글턴 테이블에만 쓴다 (실사용 데이터 테이블에 쓰거나 활성 신호 외 목적으로 재활용 금지, `docs/decisions/site-and-backend.md#adr-004` 참조)
- 커밋 메시지·PR 제목과 본문·브랜치 이름에 특정 글, 태그, 카테고리의 주제나 내용을 직접 언급하지 않는다. 글은 날짜와 필요할 경우 시각으로만 가리킨다

## 주요 커맨드

```bash
hugo server                       # 로컬 프리뷰 (localhost:1313)
npm run validate:content          # front matter·경로·첨부 계약 검증
npm run test:content              # 콘텐츠 검증기 회귀 테스트
npm run generate-tags             # 태그 페이지 생성
npm run build:pages               # 프로덕션 빌드 + 검색 인덱싱
```

## layouts/ 규칙

Hugo 템플릿. 변경 시 사이트 전체에 영향.

- `_default/baseof.html` — 모든 페이지의 HTML 뼈대 (head/header/main/footer). 변경 시 전체 사이트 영향
- `_default/single.html` (포스트) · `home.html` (홈) · `list.html`/`term.html` (목록·카테고리·태그)
- `_markup/render-{image,link,codeblock}.html` — Markdown 렌더 커스텀. 다른 사이트 링크는 `render-link.html`이 새 탭으로 연다
- `partials/interactions.html` — Supabase 연동 UI. 변경 전 `supabase/CLAUDE.md` 읽기
- `partials/head.html` — SEO/메타. 변경 시 전체 사이트 영향
- `shortcodes/` — 소셜 임베드 (`youtube`, `youtube-shorts`, `instagram`, `tiktok`, `twitter`, `threads`, `facebook`, `applemusic`, `vimeo`). 단일 플랫폼 단위, 실패 시 원본 URL 링크로 fallback. `video`는 글 첨부 폴더의 mp4를 재생한다

### Go 템플릿 규칙

- nil 안전 접근: `.Params.X`를 직접 쓰지 않고 `with`나 `default ""`로 감싼다
- Partial 컨텍스트: 전체는 `.`, 선택적 전달은 `dict`
- 인라인 스타일 대신 `assets/css/site.css`의 CSS 커스텀 프로퍼티를 쓴다
- 클래스·id·`data-*` 이름을 바꾸기 전에 `assets/js`에서 그 이름을 검색한다. JS가 못 찾아도 빌드는 성공해 기능만 멈춘다
- 템플릿 캐시로 변경이 바로 반영 안 되면: `hugo --gc && hugo server`

## 참고 문서 위치

- 전체 명세 → `docs/spec.md`
- 시스템 구조 → `docs/architecture.md`
- 디자인 원칙 → `.impeccable.md`
- Supabase 위험 구역 → `supabase/CLAUDE.md`
- 스크립트 동작 → `scripts/CLAUDE.md`

## 설계 결정 기록 (ADR)

결정 번호는 파일을 통합해도 유지한다. 아래 목록은 모든 결정의 현재 위치이며, 문서나 코드에 남은 ADR 번호만으로도 같은 항목을 찾을 수 있다.

| 주제 | 결정 |
|---|---|
| [사이트·백엔드 기반](docs/decisions/site-and-backend.md) | [ADR 001](docs/decisions/site-and-backend.md#adr-001) · [ADR 002](docs/decisions/site-and-backend.md#adr-002) · [ADR 004](docs/decisions/site-and-backend.md#adr-004) · [ADR 013](docs/decisions/site-and-backend.md#adr-013) |
| [게시·파일 구조·URL](docs/decisions/publishing-and-urls.md) | [ADR 003](docs/decisions/publishing-and-urls.md#adr-003) · [ADR 006](docs/decisions/publishing-and-urls.md#adr-006) · [ADR 009](docs/decisions/publishing-and-urls.md#adr-009) · [ADR 012](docs/decisions/publishing-and-urls.md#adr-012) |
| [화면·타이포그래피](docs/decisions/presentation-and-typography.md) | [ADR 007](docs/decisions/presentation-and-typography.md#adr-007) · [ADR 008](docs/decisions/presentation-and-typography.md#adr-008) · [ADR 011](docs/decisions/presentation-and-typography.md#adr-011) |
| [영상·미디어](docs/decisions/video-and-media.md) | [ADR 010](docs/decisions/video-and-media.md#adr-010) · [ADR 015](docs/decisions/video-and-media.md#adr-015) |
| [검색·외부 탐색 정책](docs/decisions/search-and-discovery.md) | [ADR 005](docs/decisions/search-and-discovery.md#adr-005) · [ADR 014](docs/decisions/search-and-discovery.md#adr-014) |

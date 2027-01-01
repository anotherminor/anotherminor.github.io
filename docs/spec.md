# minorupdates.com 통합 명세서

블로그의 기획 원칙·구현 설정·운영 루틴·검증 기준을 하나로 합친 단일 기준 문서(Single Source of Truth).

## 1. 문서 목적 / 범위 / 독자

- 목적: 초기 구축, 운영, 수정, 이주 시 기준이 되는 명세를 고정한다.
- 범위: 현재 구축 범위와 후속 개선 메모까지 포함한다.
- 독자: 본인, 에이전트, 외주 구현자. 대화 로그 없이도 실행 가능해야 한다.

## 2. 목표와 원칙

### 2.1 목표

- 저널링·아카이빙 중심 블로그
- 카테고리
  - 소회 및 단상 (`thoughts`)
  - 작품 후기·감상 (`entertainment`)
  - 테크 관찰 (`tech`)

### 2.1.1 사용자·브랜드·디자인 원칙

원본은 `.impeccable.md`다. 색 비율은 뉴트럴 60 / 보조 회색 30 / 형광 포인트 10이며, 포인트 색은 의미를 가진 상태 변화와 행동 유도에만 쓴다.

### 2.2 운영 철학

- 간단한 정적 사이트를 유지한다.
- 글은 Markdown 파일로 관리한다.
- 정적 빌드 결과물만 호스팅에 배포한다.

### 2.3 빌드/호스팅 분리 원칙

- `Hugo`: 빌드(정적 산출물 생성)
- `GitHub Pages`: 호스팅·배포
- 경계면: `public/` 산출물 폴더

이 경계면을 지키면 빌더/호스트 교체가 쉬워진다.

### 2.4 이주 가능성 우선 규칙 (핵심)

- 콘텐츠는 `순수 Markdown + YAML front matter` 중심으로 유지한다.
- 빌더 전용 문법(Shortcode / Liquid / MDX)은 본문에서 최소화한다.
- 단, 반복 사용되는 소셜 임베드는 작성 편의를 위해 제한된 Hugo shortcode 사용을 허용한다.
- 이미지·첨부는 포스트 번들 상대경로 규칙을 고정한다.
- 퍼머링크 규칙은 초기에 고정하고 자주 바꾸지 않는다.
- 콘텐츠와 테마/레이아웃을 논리적으로 분리한다.

## 3. 확정 스택

| 역할 | 도구 |
|---|---|
| 작성 | Obsidian 혹은 유사 노트 앱 (초안은 저장소 밖에서 작성, § 3.2) |
| 저장소 | GitHub (단일 공개 저장소) |
| 빌드 | Hugo |
| 호스팅·배포 | GitHub Pages |
| 상호작용 | Supabase (조회수·좋아요·댓글) |
| 검색 | Pagefind |
| 임베드 | 플랫폼 공식 embed HTML (작성 시에는 Hugo shortcode 래퍼 우선) |
| Supabase 자동 일시정지 방지 | GitHub Actions (`keep-alive.yml`) |

### 3.1 저장소 공개 전략

- 단일 공개 GitHub 저장소를 사용한다.
- 사이트 소스와 콘텐츠는 같은 repo에 둔다.
- 상호작용 데이터는 Supabase 프로젝트로 연동한다.
- 이유: 초기 설정·운영 복잡도 최소화.

### 3.2 초안 비공개 원칙

- 최종본 이전의 초안은 저장소에 커밋하지 않는다. 초안은 저장소 밖(로컬 노트 앱, 별도 비공개 공간)에서 작성한다.
- `draft: true` 상태로 커밋하는 것도 금지한다(시범기간 운영 동안 한시적 허용). Hugo가 사이트에 노출하지 않을 뿐, 저장소 기록에는 남기 때문이다.
- 저장소에 들어가는 글은 첫 커밋부터 `draft: false`인 최종본이다. 작업 중간 저장 커밋(WIP)도 만들지 않는다.
- 발행 이후의 수정(오타·정정)은 기록에 남는 것을 감수한다.
- 에이전트가 작성을 도울 때도 초안은 대화나 저장소 밖 파일로 주고받고, 작성자가 최종본으로 확인한 뒤에만 커밋한다.
- 결정 경위: `docs/decisions/publishing-and-urls.md#adr-006`

## 4. 콘텐츠 계약 (Public Content Contract)

### 4.1 폴더 구조

- 포스트 본문: `content/posts/YYYY/MM-DD/<slug>.md`
- 포스트 자산(첨부가 있을 때만): `content/posts/YYYY/MM-DD/<slug>/images/...`, `content/posts/YYYY/MM-DD/<slug>/videos/...`
- 공용 자산: `static/`

### 4.2 날짜와 `slug`의 역할 분리

- `YYYY/MM-DD`는 작성일(+09:00)을 나타낸다.
- `slug`: 공개 URL 제어용 (URL 마지막 세그먼트)

예시:

- `content/posts/2026/02-22/hello-world.md`
- front matter: `slug: "hello-world"`
- 공개 URL: `/posts/hello-world/`

### 4.3 글과 동명 첨부 폴더 원칙

본문 파일 옆의 동명 폴더 `<slug>/` 아래에 `images/`와 `videos/`를 둔다(첨부가 없는 글에는 동명 폴더를 만들지 않는다). 날짜 폴더에는 여러 글이 함께 놓일 수 있으므로 이동·삭제는 본문 파일과 동명 첨부 폴더 단위로만 수행하며, 같은 날의 동명 첨부 처리 기준은 [ADR 012](decisions/publishing-and-urls.md#adr-012)를 따른다.

## 5. 메타데이터 계약 (YAML Front Matter Schema)

front matter는 YAML로 통일한다.

### 5.1 필수 필드

- `title` (string)
- `date` (datetime)
- `draft` (bool, 저장소에 커밋되는 글은 항상 `false`, § 3.2. `true`는 시범기간 운영 동안 한시적 허용)
- `slug` (string)
- `categories` (array, 길이 1)

허용 카테고리: `thoughts`, `entertainment`, `tech`.

### 5.2 권장 필드

- `tags` (array, 주제 태그만)
- `summary` (string, `subtitle`이 있으면 쓰지 않는다 — § 5.3)

### 5.3 선택 필드

- `subtitle` (string, 제목 바로 아래 표시되는 서브헤드라인)
  - 글 상세 페이지뿐 아니라 홈·카테고리 목록에서도 제목 바로 아래에 보인다.
  - RSS에서는 요약 앞에 `subtitle`을 넣는다(§ 8.7).
  - `summary`와 함께 쓸 수 없다. 둘 중 하나만 쓴다. 근거: `docs/decisions/presentation-and-typography.md#adr-007`
  - 링크 공유 미리보기(`og:description`, `twitter:description`), `meta description`, 목록 카드 스니펫에는 `subtitle`이 `summary` 자리를 대신해 들어간다.
- `formats` (array, 길이 1, `link`)
- `external_url` (`formats=["link"]`일 때 사용)
- `aliases` (이전 URL 경로 기록)
- `canonical` (교차 게시 시 정규 URL override)
- `cover` (string, 예: `images/cover.webp`), `updated` (datetime): 현재 템플릿은 두 값을 화면이나 메타 태그에 쓰지 않는다. OG 이미지는 사이트 공통 이미지다.

### 5.4 비권장/주의

- `url` 필드는 URL 규칙을 덮어쓸 수 있으므로 특별한 경우가 아니면 사용하지 않는다.

### 5.5 태그/포맷 운영 원칙

- `tags`는 글의 주제를 나타낸다. 글의 성격이나 형태를 나타내는 태그는 아래 「태그를 고르는 기준」에 적힌 `impressions`, `hands-on`, `retrospective`, `speculation`, `opinion`, `enthusiasm`, `deep-dive`, `news`, `interview`, `translation`만 쓴다.
- `formats`는 제목을 눌렀을 때 열리는 곳을 정한다. 글의 주제나 성격을 나타내는 데 쓰지 않는다.
  - 제목이 외부 원문으로 연결되어야 하는 글(링크 글): `formats: ["link"]`와 `external_url`을 둘 다 적는다.
  - 그 밖의 모든 글: `formats` 키를 적지 않는다. 빈 배열(`[]`)이나 빈 값도 넣지 않는다.
  - 허용값은 `link` 하나다. `news` 같은 다른 값을 만들지 않는다.
- 새 소식을 전하는 글에는 `tags`에 `news`(표시명 `소식`)를 넣는다. `formats`와는 따로 판단하므로, 링크 글이면서 새 소식을 전하는 글에는 `formats: ["link"]`와 `news` 태그를 둘 다 적는다.

**태그를 고르는 기준 (2026-12-27)**

- 태그는 "이것을 눌렀을 때 나올 글들이 이 글과 같은 이야기인가"로 정한다.
- 글이 실제로 다룬 것만 붙인다. 지나가며 언급한 것, 볼 수 있는 곳, 출처 언론사는 붙이지 않는다.
- 제목과 본문에 없어도 이미지, 임베드, 링크가 가리키는 것이 글의 주제면 붙인다. 태그를 정하기 전에 열어서 확인하고, 대상을 찾지 못하면 짐작해서 붙이지 않는다. 우연히 찍힌 것과 단순 출처는 주제로 보지 않는다. 제목이 글을 대표하는지도 이미지, 영상, 임베드까지 함께 보고 판단한다(2026-12-31 23:32부터).
- 주제 태그의 개수는 제한하지 않는다(2026-12-30 07:12부터, 그전에는 5개까지). 글이 다룬 주제가 많으면 모두 담고, 맞는 것이 없으면 비워 둔다. 개수를 채우려고 필요 없는 태그를 만들거나 붙이지 않는다.
- 새 주제 태그는 이름표에 맞는 것이 없을 때 실질적인 주제 2편 이상을 우선해 검토한다. 한 편뿐이면 기본적으로 보류하며 독립 검색 가치가 특별히 높은 경우 승인받아 예외로 만들 수 있다. 편수를 고정된 최소 기준으로 강제하지 않는다. 작품 태그의 이름은 한국 정식 제목을 쓴다. 카테고리와 같은 말은 쓰지 않는다.
- TV와 웹 예능 태그는 내용으로 나눈다(2026-12-31 22:46부터). 스트리밍 독점작도 같은 기준으로 판단하고, `tv-series`와 `tv-show`는 한 글에 함께 붙이지 않는다.
  - `tv-series`(표시명 `TV 시리즈`): 드라마, 시트콤, 연속 애니메이션처럼 서사가 여러 회차로 이어지는 작품.
  - `tv-show`(표시명 `TV 프로그램`): 예능, 토크쇼, 뉴스, 오디션 같은 비서사 방송 콘텐츠.
  - `web-variety-show`(표시명 `웹 예능`): 유튜브처럼 웹에서만 공개하는 예능. `tv-show`에 넣지 않는다.
  - `tv`(표시명 `TV`): 텔레비전 기기 자체를 다룬 글.
- `society`(표시명 `사회`)는 사람과 제도, 세태를 다룬 글에 붙인다. 기술의 윤리를 다룬 글에는 `ethics`를 쓴다.
- 인물 태그는 창작·연기·발언 등 그 사람을 실질적으로 다룬 글에 붙인다(2027-01-01 개정). 인물의 직업·인지도·독립 검색 가치와 등장 편수를 함께 고려하며, 널리 알려진 인물 및 분야 내 주요 인물은 실질 주제 2-3편, 개별 작품 제작 실무자는 3-5편 또는 여러 작품의 기여를 참고한다. 고정된 최소 편수는 아니다. 단순 명단이나 출처·우연한 노출은 승격 근거로 세지 않는다.
- 회사 태그는 회사 이야기일 때만 붙인다. 다만 메이저 배급사(디즈니, 워너 브라더스, 유니버설, 소니 픽처스, 파라마운트 등)의 태그는 예외로, 그 배급사의 작품을 다룬 글에도 붙인다(2026-12-30 09:44부터). 디즈니에는 픽사·마블·스타워즈·훌루의 작품도 들어간다. 시리즈에 속한 작품은 시리즈도 함께 붙인다.
- 글의 성격은 아래 일곱 태그로만 나타낸다. 맞는 것이 없으면 붙이지 않는다. 뉴스성 글, 인터뷰, 번역문에는 `news`, `interview`, `translation`을 쓴다.

| 이름 | 태그 | 붙이는 글 | 붙이지 않는 글 |
|---|---|---|---|
| 후기 | `impressions` | 작품이나 음반을 직접 보고 들은 감상 | 예고편 반응, 보기 전의 기대, 개봉이나 수상 소식 |
| 사용기 | `hands-on` | 기기, 앱, 서비스를 직접 써 본 글 | 발표나 기사만 보고 쓴 의견, 사고 싶다는 글 |
| 회고 | `retrospective` | 분기나 연말 결산, 지난 한 시기를 정리한 글 | 옛 기억이 한두 줄 나오는 글 |
| 추측 | `speculation` | 앞일을 내다보거나 알려지지 않은 까닭을 짐작한 글 | 루머를 옮기기만 한 글, 바람이나 기대 |
| 사견 | `opinion` | 소식이나 현안을 두고 자기 생각을 밝히는 것이 중심인 글 | 작품 감상, 앞일을 내다본 글, 의견이 한두 줄 덧붙은 소식 |
| 심취 | `enthusiasm` | 좋아해서 거듭 다루는 대상을 두고 애정을 드러내는 것이 중심인 글 | 작품을 보고 들은 감상, 한 번 언급한 대상, 예고편이나 소식에 대한 짧은 반응 |
| 탐구 | `deep-dive` | 한 주제를 깊이 파고들어 근거를 들며 분석한 글 | 짧은 관찰이나 의문, 남의 분석을 옮기거나 요약한 글 |

### 5.6 태그 slug 시스템

Obsidian 등 노트 앱은 태그에 한국어 특수문자·공백·콜론을 안정적으로 다루기 어렵다. 이를 해결하기 위해 포스트 front matter에는 영문 slug를 저장하고, 빌드 시 `_index.md`를 자동 생성해 Hugo가 한국어 표시 이름으로 렌더링한다.

**구조**

| 파일 | 역할 |
|---|---|
| `scripts/tag-map.json` | `"한국어 이름": "english-slug"` 매핑 테이블 |
| `scripts/generate-tag-pages.js` | 비-draft 포스트에서 slug를 수집해 `content/tags/<slug>/_index.md` 생성 |
| `content/tags/<slug>/_index.md` | Hugo 태그 페이지 제목 고정 (`title: "한국어 이름"`) |

**포스트 작성 규칙**

태그 입력 시 slug를 직접 사용한다.

```yaml
tags: [film, disney-plus, severance]
```

URL은 `/tags/film/`이 되고, 페이지 타이틀은 `영화`로 표시된다.

---

**절차**

태그 추가·이름 변경·삭제 절차는 `docs/runbooks/tag-management.md`, 스크립트 동작은 `scripts/CLAUDE.md`를 따른다. CI 배포 워크플로우는 `validate:content` 통과 후 `generate-tags`를 실행한다.

---

**검증 절차 / 자동 차단 범위**

1. `npm run validate:content`
   - front matter 계약 오류는 즉시 실패(exit 1).
   - 단독 Markdown 파일처럼 Hugo가 의도치 않은 포스트로 렌더할 수 있는 파일도 차단한다.
   - `tag-map.json`에 등록된 slug가 아닌 태그도 차단한다.
2. `npm run generate-tags`
   - `tag-map.json` JSON 파싱 오류만 즉시 실패(exit 1).
   - 매핑 누락·`__TODO__` 대기 태그·slug 충돌은 stderr 경고로만 알리고 종료 코드는 0.
3. `npm run migrate-tags` (선택) — front matter의 한국어 표시 이름을 slug로 일괄 변환하는 교정 도구. 검증 도구가 아니므로 정상 루틴 단계는 아니다.
4. GitHub Actions — `npm ci` 직후 `npm run validate:content`와 `npm run test:content`가 성공해야 `npm run generate-tags`, Hugo 빌드, Pagefind 인덱싱으로 진행한다.

따라서 현재 남아 있는 자동 검증 공백은 다음과 같다:

- slug 충돌·`__TODO__` 대기 태그가 있어도 CI가 실패하지 않는다.
- draft 포스트는 `generate-tags` 대상에서 제외되지만, `validate:content`가 draft를 오류로 막는다(§ 5.7. 시범기간 운영 동안 한시적 허용이라 지금은 통과시키고 경고만 낸다).

태그를 수정한 글은 발행 전에 반드시 `npm run generate-tags` 로그를 직접 확인한다.

### 5.7 콘텐츠 유효성 검사 (`validate-content.js` · `post-files.js`)

`scripts/validate-content.js`와 `scripts/post-files.js`는 `content/posts/` 하위의 경로·첨부 정합성과 모든 글 파일의 YAML 프론트매터·영상 용량을 검사하는 Node.js 스크립트다.

**경로·첨부 검사 항목 (`scripts/post-files.js`)**

- 허용 경로: 본문은 `content/posts/YYYY/MM-DD/<slug>.md`, 첨부는 `content/posts/YYYY/MM-DD/<slug>/(images|videos)/<파일>.(webp|png|jpg|jpeg|mp4)`만 허용 (`content/posts/` 루트 단독 파일, 심볼릭 링크, 허용 외 파일 및 빈 첨부 폴더 금지; 비어 있는 `YYYY`·`YYYY/MM-DD` 날짜 폴더만 예외)
- 날짜·슬러그 일치: `date`는 명시적 KST(`+09:00`) 유효 일시여야 하며 경로의 `YYYY/MM-DD`와 일치하고, 파일명(`<slug>.md`)과 front matter의 `slug`가 일치해야 함
- 예약어 `slug` 금지: `index`(번들 파일명 충돌) 및 `page`(목록 페이지네이션 `/posts/page/` 충돌) 금지
- 같은 날 동명 첨부 충돌 차단: 같은 `YYYY/MM-DD/` 아래 모든 글의 첨부 파일명을 대소문자 무시 및 유니코드 NFC 정규화 기준으로 비교해 중복 금지 ([ADR 012](decisions/publishing-and-urls.md#adr-012))
- 첨부 참조·포스터·고아 파일 대조: 본문과 `video` 단축코드(코드블록·인라인 코드 제외)에서 참조한 모든 `images/...`·`videos/...` 파일이 실제로 존재해야 하고, `.mp4` 영상을 참조하면 동명 대표 장면(`.webp` 포스터)도 함께 있어야 하며, 본문에서 참조하지 않는 미참조·소유 글 없는 고아 첨부 파일은 금지

**프론트매터·미디어 검사 항목 (`scripts/validate-content.js`)**

- 필수 필드 존재 여부: `title`, `date`, `draft`, `slug`, `categories`
- `title`, `slug`: 비어 있지 않은 문자열
- `slug`: 소문자 영문·숫자·하이픈만, 모든 글을 통틀어 유일(같은 URL 금지)
- `date`: 유효한 날짜/시간 값 (`updated`가 제공된 경우에도 유효한 날짜/시간)
- Hugo가 게시에서 빼는 날짜는 오류: 현재보다 뒤인 `date`·`publishDate`(`pubdate`, `published`), 이미 지난 `expiryDate`(`unpublishdate`). 머리말 이름의 대소문자는 가리지 않으며, `date` 밖의 값은 시간대까지 적어야 한다. 예약 게시는 지원하지 않는다
- `draft`: `false`만 허용(`true`는 시범기간 운영 동안 한시적 허용) (§ 3.2, [ADR 006](decisions/publishing-and-urls.md#adr-006))
- `categories`: 길이 1, 허용값 `[thoughts, entertainment, tech]`
- `formats`: 제공된 경우 길이 1, 허용값 `[link]`
- `formats: [link]`이면 `external_url`이 유효한 ASCII `http/https` URL이어야 함
- `tags`: 제공된 경우 배열이며 모든 항목이 `scripts/tag-map.json`에 등록된 슬러그여야 함
- `subtitle`과 `summary`는 함께 쓸 수 없음 (오류, [ADR 007](decisions/presentation-and-typography.md#adr-007))
- 영상 파일: `.mp4`만 허용, 한 개 10MB·사이트 전체 300MB 상한 ([ADR 010](decisions/video-and-media.md#adr-010))
- `url` 사용 시 경고 (`slug` 사용 권장)
- `external_url`이 있는데 `formats: ["link"]`가 없으면 경고
- 제어문자 포함 시 경고

**실행 및 회귀 테스트**

```bash
npm run validate:content
# 내부적으로: node scripts/validate-content.js --root "$PWD"
npm run test:content
# 내부적으로: node --test scripts/validate-content.test.js
```

오류가 하나라도 있으면 exit 1로 종료한다. 커밋 전에 로컬에서 실행한다.

**CI 연동**

GitHub Actions 배포 워크플로우(`deploy-github-pages.yml`, `main` push 및 `workflow_dispatch`)와 `main` 대상 PR 워크플로우(`validate-pr.yml`) 모두 `npm ci` → `npm run validate:content` → `npm run test:content` → 사진·영상 메타데이터 검사 → `npm run generate-tags` → Hugo 빌드 → Pagefind 인덱싱 순으로 실행한다. 검증이나 테스트가 실패하면 배포 산출물을 만들지 않는다.

## 6. URL / 분류 / 페이지 정책

### 6.1 포스트 URL 정책 (고정)

- 포스트 URL: `/posts/slug/`
- Hugo 설정: `permalinks.posts: /posts/:slug/`
- 배포한 URL은 원칙적으로 바꾸지 않는다. URL은 `slug`로만 정해지고 `date`와는 무관하다. 예외 절차는 § 9.2를 따른다.
- 2026-12-25 이전 형식(`/posts/YYYY/MM/slug/`)은 새 주소로 잇지 않으며 404가 된다 (§ 9.6, [ADR 009](decisions/publishing-and-urls.md#adr-009)).

### 6.1.1 사이트 루트 URL 정책 (GitHub Pages 기준)

GitHub Pages 사이트의 루트 URL은 저장소 유형에 따라 달라진다.

- 프로젝트 사이트: `https://<user>.github.io/<repo>/`
- 사용자 사이트: `https://<user>.github.io/`
- 커스텀 도메인: `https://<custom-domain>/`

현재 운영 방식:

- 사용자 사이트 repo(`anotherminor.github.io`)를 GitHub Pages 배포 원천으로 사용한다.
- 운영 기준 URL은 커스텀 도메인 `https://minorupdates.com/`이며 `hugo.yaml`의 `baseURL`, `static/CNAME`, repo variable `SITE_BASE_URL`을 여기에 맞춘다.

### 6.2 taxonomy / term 정책

Hugo는 기본적으로 taxonomy list(`/tags/`)와 term page(`/tags/foo/`)를 모두 생성하지만, 본 프로젝트는 다음과 같이 운영한다.

- taxonomy list(`/categories/`, `/tags/`, `/formats/`)는 생성하지 않는다.
- term page(`/categories/<term>/`, `/tags/<term>/`, `/formats/<term>/`)는 유지한다.

구현 설정:

- `disableKinds: [taxonomy]`
- `ignoreErrors: ["error-disable-taxonomy"]`

### 6.3 "9개 페이지" 정의

Hugo의 내부 kind 수가 아니라 사용자 화면 유형 기준이다.

1. 홈
2. 아카이브
3. 카테고리(term)
4. 태그(term)
5. 포맷(term)
6. 포스트 상세
7. About
8. 검색
9. 404

각 화면의 상세 규칙은 § 14.4를 따른다.

### 6.4 내비게이션 정책

고정 메뉴(노출): `thoughts`, `entertainment`, `tech`, `about`.

포맷 아카이브(`link`)는 메뉴에 노출하지 않고 배지 클릭 또는 직접 URL로 진입한다. 표시 규칙은 § 14.4에서 정의한다.

## 7. 구현 설정 (Hugo / GitHub Pages / Pagefind)

### 7.1 Hugo 설정 핵심 (`hugo.yaml`)

- `permalinks.posts: /posts/:slug/`
- `taxonomies: category/tags/format`
- `markup.goldmark.renderer.unsafe: true`
- `markup.goldmark.renderHooks.image.useEmbedded: fallback`
- `disableKinds: [taxonomy]`
- `ignoreErrors: ["error-disable-taxonomy"]`

목적:

- 임베드 HTML(raw HTML) 렌더링 허용 (직접 입력 및 shortcode 내부 출력 모두)
- taxonomy list 비활성화 + 빌드 로그 실패 리스크 완화

### 7.1.1 소셜 임베드 작성 규칙 (Hugo shortcode)

긴 embed HTML을 본문에 직접 붙여넣기보다 `layouts/shortcodes/`의 소셜 임베드 shortcode를 우선 사용한다. 이 규칙은 작성 편의를 위한 예외이며, 내부 구현은 플랫폼 공식 embed HTML/스크립트를 감싸는 방식으로 유지해 이식성을 크게 해치지 않는다.

현재 지원 shortcode:

- `youtube`, `youtube-shorts`
- `tiktok`, `instagram`, `twitter`, `threads`, `facebook`
- `applemusic`, `vimeo`
- `video`: 외부 임베드가 아니라 글 폴더의 mp4를 재생한다 ([ADR 010](decisions/video-and-media.md#adr-010)). 작은 영상은 너비를 320px까지 늘린다. 해상도가 낮아 늘리지 않을 영상에는 `natural="true"`를 붙인다

작성 원칙:

- 타인의 소셜미디어 게시물은 위 shortcode로 임베드할 수 있으면 원문을 찾아 임베드한다. 작성자의 이름이나 프로필 사진을 가린 캡처로 대신하지 않는다. 메신저 대화를 캡처로 실을 때는 타인의 이름·계정·프로필 사진을 가린다. 공개 게시물에 달린 타인의 공개 댓글은 가리지 않아도 된다. 다만 지인의 댓글, 비판하거나 놀리려고 인용한 댓글, 민감한 내용이 담긴 댓글, 미성년자로 보이는 사람의 댓글, 작성자가 요청한 댓글은 가린다.
- 본문에서는 URL 또는 영상 ID만 넘기는 한 줄 호출을 기본으로 한다.
- 세로형(`youtube-shorts`, `tiktok`)은 shortcode 내부에서 9:16 포트레이트 래퍼를 적용한다.
- Instagram / TikTok / Twitter(현 X)는 직접 iframe을 구성한다. Instagram은 iframe이 보내는 `MEASURE` postMessage로 높이를 자동 조정한다.
- Threads는 `blockquote.text-post-media`와 공식 `embed.js`를 사용하고, iframe 생성 후 postMessage로 높이를 자동 조정한다.
- Facebook은 `fb-post`와 공식 SDK를 사용한다. 높이는 SDK가 맞춘다.
- 임베드가 실패·지연돼도 원본에 갈 수 있게 링크를 출력한다. 플랫폼과 관계없이 임베드 아래에 항상 표시한다(`partials/social/source-link.html`). Threads·Facebook 임베드 안에 있는 링크는 CSS가 적용되지 않는 RSS 리더용이며 사이트에서는 숨긴다.
- 필요 시 raw HTML 임베드도 계속 허용한다 (예외 케이스 대응).
- YouTube URL에 `t=` / `start=` / `end=`가 있으면 embed 재생 구간으로 반영한다. 종료 시각(`end`)을 지정한 경우 해당 시각에 멈춘다. 구간 반복 옵션은 지원하지 않는다.
- 정지 이미지를 영상으로 복원할 때는 원래 장면과 구간이 맞는지, 출처와 공개 범위가 적절한지 확인한다. 직접 찍은 영상은 화면·음성의 개인정보도 확인한다. 원본과 편집이 다른 영상은 작성자의 승인 없이 대체하지 않고, 교체한 첨부는 복원할 수 있게 보존한다. [ADR 015](decisions/video-and-media.md#adr-015) 참조.
- Instagram 캐러셀 embed는 항상 첫 슬라이드를 표시한다. `img_index=`는 Instagram embed iframe이 무시하므로 특정 슬라이드를 꽂아 렌더할 수 없다. 특정 슬라이드를 강조해야 하면 해당 이미지를 별도로 저장해 일반 이미지로 삽입한다.
- Apple Music은 `Copy Embed Code`에서 얻은 공식 embed `src`(`https://embed.music.apple.com/...`)만 입력으로 사용하고, 일반 `music.apple.com/...` 공유 URL을 임의 변환하지 않는다.

본문 접힘 UI가 필요할 때는 HTML 표준 `details` / `summary`를 직접 사용한다. 브라우저 기본 기능이므로 이식성을 해치지 않는다. 긴 부연 설명·보충 메모·스포일러 등 처음부터 보일 필요가 없는 내용에 한해 제한적으로 사용하고, 글의 핵심 문장을 숨기는 용도로 쓰지 않는다.

예시:

```md
{{< youtube "https://www.youtube.com/watch?v=..." >}}
{{< youtube "https://www.youtube.com/watch?v=...&t=90&end=122" >}}
{{< youtube url="https://www.youtube.com/watch?v=..." start="90" end="122" >}}
{{< youtube-shorts "https://www.youtube.com/shorts/..." >}}
{{< tiktok "https://www.tiktok.com/@user/video/..." >}}
{{< instagram "https://www.instagram.com/p/..." >}}
{{< twitter "https://twitter.com/.../status/..." >}}
{{< threads "https://www.threads.com/@.../post/..." >}}
{{< facebook "https://www.facebook.com/.../posts/..." >}}
{{< applemusic "https://embed.music.apple.com/kr/album/...?..." >}}
{{< vimeo "https://vimeo.com/..." >}}
```

### 7.2 GitHub Pages 빌드/배포 인터페이스

- GitHub Actions에서 검증·빌드 후 `public/`을 GitHub Pages에 배포한다.
- 배포 워크플로우: `.github/workflows/deploy-github-pages.yml` (`main` 브랜치 push 및 `workflow_dispatch` 수동 실행)
- PR 검증 워크플로우: `.github/workflows/validate-pr.yml` (`main` 대상 `pull_request`, 배포 제외 동일 검증·빌드)

빌드 파이프라인 순서:

```sh
npm ci
npm run validate:content
npm run test:content
python3 scripts/strip_metadata.py check content static
npm run generate-tags
hugo --gc --minify --cleanDestinationDir --baseURL "${BASE_URL}"
npx --no-install pagefind --site public --glob "posts/**/*.html"
```

출력 디렉터리: `public`

### 7.3 GitHub Pages 배포 계약

- GitHub Actions로 빌드/배포한다 (`.github/workflows/deploy-github-pages.yml`).
- Hugo 버전 핀: `0.173.2` (배포와 PR 검사 워크플로우에 같은 값을 쓴다. 올리는 절차는 `docs/runbooks/deployment.md`)
- Node 버전 핀: `26` (배포와 PR 검사 워크플로우, `.nvmrc`에 같은 값을 쓴다. 올리는 절차는 `docs/runbooks/deployment.md`)
- 기본 `BASE_URL`: `actions/configure-pages`의 `base_url` 출력값 사용
- repo variable `SITE_BASE_URL`가 있으면 이를 우선 사용 (커스텀 도메인용)
- 커스텀 도메인은 GitHub Pages 설정(`Custom domain`)으로 연결하고, 필요 시 `static/CNAME`를 사용한다

`baseURL` 주입 우선순위:

1. `SITE_BASE_URL` (repo variable)
2. GitHub Pages 배포 URL (`actions/configure-pages` 출력값)

### 7.4 Pagefind 버전/실행 정책

- `pagefind`는 `package.json`의 `devDependencies`에 정확 버전으로 핀한다.
- lockfile 기반(`npm ci`)으로 설치한다.
- 실행은 `npx --no-install pagefind ...`를 사용한다.

주의:

- `npx pagefind`(자동 최신 설치) 방식은 쓰지 않는다.
- 로컬 검증 시에도 `public/` 잔여 산출물(특히 과거 draft 빌드 결과)이 검색 인덱스에 섞이지 않도록 Hugo 빌드에 `--cleanDestinationDir`를 포함한다.

검색 UX/인덱싱 대체안(JSON 인덱스)은 § 14.2에서 정의한다.

### 7.5 글로벌 타이포그래피 (cap-height 시스템)

글로벌 타이포그래피는 tonsky.me의 cap-height 기반 아이디어를 참고해, Gothic A1과 현재 레이아웃에 맞게 자체 구현했다. 원문 스타일시트를 복제하지 않고, cap-height 기준으로 본문·보조 텍스트 스케일을 계산하는 방식만 적용한다. 이 레이어는 `assets/css/site.css`의 `:root` 변수와 `body` 선언에서 관리한다.

**핵심 변수 (`assets/css/site.css` — `:root`)**

- `--cap-height`: 기준 cap-height (데스크탑 `calc(1rem * 11.75 / 16)`, 모바일 `calc(1rem * 10.8 / 16)`)
- `--cap-ratio`: cap-height → font-size 변환 비율 (`calc(1 / 0.698)`, Gothic A1 기준. 본문의 좁힌 글꼴도 높이가 같아 그대로 쓴다)
- `--font-smaller`: 보조 텍스트 최소 스케일 (`10/12 cap`)
- `--font-small`: 보조 텍스트 중간 스케일 (`11/12 cap`)
- `--reading-line-height-body`: 한글 본문 기본 행간 (`1.68`)
- `--reading-line-height-relaxed`: 리드 문장 등 넉넉한 읽기 행간 (`1.7`)
- `--reading-line-height-support`: 요약·검색 발췌·캡션용 보조 행간 (`1.58`)

**한글 읽기 텍스트 행간 운영 원칙**

- 행간은 포인트 수치가 아니라 읽을 때 보이는 글자 높이를 기준으로 잡는다.
- WCAG 최소 `1.5`는 목표값이 아닌 하한선으로 해석하며, 한글 읽기 텍스트는 `1.45`~`1.75` 범위에서 운용한다.
- `.prose-body`는 이 범위 안에서 `1.68`을 기본값으로 유지한다.
- 리드 문장·요약·검색 발췌·캡션 같은 읽기 계열 텍스트는 역할에 따라 `--reading-line-height-relaxed` 또는 `--reading-line-height-support`를 사용한다.
- 읽기 계열 텍스트의 행간은 개별 셀렉터에 숫자를 직접 복사하지 않고 읽기 전용 변수에서 선택한다.
- 네비게이션·메타·배지·입력창 같은 UI 크롬은 이 체계에 편입하지 않는다.

**모바일 분기**

`@media (max-width: 640px)`에서 `--cap-height`만 재선언하여 모든 파생 변수가 자동으로 스케일된다. 본문 글로벌 스케일을 약 8% 낮추는 목적이므로, 모바일에서도 동일하게 `--cap-height`만 조정하고 파생 변수 체계는 유지한다.

**금지 사항**

- `--cap-height`, `--cap-ratio`를 제거하거나 `clamp()` / fluid typography / 임의의 rem 재설계로 대체하지 않는다.
- 모바일 분기 media query(`max-width: 640px`)를 삭제하거나 다른 방식의 별도 font-size 하드코딩으로 대체하지 않는다.
- `body font-size`를 하드코딩된 rem/px로 바꾸지 않는다.
- 라이트/다크 모드 토글을 추가하지 않는다 (시스템 설정 추종 유지).

**변수 체계를 따르는 요소**

- `body` (font-size: `calc(--cap-height * --cap-ratio)`)
- `.prose-body` (font-size: `inherit`)
- `.meta`, `.prose-body figcaption` → `var(--font-smaller)`
- `.page-hero__lede`, `.entry-summary__snippet` → `var(--font-small)`

**별도 스케일 컴포넌트 (이 시스템의 영향을 받지 않음)**

- 네비게이션(`.site-nav a`, `.site-brand`), 푸터(`.site-footer`)
- 검색 UI(`.pagefind-ui`), 댓글(`.comments-section`)
- 헤딩(`h1`~`h6`, 각 clamp() 스케일)
- 아카이브 타임라인 요소
- 코드블록은 본문 스케일을 상속하되 배경·스크롤·모노스페이스 폰트는 별도 유지

**검증 기준값**

- 데스크탑(1rem=16px): body ≈ 16.83px
- 모바일(viewport ≤ 640px): body ≈ 15.47px
- 모바일/데스크탑 비율: 0.92배
- `text-size-adjust: none` (모바일 자동 확대 차단)

### 7.5.1 웹폰트

| 글꼴 | 용도 | 제공처 | 방식 |
|---|---|---|---|
| `Gothic A1 Narrow` (500·600·700·800) | 본문(`.prose-body`) | 저장소 `static/fonts/gothic-a1-narrow-95/` | Gothic A1 분할판을 가로 95%로 좁힌 파일 |
| `Gothic A1` (500·600·700·800) | 본문을 뺀 UI | Google Fonts | 글자 묶음별 분할판 |
| `Gowun Batang` (400·700) | 제목 | Google Fonts | 글자 묶음별 분할판 |
| `MonoplexNerd` (400) | 코드 | jsDelivr | 통파일 |

- Google Fonts 연결은 `layouts/partials/head.html`에서, 코드 글꼴은 `assets/css/site.css` 맨 위에서 관리하고, 모두 `font-display: swap`을 쓴다.
- Google Fonts 스타일시트(약 80KB)와 본문 글꼴 스타일시트는 `media="print"`로 받은 뒤 적용한다. 다 받을 때까지 화면이 비는 것을 막기 위해서다. 일반 `<link rel="stylesheet">`로 되돌리지 않는다.
- 본문의 장평은 글꼴 파일의 폭으로만 조절한다. `transform: scaleX()`로 문단을 누르면 인라인 코드까지 눌리거나 뒷글자와 겹치므로 쓰지 않는다. 글 제목의 `--title-scale-x`(90%)는 별개이며 그대로 둔다.
- `.prose-body`의 대체 글꼴에 `"Gothic A1"`을 넣지 않는다. 좁힌 글꼴의 스타일시트가 늦게 오면 원래 글꼴까지 내려받는다.
- 좁힌 글꼴은 `scripts/narrow_webfont.py`로 만든다. 글꼴 폴더의 `OFL.txt`는 지우지 않는다.
- 인용문은 `Gowun Batang`, 코드는 `MonoplexNerd`이므로 좁히지 않는다.
- 글꼴 굵기를 하나 더하면 스타일시트만 약 13KB 커진다. 쓰는 굵기만 요청한다.
- 글꼴을 추가하거나 바꾸기 전에 라이선스가 변형과 재배포를 허용하는지 먼저 확인한다.
- 허용되는 한글 글꼴은 woff2 형식의 분할판(`unicode-range`)을 쓴다.
- 제목 글꼴의 굵기는 400·700만 있다. 그보다 굵은 값을 지정하지 않는다.
- 본문 글꼴을 바꾸면 `--cap-ratio`를 새 글꼴에 맞게 다시 계산한다.
- 근거: `docs/decisions/presentation-and-typography.md#adr-008`, `docs/decisions/presentation-and-typography.md#adr-011`

### 7.6 색상 변수 시스템

색상 시스템은 `.impeccable.md`의 에디토리얼 흑백 저널 방향을 구현하는 기술 계층이다. 색은 화면마다 새로 고안하지 않고 `hugo.yaml`의 **6개 기준색**만 단일 지점에서 관리하며, CSS는 이 기준값에서 파생해 계산한다.

**기준색 정의 위치 (`hugo.yaml`)**

```yaml
params:
  colors:
    light:
      bg:     "..."   # 배경 기준색 (라이트)
      text:   "..."   # 글자 기준색 (라이트)
      accent: "..."   # 강조 기준색 (라이트)
    dark:
      bg:     "..."   # 배경 기준색 (다크)
      text:   "..."   # 글자 기준색 (다크)
      accent: "..."   # 강조 기준색 (다크)
```

색을 변경하려면 이 6개 값만 수정한다. 나머지 파생색은 자동 재계산된다.

**CSS 주입 흐름**

1. `layouts/partials/head.html`이 Hugo 템플릿으로 3개의 CSS custom property를 인라인 주입한다:
   - `--color-bg`, `--color-text`, `--color-accent` (라이트 기본)
   - `@media (prefers-color-scheme: dark)`에서 다크 기준색으로 교체
2. `assets/css/site.css`는 이 3개 변수를 기준으로 파생 변수를 계산한다.

**파생색 계산 원칙**

파생색은 기준 변수에서 oklch 밝기(`l`) 조정 공식으로 만든다.

```css
/* 기준색보다 δ만큼 밝게 */
oklch(from var(--color-bg) calc(l + δ) c h)

/* 기준색보다 δ만큼 어둡게 */
oklch(from var(--color-bg) calc(l - δ) c h)

/* 투명도 조합 */
oklch(from var(--color-accent) calc(l + δ) c h / α)
```

- `δ`는 oklch lightness 절댓값 차이 (0.0~1.0 범위)
- 색상(`h`)·채도(`c`)는 기준색에서 그대로 상속
- 색 값을 직접 하드코딩하지 않는다 (단, `--accent-ink`처럼 기준색과 무관한 고정색은 예외 허용)

**라이트 / 다크 모드 파생 방향**

| 계열 | 라이트 파생 방향 | 다크 파생 방향 |
|------|----------------|--------------|
| `--color-bg` 기반 (배경·선) | 밝기 ↑ = 더 밝은 표면, ↓ = 구분선 | 밝기 ↑ = 더 밝은 표면, 구분선 |
| `--color-text` 기반 (글자) | 밝기 ↑ = 흐린 글자 | 밝기 ↓ = 흐린 글자 |
| `--color-accent` 기반 (강조) | 밝기 ↓ = strong, ↑ = soft | 밝기 ↑ = strong, ↓ = soft |

**금지 사항**

- `hugo.yaml`의 6개 기준색 외 색 값을 CSS에 직접 하드코딩하지 않는다.
- 새 파생색 추가 시 반드시 `oklch(from var(--color-*) ...)` 공식을 따르고, 조정 δ값을 주석으로 명시한다.

### 7.7 Supabase 설정 및 스키마 관리

#### 설정 위치

`hugo.yaml`의 `params.supabase`에서 관리한다.

```yaml
params:
  supabase:
    enabled: true
    url: "https://<project-ref>.supabase.co"
    anonKey: "<anon-key>"
    edgeFunctionUrl: "https://<project-ref>.supabase.co/functions/v1/delete-comment"
```

`interactions.html` 파셜이 이 값을 HTML `data-*` 속성으로 주입한다. anon 키는 공개 설계(publishable key)이므로 소스에 포함해도 무방하다. 실제 접근 제어는 RLS 정책과 Edge Function 비밀번호 검증으로 처리한다.

#### 스키마 관리

DB 스키마는 `supabase/schema.sql` 단일 파일로 관리한다. 마이그레이션 파일 누적 방식을 사용하지 않으며, 파일은 항상 현재 DB의 최종 상태를 반영한다.

이 파일은 운영 DB에 여러 번 실행해도 결과가 같도록 손으로 관리하는 스크립트다. `supabase db dump`로 덮어쓰면 기존 테이블을 고치는 구문과 권한 회수가 사라지므로 덮어쓰지 않는다. 대시보드에서 바꾼 것이 있으면 같은 내용을 이 파일에 직접 옮긴다.

변경 이력은 git history로 추적한다. 운영 DB에 적용하기 전에 `supabase/CLAUDE.md`의 「격리 시험」을 통과시킨다.

#### 초기 적용 순서

1. Supabase 대시보드 `Authentication → Sign In / Providers`에서 신규 회원가입(`Allow new users to sign up`) 비활성화 확인
2. Supabase SQL Editor에서 `supabase/schema.sql` 실행 (테이블·제약·RLS·RPC·트리거·권한 생성)
3. Edge Function 배포 및 공개 슬러그 초기 동기화:
   ```bash
   supabase functions deploy delete-comment --use-api --remote=<project-ref>
   supabase functions deploy sync-posts --use-api --remote=<project-ref>
   supabase functions deploy notify-reactions --use-api --remote=<project-ref>
   ```
   배포 직후 `sync-posts`가 `sitemap.xml`을 읽어 공개 글 슬러그를 `published_posts`에 등록한다(`.github/workflows/deploy-github-pages.yml` 배포 단계 및 첫 방문 시 자동 보완 포함).
4. `hugo.yaml`의 `params.supabase` 값이 실제 프로젝트와 일치하는지 확인

#### Data API 최소 권한 정책

`supabase/schema.sql`은 `alter default privileges in schema public revoke all ... from public, anon, authenticated`와 `alter default privileges revoke execute on functions from public`로 신규 객체의 자동 권한 개방을 차단하고, 익명 블로그에 필요한 `anon` 권한만 명시적으로 부여한다(`authenticated` 역할에는 권한을 부여하지 않는다).

**규칙**

- `schema.sql`에 새 테이블을 추가할 때는 RLS를 켜고 `revoke all` 뒤 필요한 최소 권한만 `GRANT`한다(내부 전용 테이블은 `anon` GRANT를 주지 않는다).
  ```sql
  grant select on public.<table> to anon;          -- 읽기 전용 공개 테이블
  grant all on public.<table> to service_role;     -- Edge Function용
  ```
- 새 함수는 `PUBLIC` 실행 권한 없이 만들어진다. 스키마와 관계없이 필요한 역할에 `grant execute`를 직접 적는다.
- 기존 테이블에 제약 조건이나 컬럼을 추가할 때는 `create table if not exists`에만 적지 말고 재실행 시 반영되는 멱등 `alter table` / `do $$ ... $$` 블록을 함께 둔다.
- 공개 키(`sb_publishable_...`)는 JWT가 아니므로 `apikey` 헤더로 전송한다(레거시 `eyJ...` 키 호환 분기만 예외).
- 운영 DB의 현재 권한과 제약 상태는 Supabase 대시보드의 **Security Advisor** 및 `information_schema.role_table_grants`·`pg_constraint` 조회로 확인한다.

#### 관련 파일

| 항목 | 경로 |
|---|---|
| Hugo 설정 | `hugo.yaml` `params.supabase` |
| DB 스키마 | `supabase/schema.sql` |
| 렌더링 파셜 | `layouts/partials/interactions.html` |
| 댓글 삭제 Edge Function | `supabase/functions/delete-comment/handler.ts` (`index.ts`는 실행만) |
| 공개 슬러그 동기화 Edge Function | `supabase/functions/sync-posts/handler.ts` (`index.ts`는 실행만) |
| 이메일 알림 Edge Function | `supabase/functions/notify-reactions/handler.ts` (`index.ts`는 실행만) |
| 격리 시험 | `supabase/tests/verify-backend.ts`, `supabase/tests/verify-notify.ts` |

### 7.8 Supabase 자동 일시정지 방지 (keep-alive 워크플로우)

Supabase 무료 플랜 프로젝트는 7일간 DB 활동이 없으면 자동 일시정지된다. 이를 방지하기 위해 GitHub Actions로 주기적 ping을 수행하며, 동시에 동일 워크플로우가 저장소에 작은 활동 파일을 커밋해 GitHub public 저장소 60일 비활성으로 인한 scheduled workflow 자동 비활성화도 함께 차단한다.

**구현 위치**

- 워크플로우 파일: `.github/workflows/keep-alive.yml`
- Supabase DB 함수/테이블: `public.keep_alive()`, `public.keep_alive_state` (`supabase/schema.sql`에 포함, 프로덕션엔 마이그레이션으로 적용됨)
- 활동 파일: 저장소 루트 `last-run.txt` (워크플로우가 자동 갱신·커밋)

**Supabase RPC**

`keep_alive()`는 전용 싱글턴 테이블 `keep_alive_state`에 upsert하는 SECURITY DEFINER 함수이며, `anon`은 함수 실행만 할 수 있고 테이블에는 접근할 수 없다. 정의는 `supabase/schema.sql`, 실제 I/O를 내는 방식으로 바꾼 경위는 `docs/decisions/site-and-backend.md#adr-004`를 따른다. 조회수·좋아요 통계에는 영향을 주지 않는다.

**워크플로우 동작 요약**

- 트리거: `schedule: "17 1 * * 1,4"` (UTC) — 매주 월·목 KST 10:17 + `workflow_dispatch` 수동 실행
- Step 1 — Checkout (`actions/checkout@v7`)
- Step 2 — `curl`로 `${SUPABASE_URL}/rest/v1/rpc/keep_alive` POST 호출 (`apikey` 헤더에 `SUPABASE_ANON_KEY` 적용, 레거시 `eyJ...` 키일 때만 `Authorization`도 보냄)
- Step 3 — `last-run.txt`에 UTC 타임스탬프 기록 후 `github-actions[bot]` 명의로 자동 커밋·push (`|| exit 0`로 변경 없을 때 실패 방지)

**필수 GitHub 설정**

- Secrets (`Settings → Secrets and variables → Actions`)
  - `SUPABASE_URL` — 예: `https://<project-ref>.supabase.co`
  - `SUPABASE_ANON_KEY` — Supabase API 설정의 publishable key (구 anon key, 신규 분류명 publishable). secret key는 사용하지 않는다.
- Workflow permissions (`Settings → Actions → General`)
  - **Read and write permissions** 활성화 — Step 3의 자동 커밋 push에 필요

**주기 산정 근거**

- Supabase 7일 한도 대비 최대 간격 4일(목→월)로 충분한 안전 마진
- 정각 회피(`xx:17`)로 GitHub Actions schedule 정각대 부하·드롭 위험 회피
- GitHub schedule은 정시 실행 비보장이므로 빠듯한 일정 대신 주 2회 고정 요일 채택

**금지 사항**

- `secret key`(service_role 등 관리자 키)를 Secrets에 등록하지 않는다. publishable(anon) key만 사용한다.
- workflow 로그에 `${{ secrets.* }}` 값을 echo·출력하지 않는다.
- `keep_alive()`는 `keep_alive_state` 싱글턴 테이블 외의 실사용 데이터 테이블(`page_views`/`page_likes`/`comments`)에 쓰지 않는다. 활성 신호 목적 외로 재활용하지 않는다.
- 60일 활동 회피용 `last-run.txt` 외에 별도 더미 파일·더미 커밋을 추가하지 않는다.

### 7.9 댓글·좋아요 이메일 알림

새 댓글이나 좋아요가 생기면 5분 간격으로 묶어 글쓴이에게 이메일 한 통을 보낸다. 새 반응이 없으면 보내지 않는다. 선택 이유는 `docs/decisions/site-and-backend.md#adr-013`를 따른다.

**동작 순서**

1. `comments`와 `post_like_actors`의 트리거가 `notification_queue`에 기록한다. 기록에 실패해도 댓글과 좋아요는 저장된다.
2. `pg_cron` 작업 `notify-reactions`가 5분마다 `dispatch_notifications()`를 실행하고, 보낼 것이 있을 때만 `pg_net`으로 Edge Function `notify-reactions`를 부른다.
3. 함수가 묶음을 점유해 Resend로 발송하고 완료를 표시한다. 실패하면 같은 묶음 번호로 다시 시도하고, 기록된 지 23시간이 지나면 포기한다.

**규칙**

- 발송 전에 취소한 좋아요와 삭제한 댓글은 뺀다. 같은 브라우저가 같은 글에 24시간 안에 다시 누른 좋아요는 알리지 않는다.
- 댓글 내용은 HTML 없이 일반 텍스트로만 보낸다.
- 함수는 Vault의 호출 암호가 맞을 때만 발송한다.
- 로그에 댓글 내용, 이메일 주소, 키를 남기지 않는다.

**Edge Function 비밀값** (Supabase 대시보드 `Edge Functions → Secrets`, 저장소에 적지 않는다)

- `RESEND_API_KEY`: Resend 발송 전용 키
- `NOTIFY_EMAIL_TO`: 받을 주소. 도메인을 인증하지 않은 동안은 Resend 가입 주소와 같아야 한다.
- `NOTIFY_EMAIL_FROM`: 선택. 도메인을 인증한 뒤 발신 주소를 바꿀 때만 넣는다.

## 8. 템플릿 규칙 (구현 가드레일)

### 8.1 검색 인덱싱 규칙 (이중 안전장치)

**템플릿 규칙**

- `data-pagefind-body`는 포스트 상세 템플릿에만 사용하며, 제목이 검색되도록 `<article>` 전체에 둔다.
- interactions 영역은 `data-pagefind-ignore`를 적용한다.
- 목록·분류·검색·404·about 템플릿에는 `data-pagefind-body`를 넣지 않는다.

**CLI 규칙**

- `pagefind --glob "posts/**/*.html"` 고정

이 둘을 조합해 템플릿 실수와 목록 전문 렌더링 중복 인덱싱 리스크를 동시에 줄인다.

### 8.2 링크로그(`formats=["link"]`) 규칙

§ 14.3을 따른다.

### 8.3 포맷 배지 규칙

본 절은 템플릿 출력 요약이며, 화면별 노출 위치·메타 조합은 § 14.4를 따른다.

- 홈·카테고리·태그·포맷 목록 카드(또는 메타 영역)에서 `formats` 값을 읽어 조건부로 배지를 출력한다.
- `formats=["link"]` → `LINK` 배지
- 배지는 클릭 가능하며 해당 포맷 term 페이지(`/formats/link/`)로 이동한다.

### 8.4 canonical 우선순위

본 절은 `<head>` 템플릿 구현 요약이며, 적용 맥락은 § 14.3을 따른다.

- 기본: `.Permalink`
- 카테고리·태그 목록의 2쪽부터는 그 쪽의 주소(`/…/page/2/`)를 쓴다. 쪽당 글 수는 `layouts/partials/paginator.html`에서 정한다
- 예외: front matter의 `canonical`이 있으면 우선 사용

### 8.5 크롤러 정책 (`robots.txt` / noindex)

본 절은 구현 가드레일 요약이며, 근거·대안·제약은 `docs/decisions/search-and-discovery.md#adr-005`를 따른다.

- 검색엔진과 AI 검색·인용 봇(OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot)은 허용한다.
- AI 학습용 봇은 상업 모델·공개 데이터셋 구분 없이 전부 `Disallow: /`로 차단한다. 목록은 `layouts/robots.txt`가 진실의 원천이며, 새 학습용 봇이 확인되면 그 목록과 ADR 005를 함께 고친다.
- 봇 이름과 무관한 학습 거부 공통 신호로 `User-agent: __usage_ai-training` + `Disallow: /` 그룹을 별도로 둔다. IETF 초안 단계이며, 봇 목록을 대체하지 않는다.
- `Google-Extended` 차단은 Gemini 인용도 함께 막는다. Google이 공통 신호를 지원하면(2027년 초 예정) 차단 해제를 재검토한다.
- `User-agent: *`에서는 `/pagefind/`만 `Disallow`하고, `Sitemap` 줄은 `absURL`로 생성한다.
- `/search/`는 `robots.txt`로 막지 않고 `<meta name="robots" content="noindex">`(`partials/head.html`)로 색인에서 뺀다. `Disallow`하면 크롤러가 `noindex`를 읽지 못한다. `content/search/_index.md`의 `sitemap.disable: true`로 sitemap에서도 제외한다.
- GitHub Pages는 HTTP 헤더를 바꿀 수 없으므로 `X-Robots-Tag`는 쓰지 않는다. `llms.txt`·`ai.txt`는 도입하지 않는다.
- RSS에 싣는 분량과 전문(`content:encoded`) 금지 규칙은 § 8.7을 따른다.
- `robots.txt`는 자율 준수 규약이다. 사용자 요청형 fetcher(ChatGPT-User, Perplexity-User, Meta-ExternalFetcher 등)는 이를 무시할 수 있다.

### 8.6 아이콘

- 좋아요(하트), 조회수(눈), 댓글(말풍선)은 `assets/icons/`의 선 아이콘을 쓴다. `{{ partial "icon.html" "heart" }}`처럼 이름으로 넣으면 색과 크기가 주변 글자를 따른다.
- 누를 수 있는 아이콘은 평소에 선, 활성 상태(마우스를 올림, 누르는 중, 좋아요를 누른 뒤)에 면으로 보인다. 색은 바꾸지 않는다.
- 면 아이콘은 따로 그리지 않는다. 선 아이콘의 속을 CSS로 채워 만들어 두 모양이 항상 같다. 채웠을 때 비워 둘 안쪽 선에는 `icon__lines` 클래스를 붙인다.
- 아이콘을 더할 때도 같은 규격(24×24, `currentColor`, 선 굵기 1.75)으로 그린다.

### 8.7 RSS

RSS는 `layouts/_default/rss.xml` 하나로 만든다. 사이트 전체(`/index.xml`)와 카테고리·태그·포맷 RSS가 같은 템플릿을 쓴다. 모든 화면 맨 아래의 저작권 표시 밑에 사이트 전체 RSS와 `문의 및 제안`(`mailto:contact@minorupdates.com`) 링크를 둔다(`layouts/_default/baseof.html`).

- 이름: 사이트 전체 RSS는 사이트 이름(`minorupdates`)만 쓰고, 나머지는 페이지 제목과 같은 `단상 | minorupdates` 형식으로 쓴다.
- 저자: `hugo.yaml`의 `params.author.name`(`anotherminor`)을 항목마다 `dc:creator`로 넣는다. RSS의 기본 `author`는 이메일 주소를 적는 자리라 쓰지 않는다.
- 설명: `hugo.yaml`의 `siteDescription`을 쓴다.
- 싣는 분량: 항목의 `description`에 Hugo의 `.Summary`를 싣고, 글자 수로 따로 자르지 않는다. 짧은 글은 본문이 모두 실린다.
- 본문이 다 실리지 않는 경우: `<!--more-->`가 있으면 그 앞까지, 표시 없이 긴 글은 `summaryLength`(160단어)를 넘긴 문단까지, front matter에 `summary`가 있으면 그 문장만 실린다.
- 마저 읽기: 본문이 다 실리지 않는 글은 마지막 문단을 `⋯`로 끝내고, 그 아래 문단에 `마저 읽기` 글 링크를 붙인다. 사진, 임베드, 목록으로 끝나면 `⋯` 없이 링크만 붙인다.
- 서브헤드라인: `subtitle`이 있으면 요약 앞에 한 문단으로 넣는다.
- 외부 링크: `formats`에 `link`가 있고 `external_url`이 있는 글은 `link`에 원문 주소를 넣고, `guid`에는 그대로 글 주소를 넣는다. NetNewsWire는 둘이 다르면 원문 주소를 `Link:`로 따로 보여 주고 제목은 글 주소로 연결한다. `link`만 쓰는 RSS 앱에서는 § 14.3의 목록처럼 제목이 원문으로 연결된다.
- 전문(`content:encoded`)은 넣지 않는다. 근거: `docs/decisions/search-and-discovery.md#adr-005`

## 9. 리다이렉트 정책 (`aliases` 중심)

### 9.1 역할 정의

`/posts/`는 `/archive/`로 넘기기만 하므로 sitemap에서 뺀다(`hugo.yaml`의 `cascade`).

- `aliases`
  - front matter에 기록
  - Hugo가 alias HTML 생성
  - 클라이언트 리다이렉트 보조 용도

**GitHub Pages 제약**

- Cloudflare `_redirects` 같은 서버 측 리다이렉트 규칙 파일을 지원하지 않는다.

**중요**

- `aliases`를 HTTP 301로 간주하지 않는다.
- 서버 측 301/302가 필요하면 별도 호스트/프록시가 필요하다.

### 9.2 slug 변경 운영 절차

변경은 오타처럼 불가피한 경우에만 한다. 조회수·좋아요·댓글은 URL 경로에 묶여 있어 URL이 바뀌면 끊긴다.

1. 포스트 `slug` 변경
2. 기존 경로를 `aliases`에 추가
3. 배포 후 이전/신규 URL 모두 확인 (alias HTML 동작 확인)
4. 서버 측 301이 꼭 필요한 경우, 호스트/프록시 전략을 별도 검토

### 9.3 후속 개선 메모

- Hugo `.Aliases` 기반 alias 자동 점검 (또는 향후 호스트 변경 시 리다이렉트 규칙 생성) 검토

### 9.4 카테고리 슬러그 변경 이력

- `rambling` → `notes` (2026-12-21): 표시명 `단상`은 그대로 두고 슬러그만 바꿨다.
- `notes` → `thoughts` (2026-12-27): 표시명 `단상`은 그대로 두고 슬러그만 바꿨다. 같은 이름의 태그 `thoughts`(소회)는 함께 없앴다.
- 이전 주소 `/categories/rambling/`과 `/categories/notes/`는 새 주소로 잇지 않는다. 글쓴이가 정했고, 404가 된다.
- 같은 날 없애거나 이름을 바꾼 태그의 옛 주소도 새 주소로 잇지 않는다. 글쓴이가 정했고, 404가 된다.
- 이전 `/categories/rambling/index.xml`, `/categories/notes/index.xml`(카테고리별 RSS)은 alias로 옮길 수 없어 더 이상 제공되지 않는다. 사이트 전체 RSS는 영향이 없다.

### 9.5 포스트 → 페이지 전환 이력

- `/posts/2026/03/now-opened-in-beta/` → `/about/` (2026-12-23): 베타 개시 글의 본문을 소개 페이지로 옮기고 포스트는 없앴다. 이전 주소는 `content/about/index.md`의 `aliases`로 이어진다. 전환 시점의 기록은 조회수 60, 좋아요 0, 댓글 0이었고 새 주소로 이어지지 않는다.

### 9.6 포스트 URL 형식 변경 이력

- `/posts/YYYY/MM/slug/` → `/posts/slug/` (2026-12-25): 당시 글 134편 전체에 적용했다. 이전 주소는 연결하지 않아 404가 되고, 조회수는 새 주소로 복사했다. 배경과 절차는 `docs/decisions/publishing-and-urls.md#adr-009`.

## 10. 운영 루틴

### 10.1 새 글 작성

초안 작성은 저장소 밖에서 한다(§ 3.2). 아래 절차는 최종본이 완성된 뒤에 진행한다.

1. Obsidian 등 노트 앱의 저장소 밖 폴더에서 초안을 쓰고 최종본까지 완성
2. `hugo new content posts/YYYY/MM-DD/<slug>.md` (archetype 기본값이 `draft: false`)
3. 완성된 본문을 붙여넣고 파일명에서 자동으로 채운 `slug` 확인 (공개 URL용)
4. 이미지는 동명 폴더 `<slug>/images/`에 저장하고 상대경로로 참조하며, 커밋 전에 메타데이터를 지운다 (§ 11.3)
5. 새 태그가 있으면 `scripts/tag-map.json`에 매핑을 추가하고 글의 `tags`에 슬러그를 적은 뒤 `npm run generate-tags`를 실행해 경고 로그(매핑 누락·slug 충돌)를 확인한다
6. `npm run validate:content`와 `npm run test:content` 실행
7. 로컬 미리보기 확인
8. 승인된 파일만 골라 커밋 → `main`에 반영(push 또는 PR merge) → GitHub Actions 배포 확인

### 10.2 발행

- 커밋 전에 `draft: false`인지 확인하고, 새 태그가 있으면 `npm run generate-tags` 로그에 경고가 없는지 확인한 뒤 `npm run validate:content`와 `npm run test:content`로 점검한다.
- 반영 후 GitHub Actions가 `npm ci`, `npm run validate:content`, `npm run test:content`, `npm run generate-tags`, Hugo 빌드, Pagefind 인덱싱을 자동 재실행한다.

### 10.3 수정/정정

- URL(`slug`) 변경은 예외적으로만 허용한다 (§ 9.2).
- 불가피할 때 `aliases`를 사용하고, 서버 측 리다이렉트가 꼭 필요하면 호스팅 전략을 재검토한다.
- 필요 시 `updated`를 갱신한다.

### 10.4 `<!--more-->` 정책

- 목록에서 보이는 분량이 글마다 비슷하도록 글자 수로 접는다. 본문을 처음부터 세어 700자째가 들어 있는 문단 뒤에 `<!--more-->`를 넣는다.
- 표시 뒤에 남는 분량이 300자가 안 되면 넣지 않는다.
- 세는 법: 공백을 포함해 본문에 보이는 글자를 센다. 링크 주소와 사진 설명(alt)은 세지 않는다. 사진과 임베드(`원본 게시물:` 링크 줄 포함)는 하나를 500자로 친다. `subtitle`은 본문 앞 문단으로 쳐서 함께 센다.
- 문단: 글 문단, 사진, 임베드, 코드 블록, 목록은 각각 한 문단이다. 인용은 안에서 빈 줄(`>`만 있는 줄)로 나뉜 문단마다 한 문단이다. 빈 줄 없이 이어 붙인 사진은 한 문단으로 보아 가르지 않는다. 소제목과 구분선은 문단이 아니라서 바로 뒤에서 자르지 않는다.
- 자를 자리의 앞뒤가 하나는 사진·임베드, 하나는 글이고 그 사이에 소제목이나 구분선이 없으면, 둘을 가르지 않도록 뒤 문단까지 보여 준다.
- 넣을 자리가 인용의 중간이면 인용을 거기서 둘로 나누고 그 사이에 넣는다. 이때는 표시 바로 다음 줄에 뒤쪽 인용을 붙여 쓴다. 상세 페이지는 이 꼴을 보고 둘을 도로 한 인용으로 이어 보여 준다(`layouts/partials/post-detail-body.html`).
- 홈·카테고리 목록은 `<!--more-->`까지만 노출하고 `계속 읽기` 링크를 붙인다. 표시가 없는 글은 목록에서도 전문을 렌더링한다.
- 상세 페이지는 항상 전문 유지.
- 2026-12-25에 문단 수 기준을 이 규칙으로 바꿨다. 그 전에 공개한 글에도 똑같이 적용한다.

### 10.5 archetype / YAML 강제 규칙

- `hugo new content ...`를 기본 루틴으로 사용한다.
- archetype 파일은 YAML 구분자(`---`)를 사용해 YAML front matter를 강제한다.
- archetype의 `draft` 기본값은 `false`다. 파일을 만드는 시점이 곧 최종본을 넣는 시점이기 때문이다(§ 3.2).

### 10.6 이미지 렌더링 및 캡션 규칙

이미지 렌더링은 `hugo.yaml`의 `markup.goldmark.renderHooks.image.useEmbedded: fallback`과 `layouts/_markup/render-image.html`이 담당한다. 단독 이미지 블록은 `<figure class="prose-media">`로 렌더링하고, 이미지 title이 있을 때만 `<figcaption>`을 출력한다.

- 캡션은 마크다운 title 문법 `![alt](url "caption")`으로 작성한다.
- 이미지 바로 다음 줄에 붙여 쓴 텍스트도 빌드할 때 `layouts/partials/prose-content.html`이 캡션(`<figcaption>`)으로 바꾼다.
- 캡션 안의 링크는 캡션과 같은 색으로 두고 밑줄로만 구분한다. 본문 링크의 강조색은 쓰지 않는다(2026-12-29).
- 일반 이미지와 다음 문단은 빈 줄로 분리한다.

**캡션 패턴**

```md
![img](url "캡션")
```

```html
<figure class="prose-media"><img src="..." alt="" title="캡션"><figcaption>캡션</figcaption></figure>
```

**일반 문단 패턴**

```md
![img](url)

이 문장은 일반 문단
```

```html
<figure class="prose-media"><img src="..." alt=""></figure>
<p>이 문장은 일반 문단</p>
```

작성자는 일반 문단을 이어 쓰려면 반드시 빈 줄을 넣는다. 캡션이 필요하면 이미지 title을 사용하고, 별도 클래스는 붙이지 않는다.

문단 안의 이미지는 브라우저 기본 툴팁을 위해 image render hook이 `title` 속성을 `alt` 값으로 채운다. 작성자가 `![설명](경로 "제목")` 문법을 쓰면 `title`은 그 값을 우선 사용한다.

**본문 이미지 표시 규칙**

- 실제 본문 컨테이너 `.prose-body img`를 기준으로 고정한다.
- `width: auto`, `max-width: min(100%, var(--media-max-width))`, `height: auto` — 원본 비율을 유지한 채 본문 폭과 480px 중 작은 쪽을 넘지 않는다.
- 영상과 소셜 임베드의 최대 폭도 `--media-max-width`(480px)를 함께 쓴다. 900px 이하 화면(본문 최대 470px)에서는 본문을 꽉 채우고, 넓은 화면(본문 586px)에서는 약 82%에서 멈춘다. 쇼츠·세로 영상(320px)과 TikTok(360px)은 더 좁은 제 폭을 유지한다.
- 가로로 긴 이미지는 필요할 때만 이 폭 안으로 축소되며, 원본 폭이 더 작으면 억지로 늘리지 않는다.
- 세로로 긴 이미지는 `max-height: 480px` 제한을 적용한다.
- 블록 요소로 가운데 정렬하며, 이미지 자체 여백은 `margin: 0 auto`로 두고 문단 간 세로 여백은 이미지 문단 규칙이 관리한다.
- 본문 맨 앞에 오는 요소는 사진이든 임베드·인용·문단이든 위 여백이 0이다. 제목과의 간격은 `--header-body-space`만으로 정한다.

### 10.7 본문 접힘(`details` / `summary`) 규칙

마크다운에는 접기 전용 문법이 없으므로, 본문에서 해당 UI가 필요하면 HTML `details` / `summary`를 사용한다. 전제 조건은 `hugo.yaml`에서 raw HTML 렌더링이 허용돼 있는 것이며, 현재 설정은 이를 충족한다.

- `details`는 접히고 펼쳐지는 전체 영역.
- `summary`는 사용자가 눌러 여닫는 제목 줄. 반드시 첫 줄에 둔다.
- 실제 숨길 문단은 그 아래에 일반 문단처럼 작성한다.
- 접힘 영역은 긴 부연·보충·스포일러 같은 보조 정보에만 사용하고, 핵심 본문을 통째로 숨기지 않는다.

예시:

```md
<details>
<summary>숨겨둔 문단 열어보기</summary>

이 문단은 처음에는 접혀 있다가 제목 줄을 누르면 펼쳐진다.

</details>
```

렌더링 전제:

```html
<details>
  <summary>숨겨둔 문단 열어보기</summary>
  <p>이 문단은 처음에는 접혀 있다가 제목 줄을 누르면 펼쳐진다.</p>
</details>
```

- `summary` 문구만 보고도 내용을 짐작할 수 있게 짧고 분명하게 쓴다.
- 접힘 영역의 위·아래 여백은 일반 문단 흐름을 크게 해치지 않아야 한다.
- CSS에서 별도 스타일을 추가하더라도 기본 동작은 브라우저 표준을 유지한다.

## 11. 리스크 가드레일

### 11.1 GitHub Pages / Actions 운영 리스크

- GitHub Actions 실행 시간·분량, GitHub Pages 배포 제약을 고려한다.
- 현재 운영 기준은 순수 정적 사이트 + GitHub Pages 표준 배포 유지.
- 파일·미디어 증가 속도를 관리한다.
- 운영 URL은 커스텀 도메인 루트(`https://minorupdates.com/`)이며, 템플릿·자산 경로는 `baseURL` 기준으로 생성한다.
- 정확한 제한·정책은 운영 시점에 GitHub 공식 문서 최신값을 확인한다.

### 11.2 GitHub 저장소 용량 리스크

- 미디어 누적 시 저장소 크기 증가가 운영 이슈가 될 수 있다.
- 대용량 바이너리는 장기적으로 분리 전략이 필요할 수 있다.

### 11.3 이미지 운영 기본 규칙

- 커밋 전 리사이즈 + WebP 변환을 우선한다.
- 모든 이미지는 커밋 전에 메타데이터를 지운다. 명령과 통과 기준은 `CLAUDE.md` 이미지 규칙을 따른다.
- 포스트 번들 + 상대경로 규칙을 유지한다.
- 고해상도 원본·대용량 미디어는 필요 시 분리 검토.
- 직접 찍은 영상과 작성자의 인스타그램 아카이브 폴더(저장소 밖, 읽기 전용)에 남은 원본 스토리 영상은 `scripts/prepare_video.py`로 변환하며, 한 개 10MB, 사이트 전체 300MB까지다 ([ADR 010](decisions/video-and-media.md#adr-010)).

### 11.4 전문 렌더링 성능 관리 기준

- 홈: 최신 `N`개 전문 렌더링 (현재 `N=5`)
- 카테고리: 전문 렌더링 + 페이지네이션
- 검색 인덱싱은 포스트 상세만 대상으로 제한

**첫 화면 속도**

- 외부에서 받는 스타일시트·스크립트가 첫 화면을 막지 않게 한다. 글꼴은 § 7.5.1을 따른다.
- 빌드할 때 끝낼 수 있는 일은 브라우저 스크립트로 하지 않는다. 캡션 변환(§ 10.6)과 외부 링크의 새 탭 처리(`layouts/_markup/render-link.html`)가 그 예다.
- 글을 열 때는 조회수만 요청하고, 좋아요 수와 댓글은 글 끝이 가까워지면 불러온다(`assets/js/interactions.js`).
- 주소가 `minorupdates.com`이 아닌 화면(내 컴퓨터나 같은 와이파이의 기기에서 연 미리보기)에서는 조회수를 올리지 않고 현재 값만 읽어 보여 준다(2026-12-25). 미리보기도 실제 DB에 연결돼 있어, 화면을 확인하려고 연 횟수가 독자의 조회수에 섞였기 때문이다. 좋아요와 댓글은 미리보기에서도 실제로 저장되므로 시험 삼아 누르지 않는다.
- 링크에 마우스를 올리면 다음 페이지의 HTML을 미리 받는다(`partials/head.html`의 `speculationrules`). `prerender`로 바꾸지 않는다. 열지 않은 글의 조회수까지 올라갈 수 있다.

### 11.5 Supabase 무료 플랜 / GitHub Actions 비활성 리스크

- Supabase 무료 플랜은 7일 무활동 시 프로젝트 자동 일시정지된다. § 7.8의 keep-alive 워크플로우로 대응한다.
- GitHub public 저장소는 60일 무활동 시 scheduled workflow가 자동 비활성화된다. keep-alive 워크플로우의 자동 커밋 스텝이 매 실행마다 저장소 활동을 발생시켜 이 카운터를 리셋한다.
- 워크플로우 성공이 곧 Supabase의 활동 인정은 아니다. `keep_alive_state.last_ping` 갱신까지 확인하고(§ 12.10), 경고가 재발하면 `docs/decisions/site-and-backend.md#adr-004`를 갱신한다.
- Pro 플랜 전환 시 Supabase 측 일시정지 정책에서 자유로워지며, 그 시점에 § 7.8의 keep-alive 워크플로우 유지 여부를 재검토한다.
- 워크플로우 실패 알림은 GitHub 계정 기본 메일 수신 설정으로 받는다. 장기 미수신 시 Actions 탭에서 직접 상태 점검.

## 12. 테스트 / 검증 시나리오

### 12.1 태그 번역 검증

- `tag-map.json`에 등록된 slug를 비-draft 포스트에 추가한 뒤 `npm run generate-tags` 실행 시, 해당 slug의 `content/tags/<slug>/_index.md`가 없으면 자동 생성되는지 확인.
- `tag-map.json`에 없는 태그를 넣었을 때 경고를 출력하지만 종료 코드는 0을 유지하는지 확인.
- `draft: true` 포스트의 태그는 수집 대상에서 제외되는지 확인.
- `npm run validate:content`가 `tags` 배열 타입 오류와 `tag-map.json`에 없는 태그를 종료 코드 1로 잡는지 확인.

### 12.2 taxonomy disable + 빌드 로그 안정성

- `disableKinds: [taxonomy]` 적용 후 빌드 성공.
- `ignoreErrors: ["error-disable-taxonomy"]` 상태에서 GitHub Actions 빌드 성공.
- `/categories/`, `/tags/`, `/formats/` 미생성 확인.
- `/categories/<term>/`, `/tags/<term>/`, `/formats/<term>/` 생성 유지 확인.

### 12.3 baseURL / canonical / 절대 URL

- 운영 배포 시 `https://minorupdates.com/` 기준 canonical/절대 URL 생성 확인.
- GitHub Pages 원본 URL(`https://anotherminor.github.io/`)로 전환해도 `SITE_BASE_URL` 기준 canonical 생성값 확인.
- RSS / sitemap 절대 URL 정합성 확인.

### 12.4 Pagefind 검색 인덱싱

- `public/posts/**/*.html`만 인덱싱되는지 확인.
- 로컬 검증 전 `public/` 잔여 산출물 정리(`--cleanDestinationDir` 포함 빌드) 상태 확인.
- 홈·카테고리·태그·아카이브가 검색 결과에 섞이지 않는지 확인.
- 동일 글이 목록/상세로 중복 검색되지 않는지 확인.
- interactions 댓글 내용이 검색 결과에 섞이지 않는지 확인.
- 띄어 쓴 검색어(예: `영화 후기`)에 결과가 나오고, 없는 검색어(예: `없는검색어2024`)는 0건으로 나오는지 확인.
- 별칭(예: `Tim Cook`)으로 `주제가 같은 글`이 나오고, `더 보기`를 끝까지 눌러도 건수가 그대로이며 같은 글이 두 번 나오지 않는지 확인.

### 12.5 이미지 캡션 빈 줄 규칙 검증

- 이미지 다음 줄에 텍스트를 붙여 쓴 경우, 빌드 결과가 `<figure>` 안에 이미지와 `<figcaption>`을 함께 포함하는지 확인.
- 위 패턴이 화면에서 작은 보조 텍스트 크기·낮은 대비·가운데 정렬의 캡션으로 보이는지 확인.
- 이미지 다음에 빈 줄을 넣은 경우, 이미지 문단과 일반 문단으로 분리되는지 확인.
- 빈 줄이 있는 패턴의 두 번째 문단이 본문 기본 크기·정렬을 유지하는지 확인.
- 가로 이미지가 본문 폭이나 480px을 초과할 때만 축소되고, 원본 폭이 더 작은 이미지는 확대되지 않는지 확인.
- 세로 이미지가 비율을 유지한 채 최대 높이 480px 안으로 제한되는지 확인.

### 12.6 본문 접힘(`details` / `summary`) 규칙 검증

- `details`·`summary`를 입력한 본문이 빌드 후에도 태그 형태로 유지되는지 확인.
- 초기 렌더링에서 `summary` 문구만 보이고 접힘 영역 본문은 기본적으로 닫힌 상태인지 확인.
- `summary`를 눌렀을 때 정상적으로 펼쳐지고 다시 접히는지 확인.
- 접힘 블록 전후의 문단 여백·줄간격이 일반 본문 흐름을 과도하게 깨지 않는지 확인.

### 12.7 상호작용(Supabase)

- 상호작용 바 렌더링이 정상 동작하는지 (`params.supabase.enabled`, `url`, `anonKey`, `edgeFunctionUrl` 기준) 확인.
- 조회수 RPC(`increment_views`) 호출 시 count 생성·증가가 화면에 반영되는지 확인.
- 미리보기(`localhost`, 같은 와이파이의 주소)에서 글을 열면 `increment_views`를 부르지 않고 조회수가 그대로인지 확인.
- 좋아요 RPC(`toggle_like`) 호출 시 동일 브라우저 기준 토글·count 반영이 정상 동작하는지, 접속 회선을 바꾼 뒤에도(예: Wi-Fi에서 누르고 셀룰러에서 취소) 취소가 반영되는지 확인.
- 댓글 작성·표시 기본 흐름 정상 동작 확인.
- 댓글에서 `**굵게**`, `_기울임_`, `` `코드` ``, `* 목록`(`-`도 가능), `> 인용`만 모양이 바뀌고, 링크·이미지·제목 문법과 HTML 태그는 글자 그대로 보이는지 확인. 변환은 화면에 보여 줄 때만 하고(`assets/js/interactions.js`의 `renderComment`), DB에는 입력한 글자를 그대로 저장한다.
- 댓글의 이름·비밀번호 칸이 모바일에서도 반씩 나란히 놓이는지, 모든 입력 칸의 글자가 16px 이상인지 확인. 16px보다 작으면 iOS Safari가 칸을 누를 때 화면을 확대한다.
- 댓글 삭제 Edge Function이 비밀번호 검증 성공 시 삭제, 실패 시 403, 5회 실패 시 15분 잠금(429) 메시지를 반환하는지 확인.
- 포스트 permalink 기준으로 조회수·좋아요·댓글이 분리되는지 확인.
- 글을 열면 조회수만 요청하고, 좋아요 수와 댓글은 글 끝이 가까워질 때 요청하는지 확인.
- 개발자 도구에서 Offline으로 바꾸고 좋아요·댓글 등록·댓글 삭제를 누르면 한국어 안내가 뜨는지 확인. 영어로 된 원래 이유는 콘솔에만 남긴다.
- 브라우저가 `localStorage`를 막아도 조회수·좋아요·댓글이 동작하는지 확인. 이때 좋아요 표시는 화면을 닫을 때까지만 남는다.
- 같은 글을 두 탭에서 열고 한쪽에서 좋아요를 누르면 다른 쪽의 하트와 수도 바뀌는지 확인.
- 응답이 10초 안에 오지 않으면 안내가 뜨고 단추가 다시 눌리는지, 댓글을 불러오지 못했을 때 `다시 시도`가 동작하는지 확인.
- 좋아요·등록·삭제 단추를 키보드로 누른 뒤에도 초점이 그 단추에 남는지 확인.

### 12.8 리다이렉트

- `aliases`만 추가 시 alias HTML 기반 이동 동작 확인.
- `slug` 변경 + `aliases` 추가 조합에서 이전 URL 이동 동작 확인.
- (선택) 커스텀 도메인·프록시 도입 시 서버 측 리다이렉트 정책 별도 검증.

### 12.9 빌드 재현성

- `npm ci` 후 빌드 성공.
- lockfile 유지 상태 재빌드 일관성 확인.
- GitHub Actions 배포 결과와 로컬 빌드 결과 핵심 동작 동일성 확인.

### 12.10 Supabase keep-alive 워크플로우

- `Run workflow` 수동 실행 시 모든 스텝이 ✅로 완료되는지 확인.
- Supabase Dashboard → Logs에서 `rpc/keep_alive` 호출이 200으로 기록되는지 확인.
- SQL Editor에서 `select * from public.keep_alive_state;`로 `last_ping`이 방금 실행 시각으로 갱신됐는지 확인 (워크플로우 성공 ≠ Supabase가 활동으로 인정 — 실제 갱신 여부까지 확인해야 § 11.5의 재발을 조기에 잡을 수 있다).
- 저장소 루트에 `last-run.txt`가 생성·갱신되고, 커밋 히스토리에 `chore: keep-alive ping`이 기록되는지 확인.
- Secrets 미설정 또는 오타 시 Step 2가 실패하는지 확인 (정상 가드 동작).
- Workflow permissions가 read-only일 때 Step 3 push가 실패하는지 확인 (운영 시 read/write 유지).
- 정기 실행(`schedule`) 트리거가 월·목 중 1회 이상 실제 실행 로그를 남기는지 주기적으로 확인.

### 12.11 크롤러 정책 (`robots.txt` / noindex)

- 빌드 결과 `robots.txt`에 학습용 봇 목록과 `Disallow: /`, 공통 신호 그룹(`__usage_ai-training` + `Disallow: /`), 기본 블록의 `Disallow: /pagefind/`, 마지막 `Sitemap` 줄(현재 `baseURL` 기준)이 있는지 확인.
- `/search/`에는 `<meta name=robots content="noindex">`가 1개 있고, 홈에는 없는지 확인.
- `sitemap.xml`에 `search/`가 0건인지 확인.
- RSS(`index.xml`)에 `content:encoded`가 0건인지 확인.
- 배포 후 실제 도메인에서 `curl -sL <도메인>/robots.txt`로 같은 내용이 나오는지 확인. (`anotherminor.github.io`는 커스텀 도메인으로 301 리다이렉트되므로 `-L` 필요.)

### 12.12 외부 코드에 기대는 부분

`assets/js/`는 아래의 외부 코드가 지금의 이름과 형식을 유지한다고 보고 짰다. 바뀌어도 빌드는 성공하므로, 버전을 올리거나 해당 부분을 고칠 때 브라우저에서 직접 확인한다.

- **Pagefind UI** (`search-init.js`, `site.js`): 클래스 이름 `.pagefind-ui__search-input`, `__result`, `__result-title`, `__result-link`, `__message`, `__button`, `__loading`과 옵션 `processResult`, `processTerm`, 함수 `triggerSearch`를 쓴다. 남은 결과는 화면이 쓰는 것과 같은 `pagefind.js`의 `search`와 `data`로 읽는다. `__message`는 화면에서 숨기고 건수로 읽으며, 찾는 중에는 비어 있어야 한다. 버전을 올리면 검색하는 동안 제목이 `'검색어' 검색 중`이었다가 건수로 바뀌는지, `더 보기`가 동작하는지 확인.
- **Threads** (`site.js`, `site.css`): `embed.js`는 iframe에도 `text-post-media` 클래스를 붙이고 숫자 메시지로 높이를 알린다. 임베드 맨 아래의 좋아요·답글 수가 잘리지 않는지 확인.
- **Twitter(현 X)** (`site.js`): `twttr.private.resize`로 크기를, `twttr.private.no_results`로 트윗이 없음을 알린다. 없는 트윗은 상자가 사라지고 원본 링크만 남는지 확인.
- **Instagram** (`site.js`): `MEASURE` 메시지로 높이를 알린다. 아래가 잘리거나 비지 않는지 확인.
- **댓글 비밀번호**: `PBKDF2-HMAC-SHA256`(210,000회 반복, `pbkdf2_sha256$210000$<hex>`) 계산이 `interactions.js`의 `hashPassword`와 `supabase/functions/delete-comment/handler.ts`에 맞춰져 있으며 `schema.sql`의 `comments_password_hash_chk` 제약과도 연결된다. 한쪽만 바꾸면 댓글 등록 또는 삭제가 실패한다.

## 13. 후속 작업

- Hugo `.Aliases` 기반 alias 점검 자동화 (또는 향후 호스트 전환 대비 리다이렉트 규칙 생성)
- 이미지 처리 자동화(Hugo image processing / render hook)
- 태그 slug 충돌을 CI 실패로 승격하는 검증 추가
- 검색 UI 커스터마이징 (필요 시)
- Pro 플랜 전환 시 § 7.8 keep-alive 워크플로우 유지 여부 재검토
- 댓글 수 집계와 나눠 받기: Supabase가 한 번에 주는 행은 최대 1,000개(`supabase/config.toml`의 `max_rows` 기준)다. 홈·카테고리에 함께 보이는 글들의 댓글 합계가 1,000개를 넘으면 댓글 수가 실제보다 적게 나오고(`reaction-counts.js`), 한 글의 댓글이 1,000개를 넘으면 최신 댓글이 보이지 않는다(`interactions.js`). 목록은 글마다 개수만 받고 글은 나눠 받도록 백엔드와 함께 고친다

**알고 두는 한계**

- 같은 브라우저의 두 탭에서 같은 글의 첫 좋아요를 거의 동시에 누르면 브라우저 번호가 따로 만들어져 2로 셀 수 있다. 0.1초 간격이면 1로 맞는다.
- 브라우저 번호를 쓰기 전에 누른 좋아요는 취소되지 않는다. `supabase/CLAUDE.md`의 「요청자 구분과 한계」에 적었다.

## 14. 렌더링·검색·링크로그·페이지 설계 가이드

### 14.1 홈/카테고리 '전문' 렌더링과 성능 제어

**정책**

- 홈과 카테고리 페이지는 § 10.4의 접기 기준에 들지 않는 글의 전문(잘림 없이)을 렌더링한다.
- `subtitle`이 있는 글은 홈·카테고리 목록에서도 제목 바로 아래에 `subtitle`을 보여 준다.

**긴 글 접기**

- 접기 기준에 드는 글은 `<!--more-->`로 목록 출력 길이를 제한한다. 기준과 넣는 자리, 세는 법은 § 10.4를 따른다. 홈·카테고리 목록은 해당 지점까지만 렌더링하고 `계속 읽기` 링크를 노출한다.
- 접은 글도 개별 포스트 상세 페이지에는 전문이 유지된다.
- 목록에 노출할 텍스트를 명확히 통제하려면 `summary` 필드를 함께 사용한다.

### 14.2 검색 페이지 (정적 환경)

정적 사이트에서 검색은 빌드 시점에 만든 인덱스를 브라우저에서 탐색하는 방식으로 구현한다. 서버는 필요하지 않다.

**기본 구현: Pagefind**

- Hugo 빌드 후 `public/` 디렉터리를 Pagefind가 인덱싱한다.
- 버전 고정과 실행 방식은 § 7.4, 인덱싱 범위는 § 8.1을 따른다.
- Pagefind는 한국어를 느슨하게 찾으므로, 검색어의 어느 낱말과도 4글자(짧으면 낱말 전체) 이상 겹치지 않는 결과는 `assets/js/search-init.js`가 숨긴다. 띄어 쓴 검색어는 낱말마다, 문장 부호를 빼고 견준다.
- 제목 자리에는 결과가 다 그려질 때까지 `검색 중`을, 그 뒤에는 건수를 보여 준다. 건수는 숨긴 결과를 뺀 직접 일치와 아래의 관련 글을 더한 값이다. 확정한 건수는 `131건`, 어림한 건수는 `약 119건`처럼 구별해 적는다. 검색어가 태그 이름이나 별칭과 같으면 첫 5건을 보여 준 뒤 남은 결과까지 읽어 겹치는 글을 빼고 건수를 확정한다. 같은 이름이 없으면 남은 결과를 미리 읽지 않고, `더 보기`로 끝까지 불러왔을 때 확정한다. 결과가 5건 이하이면 바로 확정된다. 10초가 지나도 결과가 오지 않으면 새로고침 안내로 바꾼다.
- 직접 일치한 결과 아래에 `주제가 같은 글`을 둔다. 태그 이름이나 별칭이 검색어와 같은 글 가운데 위에 나오지 않은 것을 최신순으로 5편씩 보여 준다. 대소문자, 공백, 문장 부호는 가리지 않되 `+`는 구별한다(`디즈니`와 `디즈니+`).
- 이 표는 `layouts/partials/search-names.html`이 빌드할 때 글의 태그와 `data/search_names.json`으로 만든다. 글의 태그·제목·주소를 고치거나 글을 내리면 다음 빌드에 저절로 반영된다. 표에는 태그 이름, 별칭, 글의 주소·제목·카테고리·날짜만 넣는다. Pagefind 색인은 건드리지 않는다.
- `data/search_names.json`의 `aliases`는 태그마다 승인한 다른 이름이고, `exclude`는 검색에서 빼는 성격 태그(§ 5.5)다. 누구나 볼 수 있는 파일이므로 태그 주소와 이름 말고는 넣지 않는다. 형식과 중복은 `npm run validate:content`가 검사한다.
- 검색 확장에 공개 태그와 승인된 별칭만 쓰는 이유는 [ADR 014](decisions/search-and-discovery.md#adr-014)를 따른다.
- 검색어는 주소의 `?q=`에 둔다. 글을 보고 돌아오거나 새로고침해도 결과가 남고, `/search/?q=검색어`로 바로 열 수도 있다.

**대체 구현 (필요 시): JSON 인덱스 + 클라이언트 검색 (Fuse.js 등)**

- 빌드 시 `index.json` 같은 검색 인덱스를 생성하고 브라우저에서 읽어 검색한다.
- 요구사항: 홈 출력에 JSON 포함(HTML/RSS/JSON), JSON 템플릿 추가(필드 명시).
- 주의: 글이 늘면 `index.json`이 커져 초기 로딩 부담이 증가한다.

### 14.3 링크로그(link 포맷) 렌더링과 SEO

**목표**

- 목록에서 제목 클릭은 외부 원문으로 즉시 이동.
- 동시에 내부 상세 페이지(아카이빙·댓글·내 메모)는 별도 경로로 항상 접근 가능.

`external_url` 기록은 선택이며, 아래 규칙은 값이 있는 글에 적용한다.

**목록 템플릿 정책**

적용 범위: 홈·카테고리·태그·포맷·아카이브 목록 템플릿 (카드·요약 리스트·메타 영역 공통).

`formats`에 `link`가 있고 `external_url`이 있으면:

- 제목 링크 → `external_url`
- 외부 링크에 `target="_blank" rel="noopener noreferrer"` 적용 (본문 링크는 `render-link.html`이 자동으로 붙인다)
- 보조 링크(예: `¶`, "내 글", ∞ 등) → 내부 상세 `.Permalink`
- 보조 링크에 기호만 쓰지 말고 접근성용 텍스트 라벨(예: "내 글")을 함께 제공

**상세 페이지 정책**

- 상세 제목을 원문(`external_url`)으로 연결한다.

**canonical 정책**

- 기본: 내부 상세 페이지의 `.Permalink`를 정규 URL로 사용한다.
- 예외: front matter에 `canonical`이 지정된 경우 그 값을 우선한다.
- 구현: `<link rel="canonical" href="{{ .Params.canonical | default .Permalink }}">`

### 14.4 페이지 설계 (사용자 화면 9종)

**공통 UI 규칙**

모든 화면은 차분한 읽기 경험을 기본값으로 유지한다. 제목·메타·본문·배지·버튼 사이의 위계는 먼저 크기·면적·여백·명도로 해결하고, 강조색은 시선 이동이나 다음 행동을 명확히 도와야 할 순간에만 개입한다. 특히 검색·포맷·링크로그·404처럼 다음 행동을 제안해야 하는 화면에서는 형광 포인트의 의미가 더 직접적으로 드러나야 한다.

- 내비게이션 메뉴는 `thoughts / entertainment / tech / about` 4개만 고정 노출한다.
  - 데스크톱: 사이드바. 창 높이가 낮아도 따로 스크롤되지 않고, 다 들어가지 않으면 여백을 줄인다
  - 모바일: 상단(탑)
- 본문 폭 (2026-12-25)
  - 화면 폭 900px 이하: 메뉴가 위로 올라가고, 메뉴·본문·푸터를 470px 폭으로 화면 가운데에 둔다. 510px보다 좁은 화면은 좌우 여백 20px만 두고 꽉 채운다.
  - 화면 폭 900px 초과: 왼쪽 사이드바 220px, 본문 586px.
  - 펼친 아이폰 듀오의 세로 화면(669px)에서 한 줄이 평균 47자로 데스크톱(43자)보다 길어, 34자 안팎이 되도록 줄였다. 시선의 좌우 이동을 줄이려는 것이다.
- 포맷 배지는 `formats`가 있는 글에만 표시한다 (`LINK`).
  - 배지는 클릭 가능하며 해당 포맷 아카이브(`/formats/link/`)로 이동한다.
  - 홈·카테고리·태그·포맷 목록 카드 또는 메타 영역에서 조건부 렌더링한다.
- 메타 정보 표기 순서: 날짜 → 카테고리 → 포맷 배지(있을 때만).
  - 태그는 상세에서만 노출하고 목록에서는 생략한다.
  - 날짜 라벨은 기본적으로 절대 날짜를 표시하되, 작성 시각이 24시간 미만이면 `nn시간 nn분 전` 형식의 상대시간으로 치환한다. 상세 메타와 홈·카테고리·태그·포맷 목록 전체에 적용하며, 24시간이 지나면 절대 날짜로 돌아간다.
- 목록에서 글로 들어가는 길 (2026-12-25)
  - 홈·카테고리는 글 끝에 좋아요 수와 댓글 수(`[하트] 0 • [말풍선] 0`) 링크를 연한 회색으로 둔다. 누르면 상세의 `#reactions`로 간다. 목록에서 전문을 다 읽은 방문자도 상호작용이 있다는 것을 알게 하려는 것이다. 숫자는 `assets/js/reaction-counts.js`가 화면의 글을 한꺼번에 물어 채우고, 못 불러오면 `-`로 둔다.
  - 홈·카테고리의 본문은 눌러도 이동하지 않는다. 읽다가 잘못 누르기 쉽기 때문이다.
  - 태그·검색 목록은 요약을 눌러도 상세로 들어간다. 링크 글도 원문이 아니라 상세로 간다. 올리거나 눌러도 색은 바꾸지 않고, 글자를 선택한 것이면 이동하지 않는다(`assets/js/site.js`).
- 스니펫 규칙
  - `subtitle`이 있으면 우선 사용, 없으면 `summary` 사용
  - 없으면 본문 첫 문단을 일정 길이로 잘라 사용
  - 사진·임베드만 있어 보여 줄 글이 없으면 요약 칸을 두지 않는다. 사진 설명을 요약으로 쓰지 않는다
  - 임베드 자리의 로딩 안내와 열기 링크 문구는 요약에 넣지 않는다

**1. 홈 (최초 랜딩)**

- 최신 글 N개를 전문 리스트로 렌더링한다.
- N을 넘는 글은 하단 `글 모아보기` 링크로 아카이브(2)로 이동한다.
- 홈은 숫자 페이지네이션을 쓰지 않는다.

**2. 아카이브 (모아보기)**

- 모든 글을 연·월 기준으로 그룹핑하고 한 줄씩 나열한다.
- 각 항목은 제목 + 날짜 + 카테고리 + (있을 때) 포맷 배지로 표기한다.
- 링크 글은 제목 옆에 `¶`(내부 상세)를 두고, 넓은 화면에서는 외부 도메인도 표시한다.

**3. 카테고리 페이지 (3개: thoughts / entertainment / tech)**

- 전문 리스트 + 실제 페이지네이션을 적용한다.
- 홈의 `글 모아보기` 방식과 구분된다.

**4. 태그 페이지**

- 스니펫 리스트 + 실제 페이지네이션을 적용한다.
- 제목은 `태그 이름 • n개`로 쓴다. 상세의 댓글 제목도 `댓글 • n개`다. 두 곳 모두 개수를 이름과 같은 색, 같은 크기로 쓴다.
- 제목 / 날짜 / 카테고리 / 포맷 배지 + 요약을 함께 노출한다.

**5. 포맷 페이지 (숨김 아카이브: link)**

- 내비게이션 메뉴에는 노출하지 않는다.
- 진입은 (a) 포맷 배지 클릭 또는 (b) 직접 URL.
- 목록은 가볍게 구성한다.
  - `link`: 제목 + 날짜 + 카테고리 + (가능하면) 외부 도메인·원문 표시
- 링크 동작은 § 14.3을 따른다.

**6. 개별 포스트 (상세)**

- 제목 / 부제(있을 때) / 메타(날짜·포맷 배지) → 본문(임베드 포함) → 태그 → 상호작용(Supabase 조회수·좋아요·댓글) 순서로 구성한다.
- 상세 메타에는 카테고리를 표시하지 않는다.
- `link` 포맷의 원문 연결은 § 14.3을 따른다.

**7. About (단일 페이지)**

- 소개·연락·원하는 정보만 포함하는 단일 페이지.
- 댓글은 기본적으로 넣지 않는다.

**8. 검색 페이지**

- 검색 입력창 + 결과 리스트로 구성한다.
- 결과는 제목 + 스니펫 + 카테고리 · 날짜를 노출한다.
- 정렬은 Pagefind의 관련도순을 따른다. 그 아래에 `주제가 같은 글`을 따로 두고, 두 목록에 같은 글을 싣지 않는다(§ 14.2).

**9. 404 페이지**

- "페이지를 찾을 수 없음"을 안내한다. 이동 링크는 따로 두지 않는다. 홈·카테고리·검색은 주 메뉴에 있다.

## 부록 A. 현재 repo와의 정합성 체크 포인트

- `README.md`: 요약·진입 문서 역할 유지, 본 문서 링크 제공
- `hugo.yaml`: v4.x 핵심 설정 반영 상태 유지
- `package.json`: `pagefind` 버전 핀 + `build:pages` 스크립트 일치 유지
- `.github/workflows/deploy-github-pages.yml`: 배포 워크플로우와 문서 설명 일치 유지
- 템플릿 링크 생성: 배포 `baseURL`(프로젝트 사이트 서브경로·루트·커스텀 도메인)을 보존하도록 `absURL` / `.Permalink` 사용
- `.github/workflows/keep-alive.yml`: § 7.8 명세와 일치 유지 (cron, RPC 엔드포인트, env 설정, Secrets 이름)

## 부록 B. 참고 문서 (운영 시 확인)

- GitHub Pages + GitHub Actions (Hugo) 배포 문서
- GitHub Pages 커스텀 도메인 설정 문서
- Hugo taxonomies / URLs / aliases / archetypes / front matter / summaries 문서
- Pagefind CLI / indexing options 문서

**정책 우선순위**

이 문서와 외부 문서가 충돌하면, 먼저 외부 문서 최신 변경 여부를 확인하고 이 문서를 갱신한다.

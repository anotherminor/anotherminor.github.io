# 검색·외부 탐색 정책

기존 ADR 번호, 날짜, 상태와 결정문을 유지한다. 아래 목차에서 결정별 항목을 열 수 있다.

- [ADR 005: 크롤러 접근 정책](#adr-005)
- [ADR 014: 공개 태그와 승인된 별칭으로 검색을 보완한다](#adr-014)

---

<a name="adr-005"></a>

## ADR 005: 크롤러 접근 정책

**상태:** 채택됨  
**날짜:** 2026-12-11

### 맥락

개인 블로그의 글이 검색엔진에 노출되는 것은 바람직하지만, 모델 학습 데이터로 수집되는 것은 원하지 않는다.  
`hugo.yaml`의 `enableRobotsTXT: true`만 켜져 있어서 Hugo 기본 `robots.txt`가 나갔고, 크롤러별 정책은 없었다.

### 결정

| 성격 | 대상 | 정책 |
|---|---|---|
| 검색엔진 | Googlebot, Bingbot, Yeti, Daum, Applebot 등 | 허용 |
| AI 검색·인용 크롤러 | OAI-SearchBot, Claude-SearchBot, PerplexityBot, Amzn-SearchBot | 허용 |
| 사용자 요청형 fetcher | ChatGPT-User, Claude-User, Perplexity-User, Meta-ExternalFetcher, Amzn-User, Diffbot-User | 허용 (일부는 막아도 `robots.txt`를 무시할 수 있다) |
| 학습용 크롤러 | GPTBot, ClaudeBot, anthropic-ai, Claude-Web, Meta-ExternalAgent, Bytespider, CCBot, Amazonbot, Coherebot, Diffbot | 전면 차단 |
| 학습 제어 토큰 | Google-Extended, Applebot-Extended | 전면 차단 (크롤러가 아니라 학습 사용을 거부하는 신호이며, 검색 노출에는 영향이 없다. 단 Google-Extended는 Gemini 인용도 함께 막는다) |
| 학습 거부 공통 신호 | `__usage_ai-training` | 전면 거부 (봇 이름과 무관하게 학습 사용을 거부한다) |

- "허용"은 허용 규칙을 따로 적었다는 뜻이 아니라 차단 목록에 없다는 뜻이다. 이 봇들에는 `User-agent: *` 규칙이 적용되어 `/pagefind/`만 막힌다. 목록에 없는 새 봇도 기본적으로 접근이 허용되며, 이때 학습 거부 의사는 공통 신호로만 전달된다.
- 학습용 수집은 상업 모델과 공개 데이터셋(CCBot)을 구분하지 않고 모두 차단한다.
- 새 학습용 봇이 확인되면 `layouts/robots.txt`의 목록에 추가한다.

### 구현

- `layouts/robots.txt`: Hugo 템플릿. 학습용 봇 목록, 학습 거부 공통 신호, `Sitemap` 줄을 생성한다.
- `/pagefind/`는 블로그 내 검색 도구 Pagefind가 빌드 때 만드는 프로그램과 색인 조각이 담기는 폴더다. 검색 결과에 노출될 이유가 없고 색인 조각의 글 내용은 원래 글과 중복되므로 `Disallow`한다. `robots.txt`는 방문자의 브라우저에는 적용되지 않아 블로그 내 검색에는 영향이 없다.
- `/search/`는 `robots.txt`로 막지 않고 `<meta name="robots" content="noindex">`로 색인에서 뺀다 (`layouts/partials/head.html`).

### 근거와 제약

- `Disallow`한 경로에서는 크롤러가 `noindex`를 읽을 수 없다. 그래서 `/search/`는 `robots.txt`가 아닌 meta로 처리한다.
- GitHub Pages는 HTTP 헤더를 바꿀 수 없어서 `X-Robots-Tag`를 쓰지 못한다.
- `robots.txt`는 자율 준수 규약이다. User-Agent를 속이거나 규약을 무시하는 수집은 막을 수 없다.
- `llms.txt`와 `ai.txt`는 도입하지 않는다. 2026년 12월 기준 Google, OpenAI, Anthropic 모두 크롤러가 읽는다고 공식 확인하지 않았고, 정책을 강제하는 효과도 없다.

### 토큰 검증 (2026-12-22)

사업자 공식 문서와 대조한 결과다.

| 토큰 | 결과 |
|---|---|
| GPTBot, OAI-SearchBot, ChatGPT-User | OpenAI 크롤러 문서와 일치. ChatGPT-User는 사용자 요청 시 가져오는 용도라 robots.txt가 적용되지 않을 수 있다 |
| ClaudeBot, Claude-SearchBot, Claude-User | Anthropic 지원 문서와 일치 |
| anthropic-ai, Claude-Web | 현재 Anthropic 문서에는 없다(구 토큰으로 추정). 해가 없으므로 유지 |
| Google-Extended | Google 문서와 일치. 별도 크롤러가 아니라 robots.txt 제어 토큰이며 Search 색인에는 영향이 없다. 학습뿐 아니라 Search 밖 Google AI 제품의 그라운딩(답변할 때 글을 참고하는 것)도 막는다 |
| Applebot-Extended | Apple 문서와 일치. 크롤링은 하지 않고 학습 사용 여부만 제어한다 |
| Meta-ExternalAgent | Meta 문서와 일치. Meta-ExternalFetcher는 사용자 요청 시 가져오며 robots.txt를 무시할 수 있다 |
| CCBot | Common Crawl 문서와 일치 |
| Amazonbot | Amazon 문서와 일치. Amzn-SearchBot(검색)과 Amzn-User(사용자 요청)는 별도 토큰이라 건드리지 않는다 |
| Coherebot | `cohere-ai`는 공식 문서에 없어 교체했다. Cohere는 현재 학습용 크롤러를 쓰지 않는다고 밝혔고, 문서에 적힌 토큰이 `Coherebot`이다 |
| Diffbot | 토큰은 일치하나 Diffbot은 AI 학습용이 아니라 지식 그래프 구축용이라고 밝힌다. 학습 차단 취지에서는 경계선이며, 데이터 수집 자체를 원치 않아 유지 |
| Bytespider | 공식 문서를 찾지 못했다. 토큰은 2차 자료 기준이며 robots.txt를 무시한다는 보고도 있다 |
| PerplexityBot | Perplexity 문서와 일치. Perplexity-User는 사용자 요청 시 가져오며 robots.txt를 무시할 수 있다 |

- 사용자 요청형 fetcher(ChatGPT-User, Perplexity-User, Meta-ExternalFetcher 등)는 robots.txt를 따르지 않을 수 있다. 이 정책은 그 점을 전제로 한다.

### 학습 거부 공통 신호 (2026-12-25 추가)

`robots.txt`에 `User-agent: __usage_ai-training` 그룹을 두어 사이트 전체의 AI 학습 사용을 거부한다. 문법은 IETF 개인 초안 `draft-kelley-aipref-training-preference-signal-01`(2026-11-16)을 따른다.

- 접근을 막는 규칙이 아니라 "학습에 쓰지 말라"는 의사 표시다. 접근 차단은 기존 봇 목록이 맡으므로 목록은 그대로 유지한다.
- 초안은 `User-agent: *`를 이 신호로 해석하지 말라고 정하므로 별도 그룹으로 적는다. 신호를 모르는 봇은 이 그룹을 무시한다.
- Anthropic은 2026-10-30부터 이런 신호를 적용하기 시작했고 단계적으로 확대 중이다. `ClaudeBot`을 직접 적은 규칙이 있으면 그 규칙이 우선한다. Google은 2027년 초에 지원할 예정이다.
- 아직 표준이 아니다. 초안의 토큰 이름이나 문법이 바뀌면 `layouts/robots.txt`를 함께 고친다.

#### Google-Extended를 계속 막는 이유와 재검토 조건

`Google-Extended`는 학습과 Gemini 앱 등의 그라운딩을 한꺼번에 끄므로, 차단하면 "AI 검색·인용은 허용"이라는 원칙과 일부 어긋난다. 지금은 둘을 나눌 방법이 없어 학습 차단을 우선한다.

Google이 공통 신호를 실제로 지원하기 시작하면(2027년 초 예정) 공식 문서에서 두 토큰의 처리 방식을 확인한 뒤, `Google-Extended` 차단을 풀어 학습만 거부하고 인용은 허용할지 다시 정한다. 그 전에는 풀지 않는다.

Google 검색의 AI 요약(AI Overviews, AI Mode)은 `Google-Extended`의 영향을 받지 않으며 Google Search Console에서 따로 설정한다. 현재는 제한하지 않는다.

### 후속 점검

- RSS 피드는 `robots.txt` 정책과 무관하게 수집될 수 있다. `content:encoded`는 없지만, 요약(`description`)에는 짧은 글의 본문이 모두 실린다(2026-12-27 빌드 기준 135편 중 115편). 피드 템플릿을 커스텀할 때는 전문을 넣지 않는다.

---

<a name="adr-014"></a>

## ADR 014: 공개 태그와 승인된 별칭으로 검색을 보완한다

**상태:** 채택됨
**날짜:** 2027-01-01

### 맥락

Pagefind는 공개 글의 텍스트를 검색한다. 글의 핵심 주제가 첨부 이미지나 영상에만 나타나거나, 독자가 같은 대상을 다른 이름으로 검색하면 관련 글을 찾지 못할 수 있다. 예를 들어 MKBHD 태그를 붙인 글을 'Marques Brownlee'로도 찾을 수 있어야 한다.

### 결정

- 기존 Pagefind 검색 결과와 그 순서는 유지한다. 공개 태그의 표시명 또는 승인된 별칭과 검색어가 일치하면, 직접 일치한 결과와 중복되지 않는 글을 '주제가 같은 글'에 최신순으로 보여 준다.
- 별칭은 기존 태그와 같은 대상을 가리키는 이름이어야 한다. 표기 변형, 다른 언어의 이름, 명확한 약칭은 승인할 수 있다. 의미 범위가 다르거나 다른 대상을 가리키는 이름은 승인하지 않는다.
- 공개 파일 `data/search_names.json`에는 태그 슬러그와 승인된 별칭, 검색 확장에서 제외할 성격 태그만 둔다. 빌드 시 이미 공개된 글의 태그와 메타데이터를 결합한다. 별도 작업 저장소의 조사 자료나 글별 분석은 내보내지 않는다.
- 일치하는 태그나 별칭이 없으면 일반 검색 결과를 미리 전부 읽지 않는다. 중복 제거를 위해 추가로 읽어야 하는 경우에는 확정 전까지 건수에 '약'을 표시한다.

### 대안

- Pagefind의 대상 텍스트에 별칭을 직접 삽입: 검색 순서가 달라지며 본문에 없는 단어가 직접 일치한 것처럼 보일 수 있다.
- 글별 엔티티 색인 전체를 공개: 태그로 공개하기로 결정하지 않은 주제나 관계까지 검색에 드러날 수 있다. 조사 자료의 공개·동기화 범위도 크게 늘어난다.
- 별도의 검색 서버 운영: 현재 정적 사이트 검색에 필요한 범위를 넘어 운영 부담을 늘린다.

### 결과

새로운 태그를 만들지 않고도 같은 이름의 다른 표기로 글을 찾을 수 있다. 태그가 없는 주제를 검색 확장에 넣으려면 먼저 일반 태그 검토를 거친다. 공개 글이나 태그가 바뀌면 다음 Hugo 빌드에 검색 표가 갱신된다.

별칭 검토·이름 변경 절차는 [태그 관리](../runbooks/tag-management.md), 검색 동작과 검증 기준은 [명세 § 14.2](../spec.md#142-검색-페이지-정적-환경)를 따른다.

# ADR 005: 크롤러 접근 정책

**상태:** 채택됨  
**날짜:** 2026-12-11

## 맥락

개인 블로그의 글이 검색엔진에 노출되는 것은 바람직하지만, 모델 학습 데이터로 수집되는 것은 원하지 않는다.  
`hugo.yaml`의 `enableRobotsTXT: true`만 켜져 있어서 Hugo 기본 `robots.txt`가 나갔고, 크롤러별 정책은 없었다.

## 결정

| 성격 | 대상 | 정책 |
|---|---|---|
| 검색엔진 | Googlebot, Bingbot, Yeti, Daum, Applebot 등 | 허용 |
| AI 검색·인용 크롤러 | OAI-SearchBot, Claude-SearchBot, PerplexityBot, Amzn-SearchBot | 허용 |
| 사용자 요청형 fetcher | ChatGPT-User, Claude-User, Perplexity-User, Meta-ExternalFetcher, Amzn-User, Diffbot-User | 허용 (일부는 막아도 `robots.txt`를 무시할 수 있다) |
| 학습용 크롤러 | GPTBot, ClaudeBot, anthropic-ai, Claude-Web, Meta-ExternalAgent, Bytespider, CCBot, Amazonbot, Coherebot, Diffbot | 전면 차단 |
| 학습 제어 토큰 | Google-Extended, Applebot-Extended | 전면 차단 (크롤러가 아니라 학습 사용을 거부하는 신호이며, 검색 노출에는 영향이 없다) |

- "허용"은 허용 규칙을 따로 적었다는 뜻이 아니라 차단 목록에 없다는 뜻이다. 이 봇들에는 `User-agent: *` 규칙이 적용되어 `/pagefind/`만 막힌다. 목록에 없는 새 봇도 기본적으로 허용된다.
- 학습용 수집은 상업 모델과 공개 데이터셋(CCBot)을 구분하지 않고 모두 차단한다.
- 새 학습용 봇이 확인되면 `layouts/robots.txt`의 목록에 추가한다.

## 구현

- `layouts/robots.txt`: Hugo 템플릿. 학습용 봇 목록과 `Sitemap` 줄을 생성한다.
- `/pagefind/`는 블로그 내 검색 도구 Pagefind가 빌드 때 만드는 프로그램과 색인 조각이 담기는 폴더다. 검색 결과에 노출될 이유가 없고 색인 조각의 글 내용은 원래 글과 중복되므로 `Disallow`한다. `robots.txt`는 방문자의 브라우저에는 적용되지 않아 블로그 내 검색에는 영향이 없다.
- `/search/`는 `robots.txt`로 막지 않고 `<meta name="robots" content="noindex">`로 색인에서 뺀다 (`layouts/partials/head.html`).

## 근거와 제약

- `Disallow`한 경로에서는 크롤러가 `noindex`를 읽을 수 없다. 그래서 `/search/`는 `robots.txt`가 아닌 meta로 처리한다.
- GitHub Pages는 HTTP 헤더를 바꿀 수 없어서 `X-Robots-Tag`를 쓰지 못한다.
- `robots.txt`는 자율 준수 규약이다. User-Agent를 속이거나 규약을 무시하는 수집은 막을 수 없다.
- `llms.txt`와 `ai.txt`는 도입하지 않는다. 2026년 12월 기준 Google, OpenAI, Anthropic 모두 크롤러가 읽는다고 공식 확인하지 않았고, 정책을 강제하는 효과도 없다.

## 토큰 검증 (2026-12-22)

사업자 공식 문서와 대조한 결과다.

| 토큰 | 결과 |
|---|---|
| GPTBot, OAI-SearchBot, ChatGPT-User | OpenAI 크롤러 문서와 일치. ChatGPT-User는 사용자 요청 시 가져오는 용도라 robots.txt가 적용되지 않을 수 있다 |
| ClaudeBot, Claude-SearchBot, Claude-User | Anthropic 지원 문서와 일치 |
| anthropic-ai, Claude-Web | 현재 Anthropic 문서에는 없다(구 토큰으로 추정). 해가 없으므로 유지 |
| Google-Extended | Google 문서와 일치. 별도 크롤러가 아니라 robots.txt 제어 토큰이며 Search 색인에는 영향이 없다 |
| Applebot-Extended | Apple 문서와 일치. 크롤링은 하지 않고 학습 사용 여부만 제어한다 |
| Meta-ExternalAgent | Meta 문서와 일치. Meta-ExternalFetcher는 사용자 요청 시 가져오며 robots.txt를 무시할 수 있다 |
| CCBot | Common Crawl 문서와 일치 |
| Amazonbot | Amazon 문서와 일치. Amzn-SearchBot(검색)과 Amzn-User(사용자 요청)는 별도 토큰이라 건드리지 않는다 |
| Coherebot | `cohere-ai`는 공식 문서에 없어 교체했다. Cohere는 현재 학습용 크롤러를 쓰지 않는다고 밝혔고, 문서에 적힌 토큰이 `Coherebot`이다 |
| Diffbot | 토큰은 일치하나 Diffbot은 AI 학습용이 아니라 지식 그래프 구축용이라고 밝힌다. 학습 차단 취지에서는 경계선이며, 데이터 수집 자체를 원치 않아 유지 |
| Bytespider | 공식 문서를 찾지 못했다. 토큰은 2차 자료 기준이며 robots.txt를 무시한다는 보고도 있다 |
| PerplexityBot | Perplexity 문서와 일치. Perplexity-User는 사용자 요청 시 가져오며 robots.txt를 무시할 수 있다 |

- 사용자 요청형 fetcher(ChatGPT-User, Perplexity-User, Meta-ExternalFetcher 등)는 robots.txt를 따르지 않을 수 있다. 이 정책은 그 점을 전제로 한다.

## 후속 점검

- RSS 피드는 `robots.txt` 정책과 무관하게 수집될 수 있다. 2026-12-11 빌드 결과로는 Hugo 기본 템플릿이 요약(`description`)만 내보내고 `content:encoded`는 없다. 피드 템플릿을 커스텀할 때는 전문을 넣지 않는다.

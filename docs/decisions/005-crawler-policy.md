# ADR 005: 크롤러 접근 정책

**상태:** 채택됨  
**날짜:** 2026-12-11

## 맥락

개인 블로그의 글이 검색엔진에 노출되는 것은 바람직하지만, 모델 학습 데이터로 수집되는 것은 원하지 않는다.  
`hugo.yaml`의 `enableRobotsTXT: true`만 켜져 있어서 Hugo 기본 `robots.txt`가 나갔고, 크롤러별 정책은 없었다.

## 결정

| 구분 | 대상 | 정책 |
|---|---|---|
| 검색엔진 | Googlebot, Bingbot, Yeti, Daum 등 | 허용 |
| AI 검색·인용 | OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot | 허용 |
| AI 학습 | GPTBot, ClaudeBot, anthropic-ai, Claude-Web, Google-Extended, Applebot-Extended, Meta-ExternalAgent, Bytespider, CCBot, Amazonbot, cohere-ai, Diffbot | 전면 차단 |

- 학습용 수집은 상업 모델과 공개 데이터셋(CCBot)을 구분하지 않고 모두 차단한다.
- 새 학습용 봇이 확인되면 `layouts/robots.txt`의 목록에 추가한다.

## 구현

- `layouts/robots.txt`: Hugo 템플릿. 학습용 봇 목록과 `Sitemap` 줄을 생성한다.
- `/pagefind/`는 검색 자산이므로 `Disallow`한다.
- `/search/`는 `robots.txt`로 막지 않고 `<meta name="robots" content="noindex">`로 색인에서 뺀다 (`layouts/partials/head.html`).

## 근거와 제약

- `Disallow`한 경로에서는 크롤러가 `noindex`를 읽을 수 없다. 그래서 `/search/`는 `robots.txt`가 아닌 meta로 처리한다.
- GitHub Pages는 HTTP 헤더를 바꿀 수 없어서 `X-Robots-Tag`를 쓰지 못한다.
- `robots.txt`는 자율 준수 규약이다. User-Agent를 속이거나 규약을 무시하는 수집은 막을 수 없다.
- `llms.txt`와 `ai.txt`는 도입하지 않는다. 2026년 12월 기준 Google, OpenAI, Anthropic 모두 크롤러가 읽는다고 공식 확인하지 않았고, 정책을 강제하는 효과도 없다.

## 후속 점검

- RSS 피드는 `robots.txt` 정책과 무관하게 수집될 수 있다. 2026-12-11 빌드 결과로는 Hugo 기본 템플릿이 요약(`description`)만 내보내고 `content:encoded`는 없다. 피드 템플릿을 커스텀할 때는 전문을 넣지 않는다.

# ADR 007: subtitle과 summary는 함께 쓰지 않는다

**상태:** 채택됨
**날짜:** 2026-12-22

## 맥락

`subtitle`은 글 상세 페이지와 홈·카테고리 목록의 제목 바로 아래에 보이는 서브헤드라인이다. `summary`는 목록 카드의 스니펫과 링크 공유 미리보기 설명에 쓰는 한 줄 요약이다. 둘 다 "글을 한 줄로 소개하는 문장"이라 역할이 겹치고, 둘 다 있으면 어느 쪽이 공유 미리보기에 나가는지 글마다 헷갈린다.

## 결정

- 한 글에는 `subtitle`과 `summary` 중 하나만 쓴다.
- `subtitle`이 있으면 링크 공유 미리보기(`og:description`, `twitter:description`), `meta description`, 목록 카드 스니펫에 `subtitle`을 쓴다.
- `subtitle`이 없으면 기존대로 `summary`를 쓴다. 둘 다 없으면 사이트 기본 설명을 쓴다.
- `scripts/validate-content.rb`가 둘이 함께 있으면 오류로 막는다.

## 결과

- `layouts/partials/head.html`: `summary`로 설명을 정한 뒤 `subtitle`이 있으면 덮어쓴다.
- `layouts/partials/post-summary-text.html`: 목록 카드 스니펫도 `subtitle`을 먼저 쓴다.
- `layouts/partials/post-card-full.html`: 홈·카테고리 목록에서 제목 바로 아래에 `subtitle`을 보여 준다(2026-12-27 추가).
- `layouts/_default/rss.xml`: RSS에서는 요약 앞에 `subtitle`을 넣는다(2026-12-27 추가).
- `docs/spec.md` § 5.2·5.3·5.7, `CLAUDE.md` 콘텐츠 계약에 택일 규칙을 적는다.
- 기존 글 중 둘을 함께 쓰던 테스트 글(`20260222-0003`)에서는 `summary`를 지웠다.

## 대안

- 둘 다 허용하고 우선순위만 정하기: 쓰지 않는 필드가 남아 글마다 어느 것이 효력 있는지 불분명해진다.
- 경고만 하기: 경고는 무시되기 쉬워서 오류로 막기로 했다.

글 파일과 첨부 경로의 후속 결정은 [ADR 012](012-dated-post-paths.md)에 기록한다.

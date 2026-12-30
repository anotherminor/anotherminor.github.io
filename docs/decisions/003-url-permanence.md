# ADR 003: URL 영구성 원칙

**상태:** 채택됨  
**날짜:** 초기 설계 시점

## 맥락

블로그 URL은 외부 링크, 소셜 공유, 북마크를 통해 퍼진다.  
URL이 변경되면 기존에 공유된 링크가 모두 404가 된다.

## 결정

**한 번 배포된 포스트의 URL은 원칙적으로 변경하지 않는다. 예외는 아래 「불가피한 경우」뿐이다.**

## 구현

퍼머링크 구조: `/posts/:slug/` (2026-12-25에 `/posts/:year/:month/:slug/`에서 변경, ADR 009)

- `:slug` — front matter `slug` 필드 값 (필수, 명시적 선언)

`hugo.yaml`:
```yaml
permalinks:
  posts: /posts/:slug/
```

## 결과

- `slug` 필드는 포스트 생성 시 한 번만 결정하고 이후 변경 금지
- 제목이 바뀌어도 slug는 그대로 유지
- `date`는 URL에 영향을 주지 않는다
- `entry_id` (디렉터리명)는 내부 식별자 — URL에 영향 없음

## 불가피한 경우

정말 URL 변경이 필요한 경우(오타 등):
1. Hugo의 `aliases`에 기존 경로를 기록한다 (HTML 리다이렉트이며 서버 301이 아니다)
2. 기존 URL → 새 URL 리다이렉트 확인 후 변경

```yaml
aliases:
  - /posts/old-slug/
```

조회수·좋아요·댓글은 URL 경로에 묶여 있어, URL을 바꾸면 기존 기록이 새 글에 이어지지 않는다.

글 파일과 첨부 경로의 후속 결정은 [ADR 012](012-dated-post-paths.md)에 기록한다.

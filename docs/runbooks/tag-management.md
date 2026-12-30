# Runbook: 태그 관리

## 개념

태그는 **두 레이어**로 구성된다:

| 레이어 | 위치 | 역할 |
|---|---|---|
| 슬러그 | front matter `tags: [slug]` | URL, 내부 식별자 |
| 표시명 | `scripts/tag-map.json` | 화면 노출 한국어 이름 |

`tag-map.json`이 진실의 원천. 여기 없는 슬러그는 표시명 없음.

## 새 태그 추가

### 1. tag-map.json 수정

`scripts/tag-map.json`:
```json
{
  ...
  "새로운 태그": "new-tag-slug",
  ...
}
```

**슬러그 규칙**: 소문자 영문, 숫자, 하이픈만. 마지막 항목 뒤에는 쉼표를 쓰지 않는다.  
예: `"봉준호 영화"` → `"bong-joon-ho"`

### 2. 태그 페이지 생성

```bash
npm run generate-tags
```

`content/tags/new-tag-slug/_index.md`가 생성된다.

출력에 `[경고] 매핑 없는 태그`나 `slug 충돌`이 없는지 확인한다. 경고는 실행을 실패시키지 않는다.

### 3. 포스트에 태그 추가

```yaml
tags: [new-tag-slug, existing-slug]
```

### 4. 검증

```bash
npm run validate:content
```

## 태그 이름 변경 (표시명만)

`tag-map.json`에서 한국어 키만 변경:

```json
"이전 표시명": "same-slug"
→
"새 표시명": "same-slug"
```

슬러그는 URL이므로 변경 금지. 표시명만 변경 가능.  
`generate-tags`는 기존 태그 페이지를 고치지 않으므로, `content/tags/same-slug/_index.md`의 `title`도 직접 바꾼다.

## 태그 슬러그 변경 (URL 변경 — 주의)

슬러그 변경은 URL 변경을 의미한다.  
해당 태그를 사용하는 **모든 포스트의 front matter**도 함께 변경해야 한다.

```bash
# 일괄 치환 예시 (git으로 되돌릴 수 있을 때만)
grep -rl "old-slug" content/posts/ | xargs sed -i 's/old-slug/new-slug/g'
npm run validate:content
npm run generate-tags
```

## 태그 삭제

1. `tag-map.json`에서 항목 삭제
2. 해당 태그를 사용하는 포스트 front matter에서 제거
3. `content/tags/{slug}/` 디렉터리 삭제
4. `npm run validate:content`로 남은 참조가 없는지 확인

## 태그 목록 확인

현재 등록된 태그 수:
```bash
cat scripts/tag-map.json | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d), 'tags')"
```

포스트에서 사용 중인 태그 확인:
```bash
grep -h "^tags:" content/posts/*/index.md | sort | uniq
```

## 주의사항

- `content/tags/`는 표시명 변경과 태그 삭제 때만 직접 고친다 (`generate-tag-pages.js`는 새 파일만 만든다)
- `tag-map.json`에 없는 슬러그를 front matter에 쓰면 `validate:content`가 실패함
- JSON 형식 오류 시 `npm run generate-tags`가 전체 실패 → JSON Lint 확인

글 경로와 동명 첨부 처리는 [ADR 012](../decisions/012-dated-post-paths.md)를 따른다. 태그 생성 전 `npm run test:content`도 실행한다.

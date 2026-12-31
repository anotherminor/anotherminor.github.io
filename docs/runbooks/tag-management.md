# Runbook: 태그 관리

## 개념

태그는 **두 레이어**로 구성된다:

| 레이어 | 위치 | 역할 |
|---|---|---|
| 슬러그 | front matter `tags: [slug]` | URL, 내부 식별자 |
| 표시명 | `scripts/tag-map.json` | 화면 노출 한국어 이름 |

`tag-map.json`이 진실의 원천. 여기 없는 슬러그는 표시명 없음.

## 새 태그 추가

`generate-tag-pages.js`는 발행된 글(`draft: false`)의 front matter에서 실제로 사용한 태그만 읽어 `_index.md`를 만든다. 따라서 매핑과 글을 먼저 준비한 뒤 생성기를 실행한다.

### 1. tag-map.json 수정

`scripts/tag-map.json`:
```json
{
  ...
  "새로운 태그": "new-tag-slug"
}
```

**슬러그 규칙**: 소문자 영문, 숫자, 하이픈만. 마지막 항목 뒤에는 쉼표를 쓰지 않는다.

### 2. 포스트에 태그 추가

발행할 글(`draft: false`)의 front matter에 슬러그를 적는다:

```yaml
tags: [new-tag-slug, existing-slug]
```

### 3. 태그 페이지 생성

```bash
npm run generate-tags
```

`content/tags/new-tag-slug/_index.md`가 생성된다. 출력에 `[경고] 매핑 없는 태그`나 `slug 충돌`이 없는지 확인한다(경고는 종료 코드를 바꾸지 않으므로 직접 로그를 본다).

### 4. 검증

```bash
npm run validate:content
npm run test:content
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

슬러그 변경은 `/tags/<slug>/` URL 변경을 의미한다(이전 태그 URL은 404가 된다).  
`tag-map.json`의 슬러그를 바꾸고 이전 `content/tags/old-slug/` 폴더를 지운 뒤, 해당 태그를 사용하는 모든 포스트의 **YAML front matter `tags` 배열만** 갱신한다. 본문이나 링크까지 건드리는 전체 문자열 일괄 치환(`sed` 등)은 사용하지 않는다.

```bash
node -e '
const fs = require("node:fs"), YAML = require("yaml");
const { postFiles } = require("./scripts/post-files");
const [oldSlug, newSlug] = ["old-slug", "new-slug"];
for (const file of postFiles(process.cwd())) {
  const src = fs.readFileSync(file, "utf8");
  const m = src.match(/^(---\s*\n)([\s\S]*?)(\n---\s*(?:\n|$))/);
  if (!m) continue;
  const doc = YAML.parseDocument(m[2]);
  const tags = doc.get("tags", true);
  if (!YAML.isSeq(tags)) continue;
  let changed = false;
  for (const item of tags.items) {
    if (item && item.value === oldSlug) { item.value = newSlug; changed = true; }
  }
  if (changed) fs.writeFileSync(file, m[1] + String(doc).replace(/\n$/, "") + m[3] + src.slice(m[0].length));
}
'
npm run generate-tags
npm run validate:content
npm run test:content
```

### 연결된 색인 및 검색 자료 갱신

태그 슬러그 변경을 결정한 경우 공개 글의 태그와 태그 페이지 외에도 작성·검토용 자료의 연결을 함께 갱신한다. 공개 저장소에서만 일괄 치환하지 않는다.

1. 변경 전·후 슬러그와 표시명을 확인하고, 해당 태그를 쓰는 공개 글 및 발행 대기 글을 파악한다.
2. 프로젝트의 태그 관리 도구로 공개 글·초안·선정본의 태그와 이름표를 함께 변경한다. 이미 완료된 과거 검토 기록은 보존한다.
3. 작성·검토용 색인의 안정적인 엔티티 식별자는 유지하되, 연결된 태그 슬러그와 현재 글의 색인 정보를 갱신한다. 검색 별칭의 승인·제외 기록 역시 새 슬러그로 옮긴다.
4. 공개 검색 자료 `data/search_names.json`을 승인 기록에 맞춰 다시 생성하고, 이전 슬러그가 남아 있거나 승인하지 않은 별칭이 추가되지 않았는지 확인한다. 표시명만 바꾸는 경우에도 별칭과의 충돌을 검사한다.
5. 콘텐츠·태그·색인·검색 검증을 마치고, 두 저장소의 변경 범위를 확인한 뒤 승인받아 커밋·푸시한다. 배포 후 새 태그 주소와 대표 검색어를 확인한다.

검색 별칭은 별개의 태그가 아니다. 태그의 이름 또는 별칭이 검색어와 일치하는 글을 찾기 위한 자료다. 새 별칭은 검토·승인받은 뒤에만 공개 파일에 넣는다. 기존 별칭을 바꾸거나 삭제할 때에도 승인 기록과 공개 파일을 함께 갱신한다. 자세한 결정은 [ADR 014](../decisions/search-and-discovery.md#adr-014)를 따른다.

## 태그 삭제

1. `tag-map.json`에서 항목 삭제
2. 해당 태그를 사용하는 포스트 front matter에서 제거
3. `content/tags/{slug}/` 디렉터리 삭제
4. 연결된 색인과 별칭 기록·공개 검색 자료에서도 해당 태그의 참조를 갱신한다.
5. `npm run validate:content`와 색인·검색 검증으로 남은 참조가 없는지 확인한다.

## 태그 목록 확인

현재 등록된 태그 수:
```bash
python3 -c 'import json; d=json.load(open("scripts/tag-map.json", encoding="utf-8")); print(len(d), "tags")'
```

발행 포스트에서 실제 사용 중인 태그와 편수 확인(`scripts/post-files.js`로 날짜별 경로 전체를 순회하고 YAML `tags`만 읽는다):
```bash
node -e '
const fs = require("node:fs"), YAML = require("yaml");
const { postFiles } = require("./scripts/post-files");
const counts = new Map();
for (const file of postFiles(process.cwd())) {
  const m = fs.readFileSync(file, "utf8").match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
  const fm = m ? (YAML.parse(m[1]) ?? {}) : {};
  for (const t of fm.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
}
for (const [t, n] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`${t}\t${n}`);
}
'
```

## 주의사항

- `content/tags/`는 표시명 변경과 태그 삭제 때만 직접 고친다 (`generate-tag-pages.js`는 새 파일만 만든다)
- `tag-map.json`에 없는 슬러그를 front matter에 쓰면 `validate:content`가 실패함
- JSON 형식 오류 시 `npm run generate-tags`가 전체 실패 → JSON 형식 확인
- 글 경로와 첨부 열거 규칙은 [ADR 012](../decisions/publishing-and-urls.md#adr-012)와 `scripts/post-files.js`를 따른다.

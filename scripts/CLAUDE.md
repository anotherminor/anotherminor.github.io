# CLAUDE.md — scripts/ (빌드 유틸리티)

콘텐츠 관리를 자동화하는 스크립트 모음. Hugo 빌드 파이프라인의 일부.

## 파일 목록

| 파일 | 언어 | 역할 | npm 커맨드 |
|---|---|---|---|
| `tag-map.json` | JSON | 태그 표시명 ↔ 슬러그 매핑 테이블 | — |
| `post-files.js` | Node.js | 글·첨부 경로 열거, 날짜·슬러그·예약어, 같은 날 첨부 충돌, 참조·고아 파일·포스터 검증 | — (`validate-content.js` 등이 공유) |
| `generate-tag-pages.js` | Node.js | 발행 글의 태그를 수집해 `content/tags/<slug>/_index.md` 생성 | `npm run generate-tags` |
| `migrate-tags.js` | Node.js | front matter 한국어 태그 슬러그 일괄 변환 | `npm run migrate-tags` |
| `validate-content.js` | Node.js | front matter 및 영상 용량 계약 검증 | `npm run validate:content` |
| `validate-content.test.js` | Node.js | 경로·첨부·front matter 검증기 회귀 테스트 | `npm run test:content` |
| `strip_metadata.py` | Python | 이미지·mp4 메타데이터 제거(`strip`)·검사(`check`) | — |
| `prepare_video.py` | Python | 직접 찍은 영상을 mp4와 대표 장면으로 변환 (ffmpeg, cwebp 필요, [ADR 010](../docs/decisions/video-and-media.md#adr-010)) | — |
| `narrow_webfont.py` | Python | 본문 글꼴을 가로 95%로 좁힌 웹폰트 생성 ([ADR 011](../docs/decisions/presentation-and-typography.md#adr-011)) | — |

## post-files.js

`validate-content.js`, `generate-tag-pages.js`, `migrate-tags.js`가 공통으로 호출하는 포스트·첨부 열거 모듈(`postFiles(root)`).

**검사 규칙:**
- 본문은 `content/posts/YYYY/MM-DD/<slug>.md`, 첨부는 동명 폴더 아래 `<slug>/(images|videos)/<name>.(webp|png|jpg|jpeg|mp4)`만 허용(심볼릭 링크, 루트 단독 파일, 허용 외 경로 및 빈 첨부 폴더 차단)
- front matter의 `date`가 명시적 KST(`+09:00`) 유효 시각이고 경로의 `YYYY/MM-DD`와 일치하며, 파일명과 `slug`가 같아야 함
- 예약어 `slug` 금지: `index`, `page`
- 같은 날짜(`YYYY/MM-DD/`) 안의 모든 글 사이에서 대소문자 무시 및 유니코드 NFC 정규화 기준 첨부 파일명 충돌 차단
- 본문·`video` 단축코드(코드블록·인라인 코드 제외)에서 참조한 첨부 파일 누락, 영상(`.mp4`)과 동명 대표 장면(`.webp`) 누락, 미참조 고아 첨부 파일 차단

## tag-map.json (진실의 원천)

```json
{
  "한국어 태그 이름": "english-slug",
  "영화": "film",
  "디즈니 플러스": "disney-plus"
}
```

**편집 규칙:**
- 키: 화면에 표시될 한국어 이름
- 값: URL에 사용될 영어 슬러그 (소문자, 하이픈)
- JSON 형식 오류 시 `generate-tag-pages.js` 전체 실패
- 순서는 무관하지만 알파벳 정렬 권장

새 태그를 쓸 때는 `tag-map.json`에 매핑을 추가하고 발행할 글(`draft: false`)의 `tags`에 슬러그를 적은 뒤 `npm run generate-tags`를 실행한다.

## generate-tag-pages.js

`tag-map.json`을 읽어 `content/tags/{slug}/_index.md`를 생성.

**동작:**
1. 발행된 글(`draft`가 아닌 글)이 쓰는 태그만 수집 (`post-files.js`의 YAML 해석기 사용)
2. 그 태그의 `_index.md`가 없으면 `title`과 `slug` front matter를 넣어 새로 생성
3. 이미 있는 `_index.md`는 건드리지 않고, 아무것도 삭제하지 않음

**주의:** `tag-map.json`에서 표시명을 바꿔도 기존 태그 페이지의 `title`은 갱신되지 않는다. 해당 `content/tags/{slug}/_index.md`를 직접 고친다.

## migrate-tags.js

Korean 태그를 영어 슬러그로 일괄 변환하는 일회성 마이그레이션 도구.  
이미 마이그레이션 완료 상태. 새 포스트에는 처음부터 슬러그를 사용.

신규 태그 슬러그가 필요하면 tag-map.json에 추가 → generate-tags 사용.

## validate-content.js

`post-files.js`로 글과 첨부 경로 계약을 먼저 확인한 뒤 모든 포스트 front matter와 영상 용량이 계약을 준수하는지 검증.

**검증 항목:**
- `post-files.js`의 경로·날짜(`+09:00`)·슬러그 일치, 예약어(`index`, `page`), 같은 날 첨부 이름 충돌, 누락·고아 첨부 및 영상 포스터 검사
- 필수 필드 존재 여부: `title`, `date`, `draft`, `slug`, `categories`
- `categories` 값이 허용 목록 안에 있는지 (`thoughts`, `entertainment`, `tech`)
- `formats: ["link"]`일 때 유효한 ASCII `http/https` `external_url` 존재 여부
- `subtitle`과 `summary` 동시 사용 금지 ([ADR 007](../docs/decisions/presentation-and-typography.md#adr-007))
- `date` 및 `updated` 형식 유효성
- 게시되지 않을 날짜 차단: 미래의 `date`·`publishDate`, 지난 `expiryDate`
- `slug` 형식 (소문자 영문/숫자/하이픈만) 및 중복(같은 URL) 금지
- `draft`는 `false`만 허용(`true`는 시범기간 운영 동안 한시적 허용)(`true`는 시범기간 운영 동안 한시적 허용) ([ADR 006](../docs/decisions/publishing-and-urls.md#adr-006))
- `tags` 배열 타입 및 각 항목이 `tag-map.json`에 등록되어 있는지
- 영상은 `.mp4`만 허용, 한 개 10MB·사이트 전체 300MB 상한 ([ADR 010](../docs/decisions/video-and-media.md#adr-010))

**실행:**
```bash
npm run validate:content
npm run test:content
# 성공: "Content validation passed." 및 회귀 테스트 통과
# 실패: 오류 위치와 내용 출력
```

Node.js(버전 26 기준)와 `npm ci` 의존성(`yaml`)이 설치된 환경에서 실행한다. `node --version`으로 확인.

## 실행 순서 (중요)

```
tag-map.json 매핑 추가 (새 태그가 있을 때) + 포스트(draft: false) 수정
    ↓
npm run generate-tags      ← 발행 글에 쓰인 새 태그의 _index.md 생성
    ↓
npm run validate:content   ← 계약·경로·첨부 오류 0건 확인
    ↓
npm run test:content       ← 검증기 회귀 테스트
    ↓
npm run build:pages        ← 최종 빌드 + 검색 인덱싱
```

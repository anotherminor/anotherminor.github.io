# Runbook: 콘텐츠 발행

## 목적

새로 직접 쓰는 블로그 포스트를 안전하게 작성하고 배포하는 표준 절차.

인스타그램 스토리에서 글감을 옮겨 정리하는 경우는 절차와 규칙이 다르므로 `stories-import.md`를 따른다. 발행(Step 5~7)과 배포 확인은 두 경우가 같다.

## 원칙: 초안은 저장소 밖에서

이 저장소는 공개 저장소다. 한 번 커밋한 내용은 나중에 지워도 커밋 기록에 남는다. 따라서 최종본 이전의 초안은 저장소에 올리지 않는다.

- 초안은 저장소 밖(로컬 노트 앱, 별도 비공개 공간)에서 작성한다.
- 아래 Step 1부터는 **글이 완성된 뒤에** 진행한다.
- `draft: true` 상태로 커밋하지 않는다. 저장소에 들어가는 글은 첫 커밋부터 `draft: false`다.
- 작업 중간 저장 커밋(WIP)도 만들지 않는다. 검증까지 마친 뒤 한 번에 커밋한다.

경위는 `docs/decisions/006-drafts-outside-repo.md` 참조.

## 사전 조건

- Hugo 설치 (`hugo version`)
- Node.js + npm 설치 (`node --version`)
- Git 설정 완료

## Step 1: 포스트 번들 생성 (최종본 완성 후)

```bash
# entry_id 형식: YYYYMMDD-NNNN (당일 순번)
# 예: 20260415-0001
ENTRY_ID="20260415-0001"
mkdir -p content/posts/$ENTRY_ID/images
```

## Step 2: index.md 작성

`content/posts/$ENTRY_ID/index.md` 생성 후, 저장소 밖에서 완성한 본문을 붙여넣는다:

```yaml
---
title: "글 제목"
date: 2026-04-15T12:00:00+09:00
draft: false
slug: "url-slug-here"
categories: ["notes"]
tags: [tag-slug-1, tag-slug-2]
summary: "한 줄 요약"
cover: "images/cover.webp"
---

본문 내용...
```

**slug 규칙**: 소문자 영문, 숫자, 하이픈만. 한 번 설정 후 불변.

## Step 3: 태그 확인

사용할 태그 슬러그가 `scripts/tag-map.json`에 있는지 확인:

```bash
grep "원하는-태그-슬러그" scripts/tag-map.json
```

없으면 추가:
```json
"한국어 표시명": "english-slug"
```

그 후:
```bash
npm run generate-tags
```

## Step 4: 검증

```bash
npm run validate:content
```

오류가 없을 때까지 front matter 수정.

## Step 5: 로컬 프리뷰

```bash
hugo server
# http://localhost:1313 에서 확인
```

아직 커밋 전이므로, 여기서 고칠 곳이 보이면 로컬 파일만 고친다.

포스트 URL: `http://localhost:1313/posts/YYYY/MM/{slug}/`

## Step 6: 발행

`draft: false`인지 한 번 더 확인한 뒤 커밋한다.

```bash
npm run validate:content   # 최종 검증
git add content/ scripts/  # 변경된 파일만
git commit -m "post: 글 제목 (20260415-0001)"
git push origin main
```

## Step 7: 배포 확인

1. GitHub Actions 완료 대기 (보통 2-3분)
2. `https://minorupdates.com/posts/YYYY/MM/{slug}/` 접속
3. 제목, 내용, 태그, 이미지 정상 표시 확인

## 이미지 첨부

이미지는 포스트 번들 내에 보관:
```
content/posts/{entry_id}/
├── index.md
└── images/
    ├── cover.webp      ← 커버 이미지 (front matter cover 필드)
    └── photo.webp
```

Markdown 내 참조:
```markdown
![설명](images/photo.webp)
```

커버 이미지:
```yaml
cover: "images/cover.webp"
```

커밋 전에 `CLAUDE.md` 이미지 규칙대로 메타데이터를 지운다. 사이트가 파일을 그대로 내보내므로 위치·촬영 시각 같은 정보가 공개된다.

```bash
python3 ~/Desktop/WORK/PROJECT/BLOG/stories-to-blog/scripts/strip_metadata.py strip content/posts/$ENTRY_ID
python3 ~/Desktop/WORK/PROJECT/BLOG/stories-to-blog/scripts/strip_metadata.py check content/posts/$ENTRY_ID
```

`check`에서 "남은 파일 0장, 오류 0장"이 나와야 한다.

## 소셜 임베드

사용 가능한 단축코드:

```
{{< youtube "URL 또는 영상 ID" >}}
{{< youtube-shorts "URL 또는 영상 ID" >}}
{{< instagram "게시물·릴스 URL" >}}
{{< tiktok "영상 URL" >}}
{{< twitter "게시물 URL" >}}
{{< threads "게시물 URL" >}}
{{< facebook "게시물 URL" >}}
{{< applemusic "https://embed.music.apple.com/... (Copy Embed Code의 src)" >}}
{{< vimeo "URL 또는 영상 ID" >}}
```

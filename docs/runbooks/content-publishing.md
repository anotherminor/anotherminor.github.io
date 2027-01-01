# Runbook: 콘텐츠 발행

## 목적

새로 직접 쓰는 블로그 포스트를 안전하게 작성하고 배포하는 표준 절차.

## 원칙: 초안은 저장소 밖에서

`docs/spec.md` § 3.2를 따른다. 아래 Step 1부터는 **글이 완성된 뒤에** 진행하고, 검증까지 마친 뒤 한 번에 커밋한다.

## 사전 조건

- Hugo 설치 (`hugo version`, 배포 버전 `0.172.4` extended)
- Node.js 26 + npm 설치 (`node --version`, `npm ci`)
- Git 설정 완료
- 글 경로와 같은 날 동명 첨부 처리 기준은 [ADR 012](../decisions/publishing-and-urls.md#adr-012)를 따른다.

## Step 1. 완성된 글 파일 만들기

```bash
POST="2026/04-15/url-slug-here"
hugo new content "posts/$POST.md"
```

## Step 2. 본문과 머리말 확인

`content/posts/$POST.md`에 완성한 글을 넣고 date와 slug를 파일 경로에 맞춘다.

```yaml
---
title: "글 제목"
date: 2026-04-15T12:00:00+09:00
draft: false
slug: "url-slug-here"
categories: ["thoughts"]
tags: [tag-slug-1, tag-slug-2]
summary: "한 줄 요약"
---

본문 내용...
```

**slug 규칙**: 소문자 영문, 숫자, 하이픈만. 예약어(`index`, `page`)는 쓸 수 없으며, 다른 글과 겹치지 않아야 하고 한 번 설정 후 불변.

## Step 3: 태그 확인 및 태그 페이지 생성

사용할 태그 슬러그가 `scripts/tag-map.json`에 있는지 확인한다:

```bash
grep '"원하는-태그-슬러그"' scripts/tag-map.json
```

없으면 `scripts/tag-map.json`에 추가한다:
```json
"한국어 표시명": "english-slug"
```

글 파일(`draft: false`)의 `tags`에 해당 슬러그가 적힌 상태에서 태그 페이지를 생성한다(`generate-tags`는 발행 글에서 실제 사용한 태그만 수집해 `_index.md`를 만든다):
```bash
npm run generate-tags
```

## Step 4: 검증

```bash
npm run validate:content
npm run test:content
```

오류가 없을 때까지 front matter와 첨부 참조를 수정한다.

## Step 5: 로컬 프리뷰

```bash
hugo server
# http://localhost:1313 에서 확인
```

아직 커밋 전이므로, 여기서 고칠 곳이 보이면 로컬 파일만 고친다.

포스트 URL: `http://localhost:1313/posts/{slug}/`

## Step 6: 발행

`draft: false`인지 한 번 더 확인한 뒤 승인된 파일만 골라 스테이징하고 커밋한다. 커밋 메시지에는 글 제목, 슬러그, 주제를 적지 않고 날짜(같은 날 여러 편이면 시각 추가)만 적는다.

```bash
npm run validate:content
npm run test:content
git add "content/posts/$POST.md"
# 첨부가 있을 때만:
# git add "content/posts/$POST/"
# 새 태그를 추가했을 때만:
# git add scripts/tag-map.json "content/tags/<new-tag-slug>/_index.md"
git commit -m "content: 글 1편 추가" -m "추가: 2026-04-15"
git push origin main
```

## Step 7: 배포 확인

1. GitHub Actions 완료 대기 (보통 2-3분)
2. `https://minorupdates.com/posts/{slug}/` 접속
3. 제목, 내용, 태그, 이미지 정상 표시 확인

## 이미지 첨부

이미지는 포스트 번들 내에 보관:
```
content/posts/YYYY/MM-DD/
├── <slug>.md
└── <slug>/images/
    └── photo.webp
```

Markdown 내 참조:
```markdown
![설명](images/photo.webp)
```

커밋 전에 `CLAUDE.md` 이미지 규칙대로 해당 글의 첨부 폴더(`content/posts/$POST`)에서 메타데이터를 지운다. 사이트가 파일을 그대로 내보내므로 위치·촬영 시각 같은 정보가 공개된다.

```bash
python3 scripts/strip_metadata.py strip "content/posts/$POST"
python3 scripts/strip_metadata.py check "content/posts/$POST"
```

`check`에서 "남은 파일 0장, 오류 0장"이 나와야 한다.

## 영상 첨부

직접 찍은 60초 이하의 영상만 파일로 올린다. 유튜브에서 같은 장면을 찾지 못했을 때는 작성자의 인스타그램 아카이브 폴더(저장소 밖, 읽기 전용)에 남은 원본 스토리 영상(60초 이하)도 작성자 확인을 거쳐 올린다. 기준은 `docs/decisions/video-and-media.md#adr-010`에 있다. 원본은 저장소 밖에 두고 아래 명령으로 변환한다.

```bash
python3 scripts/prepare_video.py ~/Desktop/원본.mov content/posts/$POST.md keyboard-typing
```

`videos/keyboard-typing.mp4`와 대표 장면 `videos/keyboard-typing.webp`가 생긴다. 구간(`--start`, `--end`), 화면 자르기(`--crop`), 가리기(`--cover`), 소리 빼기(`--mute`), 대표 장면(`--poster-at`)은 `--help`로 본다.

본문에는 이렇게 넣는다. `label`은 영상에 보이는 것을 적는 필수 항목이고, `caption`은 없어도 된다.

```
{{< video src="videos/keyboard-typing.mp4" label="키보드를 치는 손" caption="영상 아래에 보일 설명" >}}
```

만든 영상을 끝까지 보고 공개하면 안 되는 것이 없는지 확인한 뒤, 이미지와 같은 `check`를 돌린다.

## 소셜 임베드

타인의 게시물은 캡처해서 가리기 전에 원문을 찾아 임베드한다. 메신저 대화는 이름·계정·프로필 사진을 가린 캡처로 싣는다. 타인의 공개 댓글은 예외가 아니면 가리지 않아도 된다 ([명세 § 7.1.1](../spec.md#711-소셜-임베드-작성-규칙-hugo-shortcode)).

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

# Runbook: 배포

## 배포 방식

`main` 브랜치에 push하거나 Actions 탭에서 `workflow_dispatch`(`Run workflow`)를 실행하면 GitHub Actions가 자동으로 검증·빌드 후 배포한다.

## 자동 배포 파이프라인

```yaml
# .github/workflows/deploy-github-pages.yml
트리거: push to main, workflow_dispatch
단계:
  1. npm ci             (의존성 설치, Node.js 26)
  2. validate:content   (front matter·경로·첨부 계약 검증, 실패 시 중단)
  3. test:content       (콘텐츠 검증기 회귀 테스트)
  4. strip_metadata     (content·static의 사진·영상 메타데이터 검사, 실패 시 중단)
  5. generate-tags      (발행 글 기준 태그 _index.md 생성)
  6. hugo --gc --minify (정적 빌드, Hugo 0.173.2 extended)
  7. pagefind           (검색 인덱싱, posts/**/*.html)
  8. GitHub Pages 배포
```

`main` 대상 PR에서는 `.github/workflows/validate-pr.yml`이 1~7단계를 동일하게 실행한다 (`npm run build:pages`로 Hugo + Pagefind 실행, 배포하지 않음).

예상 소요 시간: 1-3분. 배포 중에 새로 푸시하면 진행 중인 배포를 마친 뒤 가장 최근 것을 이어서 배포한다.

## 배포 전 로컬 검증 순서

```bash
# 1. 태그 동기화 (새 태그가 있으면 tag-map.json과 발행 글을 준비한 뒤 실행)
npm run generate-tags

# 2. 콘텐츠·경로·첨부 계약 검증 및 회귀 테스트
npm run validate:content
npm run test:content

# 3. 로컬 프리뷰 (선택)
hugo server

# 4. 프로덕션 빌드 + 검색 인덱싱 테스트 (선택)
npm run build:pages
```

## Git 커밋 & Push

넓은 상위 폴더(`content/`, `scripts/` 전체 등)를 한꺼번에 스테이징하지 않고, 승인받은 대상 파일만 정확히 지정한다. 커밋 메시지에는 글 제목·슬러그·태그 주제나 옛 번호를 적지 않는다.

```bash
# 승인된 변경 파일만 선택적으로 스테이징
git add content/posts/2026/04-15/<slug>.md
git add content/posts/2026/04-15/<slug>/          # 첨부가 있을 때만
git add scripts/tag-map.json                      # 태그 매핑 변경 시
git add content/tags/<tag-slug>/_index.md         # 태그 페이지 추가·수정 시
git add layouts/_default/single.html assets/css/site.css  # 템플릿/스타일 변경 시

# 커밋 메시지 컨벤션 (글·태그 주제 언급 금지)
git commit -m "content: 글 1편 추가" -m "추가: 2026-04-15"
git commit -m "fix: 글 오타 수정 (2026-04-01)"
git commit -m "fix: 다크 모드 표시 오류 수정"
git commit -m "chore: 태그 이름표 갱신"

git push origin main
```

## 배포 상태 확인

GitHub Actions 탭 → `Deploy Hugo Site to GitHub Pages` 워크플로 확인.

오류 발생 시 로그에서:
- Hugo 빌드 오류: front matter 문제 가능성 → `npm run validate:content`
- Pagefind 오류: 빌드 산출물 문제 → `npm run build:pages` 로컬 테스트
- 배포 오류: GitHub Pages 설정 문제 → 저장소 Settings > Pages 확인

## 롤백

```bash
# 직전 커밋으로 되돌리기
git revert HEAD
git push origin main
```

PR을 병합한 커밋을 되돌릴 때는 `git revert -m 1 HEAD`를 쓴다.

`git revert`는 새 커밋으로 되돌려 히스토리를 보존.  
`git reset --hard`는 사용하지 않음 (히스토리 파괴).

## Hugo 버전 올리기

배포 서버의 Hugo는 저절로 오르지 않는다. 워크플로우 두 개에 적힌 숫자가 버전을 정한다.

1. `brew upgrade hugo`로 로컬 Hugo를 올리고 `hugo version`으로 확인한다.
2. `npm run build:pages`를 실행해 `WARN deprecated`가 나오면 안내하는 새 이름으로 바꾼다.
3. `.github/workflows/deploy-github-pages.yml`과 `validate-pr.yml`의 `hugo-version`을 로컬과 같은 숫자로 바꾼다. `docs/spec.md` § 7.3의 숫자도 함께 바꾼다.
4. PR로 올려 자동 검사가 통과하면 병합한다.

## Node.js와 GitHub Actions 버전 올리기

이것도 저절로 오르지 않는다. 배포 기록에 `deprecated` 경고가 나오거나 Node.js의 지원 종료일이 다가오면 올린다. 26의 지원은 2029년 4월에 끝난다.

- **Node.js:** `deploy-github-pages.yml`과 `validate-pr.yml`의 `node-version`, `.nvmrc`, `docs/spec.md` § 7.3의 숫자를 함께 바꾼다. 장기 지원(LTS) 버전만 쓴다.
- **Actions(`actions/checkout@v7` 등):** 릴리스 노트에서 호환되지 않는 변경을 확인하고 워크플로우 세 개의 숫자를 바꾼다. `keep-alive.yml`은 배포할 때 실행되지 않으므로, 푸시한 뒤 `Run workflow`로 한 번 실행해 확인한다.

## 브랜치 작업 전략

- `main`: 프로덕션. 직접 push 또는 PR 머지로만 변경.
- `claude/{worktree-name}`: Claude Code 워크트리 브랜치.
- 기능 개발: 별도 브랜치에서 작업 후 PR로 `main`에 머지.

## 도메인

- **프로덕션**: `https://minorupdates.com/` (CNAME → GitHub Pages)
- **GitHub Pages 원본 URL**: `https://anotherminor.github.io/`
- DNS 설정: `CNAME` 파일이 `minorupdates.com`을 가리킴

DNS 변경이나 도메인 관련 작업은 도메인 레지스트라에서 직접 진행. 글 경로와 같은 날 동명 첨부 처리는 [ADR 012](../decisions/publishing-and-urls.md#adr-012)를 따른다.

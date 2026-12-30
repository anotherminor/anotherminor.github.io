# Runbook: 배포

## 배포 방식

`main` 브랜치에 push하면 GitHub Actions가 자동으로 빌드 + 배포.  
수동 배포 명령은 없다. Push = 배포.

## 자동 배포 파이프라인

```yaml
# .github/workflows/deploy-github-pages.yml
트리거: push to main
단계:
  1. validate:content (실패하면 중단)
  2. generate-tags    (태그 페이지 최신화)
  3. hugo --minify    (정적 빌드)
  4. pagefind         (검색 인덱싱)
  5. GitHub Pages 배포
```

`main` 대상 PR에서는 `.github/workflows/validate-pr.yml`이 1-4단계를 실행한다 (배포하지 않음).

예상 소요 시간: 2-4분

## 배포 전 로컬 검증 순서

```bash
# 1. 콘텐츠 검증
npm run validate:content

# 2. 태그 동기화
npm run generate-tags

# 3. 로컬 프리뷰 (선택)
hugo server

# 4. 프로덕션 빌드 테스트 (선택)
npm run build:pages
```

## Git 커밋 & Push

```bash
# 변경된 파일만 선택적으로 스테이징
git add content/posts/           # 새 글
git add scripts/tag-map.json     # 태그 변경 시
git add content/tags/            # 태그 페이지 재생성 시
git add layouts/ assets/ static/ # 템플릿/스타일 변경 시
git add hugo.yaml                # Hugo 설정 변경 시

# 커밋 메시지 컨벤션
git commit -m "post: 제목 (20260415-0001)"    # 새 글
git commit -m "fix: 오타 수정 (20260401-0001)" # 내용 수정
git commit -m "feat: 다크모드 버그 수정"       # 기능/스타일
git commit -m "chore: 태그 추가 (봉준호)"      # 운영성 변경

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

DNS 변경이나 도메인 관련 작업은 도메인 레지스트라에서 직접 진행.

글 경로와 동명 첨부 처리는 [ADR 012](../decisions/012-dated-post-paths.md)를 따른다. 태그 생성 전 `npm run test:content`도 실행한다.

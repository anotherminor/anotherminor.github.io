# ADR 012. 날짜와 slug로 글 파일을 관리한다

**상태:** 채택됨 · 2026-12-30 16:56 (KST) 공개 반영 및 배포 완료 (격리본 검증: 2026-12-30 16:29 KST)

글은 `content/posts/YYYY/MM-DD/<slug>.md`에 둔다. 날짜는 명시적 +09:00인 date에서 읽는다. 파일명과 slug는 일치해야 한다. 독자가 쓰는 주소는 계속 `/posts/<slug>/`다. 소개, 태그, 카테고리 경로는 유지한다.

첨부가 있을 때만 같은 위치의 `<slug>/images/`와 `<slug>/videos/`를 사용한다. 본문에서는 `images/name.webp`, 영상 shortcode에서는 `videos/name.mp4`로 참조한다. 영상과 포스터는 확장자를 제외한 이름이 같다. 날짜 폴더에는 다른 글도 있으므로 글을 옮길 때는 본문 파일과 해당 글의 첨부 폴더만 옮긴다.

Obsidian은 같은 날짜의 동명 사진을 잘못 연결할 수 있다. 새 첨부 이름은 같은 날의 모든 글과 대소문자 및 유니코드 정규화를 고려해 비교한다. 겹치면 새 파일의 확장자 앞에 `-<slug>`를 붙이고 그래도 겹치면 `-2`부터 순번을 추가한다. 새 이름과 본문 참조는 NFC로 맞춘다. 영상이나 포스터 중 하나만 겹쳐도 둘을 함께 바꾼다. 기존 글은 그대로 둔다. 수동으로 파일을 추가한 경우 검사기가 충돌을 보고하면 새로 추가한 쪽만 고친다.

Node.js 26과 npm ci로 의존성을 준비한다. npm run validate:content, npm run test:content, npm run generate-tags, npm run build:pages 순으로 검증한다. 공개 주소·리디렉션·검색과 DB의 slug 키를 바꾸지 않는다.

## 후속 기록 (2026-12-30 16:56 KST)

- PR #47(`8d773bb`)을 `main`에 병합해 당시 공개 글 733편과 첨부 732개를 새 경로 구조로 바이트 손실 없이 이전하고 GitHub Pages 배포를 마쳤다.
- 글·첨부 경로 열거, KST(`+09:00`) 날짜·슬러그 일치, 예약어(`index`, `page`) 차단, 같은 날 동명 첨부 충돌 검사, 참조 누락·고아 첨부 및 영상 대표 장면(`.webp`) 대조를 `scripts/post-files.js`와 `scripts/validate-content.js`(`validate-content.test.js` 회귀 테스트 포함)로 통합했다.
- 구형 `scripts/validate-content.rb`는 이전 번호형 폴더만 읽으므로 보존 필요를 별도로 정리할 때까지 현행 명령과 CI 파이프라인에서 제외한다.

# purehero · Tech Guide 블로그

글은 `posts/*.md`로 작성합니다. GitHub Actions가 원고를 정적 HTML로 만들고
홈페이지, 게임, 도구, 문서, 영상과 함께 배포합니다. Firebase는 댓글, 로그인,
조회수와 방문 수에 사용합니다.

- **홈** `index.html` — 글 목록, 태그 필터, 검색 (목록 데이터는 빌드가 심는 JSON 아일랜드)
- **글 상세** `p/<slug>.html` — 본문이 baked 된 정적 페이지 + 목차(TOC) + 댓글
- **발행** 원고와 필요한 자산을 커밋 → `develop`에서 검사 → `master`에 반영해 배포

## 처음 연결할 때

1. [Pages 워크플로](../.github/workflows/pages.yml)를 포함해 `develop`에 푸시하고
   [Actions](https://github.com/purehero/purehero.github.io/actions)에서 `build` 성공을 확인합니다.
2. 저장소 관리자가 [Settings → Pages](https://github.com/purehero/purehero.github.io/settings/pages)의
   **Build and deployment → Source**에서 **GitHub Actions**를 선택합니다.
   기존 브랜치 배포를 그대로 두면 새 빌드 대신 저장소의 이전 HTML이 공개될 수 있습니다.
3. 기존 릴리스 절차로 워크플로를 `master`에 반영하고 푸시합니다. `github-pages` 환경에서
   배포 브랜치를 제한했다면 `master`가 허용되는지 확인합니다.
4. `deploy` 결과의 사이트 주소에서 홈, `/blog/`, 새 글과 이미지가 열리는지 확인합니다.

워크플로는 GitHub가 제공하는 토큰을 사용합니다. 별도의 개인 토큰을 저장할 필요가 없습니다.
[GitHub Pages 게시 소스 설정](https://docs.github.com/ko/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 글 등록 및 배포

| 동작 | 결과 |
| --- | --- |
| 로컬 커밋 | 로컬에만 기록 |
| `develop` 푸시 또는 `develop`·`master` 대상 풀 리퀘스트 | 테스트, 사이트 빌드, 홈과 블로그의 내부 링크 검사 |
| `master` 푸시 | 같은 검사에 성공하면 해당 배포본을 GitHub Pages에 게시 |
| Actions에서 직접 실행 | 선택한 브랜치가 `master`일 때만 배포 |

원고는 `blog/posts/YYYY-MM-DD-<slug>.md`에 저장하고 새 이미지가 있으면
`blog/assets/`에 넣습니다. 글을 등록할 때는 해당 원고와 자산만 커밋하면 됩니다.
`blog/p/`, `blog/post.html`, `blog/index.html`의 글 목록은 매번 새로 생성합니다.
목록 화면의 레이아웃을 바꿀 때만 `blog/index.html` 템플릿을 직접 수정합니다.

기존 Jekyll이 만든 `/blog/posts/YYYY-MM-DD-<slug>.html` 주소는 공개 글의
정식 주소 `/blog/p/<slug>.html`로 연결합니다. 배포본에 원고 파일은 포함하지 않습니다.

검사가 실패하면 새 배포를 시작하지 않습니다. Actions의 실패한 단계에서 원고 이름이나
끊어진 링크를 확인하고 수정한 다음 다시 푸시합니다. 전체 사이트를 빌드할 때
루트 `index.html`의 `latest-posts` 영역에 블로그와 같은 순서로 최신 공개 글 네 편을 채웁니다.
공개를 해제하면 다음 글이 자리를 채웁니다. 새 글을 쓸 때 메인 화면을 직접 수정할 필요가 없습니다.

블로그 기본 테마는 **뉴스 매거진**입니다. 목록과 상세 화면에서 직접 고른 테마는 이 브라우저에 저장합니다.
이전 버전에서 자동으로 저장하던 클린 리스트(`mono`)는 새 기본값으로 열립니다.
클린 리스트를 쓰려면 테마 선택기에서 한 번 다시 고르면 됩니다.

## 로컬에서 같은 검사 실행

저장소 루트에서 Python 3.14로 실행합니다. 가상 환경은 처음 한 번 만들고 의존성이
바뀌면 설치 명령을 다시 실행합니다.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r blog/tools/requirements.txt
.venv/bin/python -m unittest discover -s blog/tools -p 'test_*.py' -v
preview="$(mktemp -d)/pages"
.venv/bin/python blog/tools/pages.py "$preview"
.venv/bin/python -m http.server 8080 --bind 127.0.0.1 --directory "$preview"
```

브라우저에서 [로컬 블로그](http://127.0.0.1:8080/blog/)를 엽니다. 다시 빌드할 때는
새 경로를 지정합니다. 로컬 페이지도 운영 Firebase를 사용하므로 조회수가 기록될 수 있습니다.
기존 방식으로 작업 폴더의 HTML을 직접 갱신하려면 `.venv/bin/python blog/tools/build.py`를 실행합니다.

### 글 소스 형식 (`posts/*.md`)

```markdown
---
title: "글 제목"
titleEn: "English title"     # 메인 영어 화면과 검색용 (선택, 생략하면 원래 제목 사용)
slug: "post-slug"          # p/<slug>.html · URL · 파일명이 이 값으로 통일
date: "2026-07-08"         # YYYY-MM-DD
tags: ["하우투", "웹", "개발"]   # 문자열 목록, 3~5개 권장
cover: "./assets/covers/post-slug.svg"   # blog/ 기준 상대경로 (선택)
published: true            # false 면 초안 — 빌드에서 제외
---

여기부터 본문 Markdown …
```

- `published`는 따옴표 없이 `true` 또는 `false`로 지정합니다. 미래 날짜는 예약 기능이 없습니다.
  `false`인 원고는 목록과 상세 페이지에서 제외됩니다. 공개 저장소에 푸시한 원고와
  `assets/`의 자산은 누구나 볼 수 있으므로 비공개 자료는 올리지 마세요.
- 공개 글은 제목, 영문 소문자·숫자·하이픈으로 구성된 고유한 `slug`, 날짜와 본문이 필요합니다.
  URL, 조회수, 댓글이 연결되므로 이미 발행한 글은 되도록 `slug`를 유지합니다.
- 본문 이미지와 다른 글 링크는 **blog/ 기준**으로 작성합니다.
  예를 들어 `![그림](./assets/img/example.png)`, `[이전 글](./p/static-blog-howto.html)`입니다.
- 유튜브 링크는 `<https://youtu.be/VIDEO_ID>`처럼 꺾쇠로 감싸 단독 문단에 넣습니다.
- 코드 하이라이트·목차·읽기 진행률·댓글은 클라이언트 JS([`post.js`](post.js))가 처리하지만,
  **본문을 가져오려 네트워크를 타지 않는다** — 이미 HTML 에 들어 있다.

## 파일 구조

```
blog/
  posts/*.md              # 글 소스 (source of truth)
  assets/covers/*.svg     # 표지 이미지 (레포 커밋)
  assets/img/*            # 본문 이미지 (레포 커밋)
  p/<slug>.html           # ← 빌드 산출물 (본문 baked)
  index.html              # 홈 (목록 JSON 아일랜드를 빌드가 갱신)
  post.html               # 예전 ?id= 링크 → 새 slug 리다이렉터 (빌드 생성)
  auth.js                 # 블로그와 개인정보처리방침 관리자 화면의 Google 로그인
  common.js               # 테마·헤더·코드 하이라이트·댓글용 Firebase
  post.js                 # 글 페이지 클라이언트 로직
  templates.js            # 홈 히어로/카드/목록 렌더러
  style.css               # 테마별 팔레트 + 레이아웃
  firebase-config.js      # firebaseConfig · ADMIN_EMAILS · SITE
  firestore.rules         # 댓글과 조회수, 비공개 방침 열람 규칙 (Firebase 콘솔에서 배포)
  tools/
    build.py              # 원고 검증 및 블로그 HTML 생성
    pages.py              # 새 디렉터리에 배포본 생성 및 내부 링크 검사
    requirements.txt      # CI와 로컬에서 사용하는 패키지 버전
    test_pages.py         # 발행 및 오류 처리 테스트
    covers.py             # 15가지 표지 SVG 생성기
    import_posts.py       # 기존 Firestore 글 1회 이전 (MIGRATION.md 참고)
    MIGRATION.md          # 마이그레이션 절차 + 내보내기 스니펫
```

## Firebase (댓글, 로그인, 조회수)

정적 사이트에는 서버가 없으므로 댓글은 Firestore 에 저장합니다.
관리자 계정은 [개인정보처리방침 열람](../README.md#개인정보처리방침-열람)에도 사용합니다.

1. `firebase-config.js` 의 `firebaseConfig` / `ADMIN_EMAILS` / `SITE` 확인
   - ⚠️ `ADMIN_EMAILS` 는 [`firestore.rules`](firestore.rules) 의 `adminEmails()` 목록과 **동일하게** 유지
2. **Firestore > 규칙** 탭에 [`firestore.rules`](firestore.rules) 붙여넣고 게시
   - 댓글 경로: `posts/{slug}/comments/{commentId}` (slug = 정적 글 파일명)
3. **Authentication > Google** 로그인 사용 설정, **승인된 도메인**에 배포 도메인 추가
   (`purehero.github.io`, 로컬 테스트 시 `localhost`)

> 글 목록/본문은 더 이상 Firestore 를 읽지 않으므로 posts 문서·복합 색인·Storage 규칙은 필요 없습니다.

## 기존 글 이전 (1회)

Firestore 에 남아 있던 기존 글을 `posts/*.md` 로 옮기려면 [`tools/MIGRATION.md`](tools/MIGRATION.md)
를 따르세요. 브라우저 콘솔에서 글을 내보내고 `import_posts.py` 로 변환합니다.

## 테마 (= 전체 템플릿)

헤더의 **테마 선택기**로 7가지 템플릿을 즉시 전환합니다. 테마는 색만 바꾸는 것이
아니라 **헤더 배치·히어로 형태·목록 컬럼·사이드바 유무·컨테이너 폭**까지 바꿉니다.
선택은 `localStorage`에 저장됩니다.

| 테마 | 헤더 | 히어로 | 목록 | 사이드바 |
|------|------|--------|------|----------|
| `mono` 클린 리스트 (기본) | 인라인 | 가로 고정글 | 왼쪽썸네일 리스트 | 우측 |
| `paper` 따뜻한 매거진 | 중앙 | 대형 스크림 | 2단 그리드 | 우측 |
| `classic` 블루 그리드 | 인라인 | 대형 스크림 | 2단 그리드 | 우측 |
| `magazine` 뉴스 매거진 | 중앙 | 피처row(1+2) | 3단 그리드 | 없음 |
| `editorial` 에디토리얼 | 중앙 | 없음 | 단일 스택 | 없음 |
| `midnight` 미드나잇 (다크) | 인라인 | 대형 스크림 | 2단 그리드 | 우측 |
| `carbon` 카본 (다크) | 인라인 | 피처row(1+2) | 3단 그리드 | 없음 |

- **팔레트/폰트**: [`style.css`](style.css) 의 `:root[data-theme="..."]` 블록
- **레이아웃**: [`common.js`](common.js) 의 `THEMES[].layout`
- **렌더러**: [`templates.js`](templates.js) 가 히어로·카드·목록 HTML 생성
- [`preview.html`](preview.html) 은 샘플 글로 모든 테마를 확인하는 로컬 전용 페이지(Firebase 불필요)

## 기술 참고

- 빌드: Python + `markdown-it-py`(GFM) + `pyyaml`
- 클라이언트: Firebase JS SDK v10.12.2(댓글/인증), `highlight.js`(코드 하이라이트) — 모두 CDN ESM

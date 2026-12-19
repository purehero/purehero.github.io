# purehero.github.io

[블로그 글 작성과 Pages 배포](blog/README.md) · [빌드 및 배포 워크플로](.github/workflows/pages.yml)

## 개인정보처리방침 열람

메인 하단의 **관리자**에서 블로그 관리자 Google 계정으로 로그인한다. 이미 로그인한 경우
블로그 상단의 **관리자**에서도 같은 화면으로 이동한다. 앱 이름이나 패키지명으로 검색하고
원문 열람, 새 탭 열기, 공개 주소 복사를 할 수 있다. 편집이나 삭제 기능은 없다.

- Pages 빌드는 `doc/privacy/<패키지명>/index.html`에서 앱 이름, 패키지명, 언어만 추출해
  `site/admin/public-policies.json`을 생성한다. 이 목록 파일과 기존 방침 URL은 공개된다.
  데이터 삭제 안내, 가이드, 업무 보고서는 목록에서 제외한다.
- [로컬 빌드](blog/README.md#로컬에서-같은-검사-실행) 후 Google 로그인은 Firebase 승인 도메인인
  [localhost의 관리자 화면](http://localhost:8080/site/admin/)에서 확인한다.
- 비공개 원문은 공개 저장소에 올리지 않는다. 별도로 비공개 방침을 운영한다면
  [Firestore 규칙](blog/firestore.rules)을 해당 Firebase 프로젝트에 적용해야 한다.
  Pages 배포는 이 규칙을 변경하지 않는다. `privatePrivacyPolicies/<패키지명>`에서
  관리자가 읽을 수 있는 문서가 있을 때만 비공개 탭을 표시한다. 필드는 앱 이름 `name`과
  일반 텍스트 원문 `ko`, `en` 중 한 가지 이상이다. 공개 HTML을 Firebase로 복사하지 않는다.

로그인 버튼에는 [Google 공식 브랜드 자료](https://developers.google.com/identity/branding-guidelines)의 아이콘을 사용한다.

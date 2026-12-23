// 첫 화면을 그리기 전에 사용자가 직접 고른 테마만 복원한다.
(() => {
  const root = document.documentElement;
  root.dataset.theme = "magazine";
  try {
    const choice = localStorage.getItem("blog-theme-choice");
    // 이전 버전은 첫 방문에도 기본값 mono를 저장했다.
    const legacy = localStorage.getItem("blog-theme");
    if (choice) root.dataset.theme = choice;
    else if (legacy && legacy !== "mono") root.dataset.theme = legacy;
  } catch { /* 저장소를 쓸 수 없으면 기본 테마를 유지한다. */ }
})();

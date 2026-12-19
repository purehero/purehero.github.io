// 블로그와 관리자 화면이 같은 Firebase 로그인 상태를 사용한다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig, ADMIN_EMAILS } from "./firebase-config.js";

export const auth = getAuth(initializeApp(firebaseConfig));

// 메뉴의 표시 여부만 결정한다. 비공개 문서 접근은 Firestore 규칙에서 검사한다.
export function isAdmin(user) {
  return user?.emailVerified === true && ADMIN_EMAILS.includes((user.email || "").toLowerCase())
    && user.providerData.some(provider => provider.providerId === "google.com");
}

export function login() {
  return signInWithPopup(auth, new GoogleAuthProvider());
}
export function logout() {
  return signOut(auth);
}
export function onUser(cb) {
  return onAuthStateChanged(auth, cb);
}

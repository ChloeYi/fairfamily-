import { initializeApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  GoogleAuthProvider,
} from "firebase/auth";
import { initializeFirestore, getFirestore } from "firebase/firestore";
import { Capacitor } from "@capacitor/core";

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

// 🛠️ iOS(Capacitor WKWebView) 시뮬레이터에서 Firebase Auth가 기본 persistence
// 감지 로직에서 멈추는 문제를 피하려고 네이티브에서는 inMemoryPersistence를 쓴다.
export const auth = Capacitor.isNativePlatform()
  ? initializeAuth(app, { persistence: inMemoryPersistence })
  : getAuth(app);

// 🛠️ Firestore의 기본 WebChannel(gRPC streaming) 연결이 이 시뮬레이터의 네트워크
// 환경에서 응답 없이 멈추는 문제가 있어 네이티브에서는 long-polling으로 강제 전환한다.
// 웹(fairfamily.site)은 기존 기본 동작 그대로 둔다 — 이미 정상 작동 중.
export const db = Capacitor.isNativePlatform()
  ? initializeFirestore(app, { experimentalForceLongPolling: true })
  : getFirestore(app);

export const googleProvider = new GoogleAuthProvider();

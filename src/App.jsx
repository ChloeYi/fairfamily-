import { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { setDataUid } from "./lib/family";
import { doc, getDoc, updateDoc, collection, getDocs } from "firebase/firestore";
import { auth, db } from "./firebase";
import { LanguageProvider, useLanguage } from "./hooks/useLanguage";
import { seedMarketingData } from "./seedMarketingData";
import LoginScreen from "./screens/LoginScreen";
import DashboardScreen from "./screens/DashboardScreen";
import HomeScreen from "./screens/HomeScreen";
import FirstChildScreen from "./screens/FirstChildScreen";
import KidsScreen from "./screens/KidsScreen";
import ChildRoomScreen from "./screens/ChildRoomScreen";
import PhotoLogScreen from "./screens/PhotoLogScreen";
import LogEditScreen from "./screens/LogEditScreen";
import SettingsScreen from "./screens/SettingsScreen";
import AIAdviceScreen from "./screens/AIAdviceScreen";
import FAQBot from "./components/FAQBot";
import FeedbackButton from "./components/FeedbackButton";
import AdminScreen from "./screens/AdminScreen";

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Nanum+Pen+Script&family=Nanum+Gothic:wght@400;700;800&family=DM+Sans:wght@300;400;500;600&display=swap');

  * { margin: 0; padding: 0; box-sizing: border-box; }

  @keyframes logoIn {
    0%   { transform: scale(0.2); opacity: 0; }
    60%  { transform: scale(1.15); opacity: 1; }
    80%  { transform: scale(0.92); }
    100% { transform: scale(1); opacity: 1; }
  }
  @keyframes logoBurst {
    0%   { transform: scale(1); opacity: 1; }
    100% { transform: scale(20); opacity: 0; }
  }
  @keyframes slideUp {
    0%   { transform: translateY(0); }
    100% { transform: translateY(-100%); }
  }
  @keyframes slideDown {
    0%   { transform: translateY(0); }
    100% { transform: translateY(100%); }
  }
  @keyframes fadeUp {
    0%   { opacity: 0; transform: translateY(24px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  @keyframes titleShake {
    0%,100% { transform: translateX(0); }
    15%     { transform: translateX(-7px) rotate(-1deg); }
    30%     { transform: translateX(7px) rotate(1deg); }
    45%     { transform: translateX(-5px); }
    60%     { transform: translateX(5px); }
    75%     { transform: translateX(-2px); }
    90%     { transform: translateX(2px); }
  }
  @keyframes gentlePulse {
    0%, 100% { box-shadow: 0 0 0 0 rgba(255,107,107,0.3); }
    50%       { box-shadow: 0 0 0 12px rgba(255,107,107,0); }
  }
  @keyframes float {
    0%, 100% { transform: translateY(0); }
    50%       { transform: translateY(-8px); }
  }
  @keyframes grain {
    0%, 100% { transform: translate(0, 0); }
    10%       { transform: translate(-2%, -3%); }
    30%       { transform: translate(3%, 2%); }
    50%       { transform: translate(-1%, 4%); }
    70%       { transform: translate(4%, -1%); }
    90%       { transform: translate(-3%, 1%); }
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
  }

`;

function NavIcon({ tab, active }) {
  const color = active ? tab.activeColor : "#9a93ad";
  const size = 26;

  if (tab.id === "dashboard") return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="8" height="8" rx="2.5" fill={color}/>
      <rect x="13" y="3" width="8" height="8" rx="2.5" fill={color} opacity="0.6"/>
      <rect x="3" y="13" width="8" height="8" rx="2.5" fill={color} opacity="0.6"/>
      <rect x="13" y="13" width="8" height="8" rx="2.5" fill={color}/>
    </svg>
  );

  if (tab.id === "kids") return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="8.5" cy="7" r="3" fill={color}/>
      <path d="M2 20v-1a6.5 6.5 0 0113 0v1" stroke={color} strokeWidth="2" strokeLinecap="round"/>
      <circle cx="18" cy="9" r="2.2" fill={color} opacity="0.65"/>
      <path d="M21.5 20v-1a4 4 0 00-3.5-3.97" stroke={color} strokeWidth="2" strokeLinecap="round" opacity="0.65"/>
    </svg>
  );

  if (tab.id === "log") return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <rect x="2" y="7" width="20" height="14" rx="3" stroke={color} strokeWidth="2"/>
      <circle cx="12" cy="14" r="3.5" fill={color}/>
      <path d="M8.5 7l1.3-3h4.4l1.3 3" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="18.5" cy="10" r="1" fill={color}/>
    </svg>
  );

  if (tab.id === "ai") return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 2l2.2 6.6L21 10l-6.8 2-2.2 6.6L9.8 12 3 10l6.8-2L12 2z" fill={color}/>
      <path d="M19.5 15.5l1 3 2 .5-2 1-1 2.5-1-2-2-1 2-.5 1-3.5z" fill={color} opacity="0.55"/>
    </svg>
  );

  return null;
}

function LangToggle() {
  const { t, toggle } = useLanguage();
  return (
    <button
      onClick={toggle}
      style={{
        position: "fixed", top: 18, right: 18, zIndex: 200,
        background: "rgba(255,250,244,0.92)",
        border: "1px solid #efe4da",
        borderRadius: 12, padding: "7px 12px",
        color: "#6f6786", fontSize: 13, cursor: "pointer",
        fontFamily: "'DM Sans', sans-serif", fontWeight: 600,
        transition: "all 0.2s",
      }}
    >
      {t.lang.flag} {t.lang.code}
    </button>
  );
}

function BottomNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useLanguage();

  const tabs = [
    { id: "dashboard", path: "/dashboard", label: t.nav.dashboard, activeColor: "#D9567F" },
    { id: "kids",      path: "/kids",      label: t.nav.kids,      activeColor: "#D9567F" },
    { id: "log",       path: "/photo-log", label: t.nav.log,       activeColor: "#D9567F" },
    { id: "ai",        path: "/ai-advice", label: t.nav.aiTips,    activeColor: "#8C86E6" },
  ];

  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0,
      background: "#fffaf4",
      borderTop: "1px solid #efe4da",
      boxShadow: "0 -4px 20px rgba(120,90,70,0.06)",
      display: "flex", padding: "10px 0 18px",
      zIndex: 50,
    }}>
      {tabs.map(tab => {
        const active = pathname === tab.path;
        return (
          <button key={tab.path} data-tour={`nav-${tab.id}`} onClick={() => navigate(tab.path)} style={{
            flex: 1, padding: "4px 4px 6px",
            background: "none", border: "none", cursor: "pointer",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 5,
            transition: "all 0.25s",
          }}>
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              height: 36, padding: active ? "0 22px" : "0 12px",
              borderRadius: 18,
              background: active ? `${tab.activeColor}24` : "transparent",
              boxShadow: active ? `0 6px 16px ${tab.activeColor}33` : "none",
              transform: active ? "translateY(-1px)" : "none",
              transition: "all 0.28s cubic-bezier(0.34,1.56,0.64,1)",
            }}>
              <NavIcon tab={tab} active={active} />
            </div>
            <span style={{
              fontSize: 13, fontWeight: active ? 700 : 600, letterSpacing: 0.2,
              color: active ? tab.activeColor : "#9a93ad",
              fontFamily: "'DM Sans', sans-serif",
              transition: "color 0.25s",
            }}>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function AppChrome({ user, onboardingDone }) {
  const { pathname } = useLocation();
  const onAuthPage = pathname === "/login";
  const onSettings = pathname === "/settings";
  return (
    <>
      {(onAuthPage || onSettings) && <LangToggle />}
      {onSettings && <FAQBot />}
      {onSettings && user && onboardingDone && <FeedbackButton />}
    </>
  );
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [onboardingDone, setOnboardingDone] = useState(false);

  useEffect(() => {
    localStorage.setItem("marketingDataSeeded", "true");
  }, []);

  // 🛠️ 파이어베이스 인증 리스너로 통합하여 안전하게 처리하는 부분
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const uid = firebaseUser.uid;
        
        // 1. 온보딩 상태 확인 + 공동육아(가족 공유) 데이터 소유자 확인
        const snap = await getDoc(doc(db, "users", uid));
        const profile = snap.exists() ? snap.data() : {};
        // 파트너의 가족에 참여했다면 dataUid가 파트너(소유자) uid를 가리킴
        const ownerUid = profile.dataUid && profile.dataUid !== uid ? profile.dataUid : uid;
        setDataUid(ownerUid);
        // 참여한 사람은 소유자의 아이를 그대로 보므로 온보딩을 건너뜀
        let done = ownerUid !== uid || profile.onboardingComplete === true;
        if (!done) {
          // Existing accounts that already have a child skip the first-child step.
          try {
            const kids = await getDocs(collection(db, "users", ownerUid, "children"));
            if (!kids.empty) {
              done = true;
              updateDoc(doc(db, "users", uid), { onboardingComplete: true }).catch(() => {});
            }
          } catch (e) { /* ignore */ }
        }
        setOnboardingDone(done);
        setUser(firebaseUser);

        // 2. 안전한 노란색 컬러 마이그레이션 실행
        if (!localStorage.getItem("yellowColorsMigrated")) {
          try {
            const OLD_YELLOWS = ["#F59E0B", "#FFE66D", "#D97706", "#FF9F43", "#EAB308", "#FCD34D", "#FDE68A"];
            const childSnap = await getDocs(collection(db, "users", uid, "children"));
            
            // 안전한 동기식 처리를 위해 for...of 루프 사용
            for (const d of childSnap.docs) {
              if (OLD_YELLOWS.includes(d.data().color)) {
                await updateDoc(doc(db, "users", uid, "children", d.id), { color: "#3B82F6" });
              }
            }
            localStorage.setItem("yellowColorsMigrated", "true");
          } catch (migrateError) {
            console.error("컬러 마이그레이션 실패:", migrateError);
          }
        }
      } else {
        setDataUid(null);
        setUser(null);
        setOnboardingDone(false);
      }
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  const handleOnboardingDone = async () => {
    if (user) {
      await updateDoc(doc(db, "users", user.uid), { onboardingComplete: true });
    }
    setOnboardingDone(true);
  };

  // Show spinner while Firebase resolves auth
  if (authLoading) {
    return (
      <LanguageProvider>
        <style>{css}</style>
        <div style={{
          position: "fixed", inset: 0,
          background: "#fbf4ec",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: "50%",
            border: "2px solid #efe4da",
            borderTopColor: "#e8648f",
            animation: "spin 0.8s linear infinite",
          }} />
        </div>
      </LanguageProvider>
    );
  }

  return (
    <LanguageProvider>
      <BrowserRouter basename={process.env.PUBLIC_URL || undefined}>
        <style>{css}</style>
        <AppChrome user={user} onboardingDone={onboardingDone} />
        <Routes>
          <Route path="/" element={<Navigate to={user ? (onboardingDone ? "/dashboard" : "/start") : "/login"} replace />} />

          {/* Old intro / onboarding screens are retired: send everyone straight to the start. */}
          <Route path="/welcome" element={<Navigate to="/" replace />} />
          <Route path="/welcome2" element={<Navigate to="/" replace />} />
          <Route path="/welcome3" element={<Navigate to="/" replace />} />
          <Route path="/onboarding" element={<Navigate to="/" replace />} />

          <Route path="/login" element={
            user && onboardingDone ? <Navigate to="/dashboard" replace />
            : user && !onboardingDone ? <Navigate to="/start" replace />
            : <LoginScreen />
          } />
          <Route path="/start" element={
            !user ? <Navigate to="/login" replace />
            : onboardingDone ? <Navigate to="/dashboard" replace />
            : <FirstChildScreen onDone={handleOnboardingDone} />
          } />

          <Route path="/dashboard" element={
            !user ? <Navigate to="/login" replace />
            : !onboardingDone ? <Navigate to="/start" replace />
            : <><HomeScreen /><BottomNav /></>
          } />
          <Route path="/compare" element={
            !user ? <Navigate to="/login" replace />
            : <><DashboardScreen /><BottomNav /></>
          } />
          <Route path="/kids" element={
            !user ? <Navigate to="/login" replace />
            : <><KidsScreen /><BottomNav /></>
          } />
          <Route path="/child/:id" element={
            !user ? <Navigate to="/login" replace />
            : <ChildRoomScreen />
          } />
          <Route path="/child/:childId/log/:logId" element={
            !user ? <Navigate to="/login" replace />
            : <LogEditScreen />
          } />
          <Route path="/photo-log" element={
            !user ? <Navigate to="/login" replace />
            : <><PhotoLogScreen /><BottomNav /></>
          } />
          <Route path="/ai-advice" element={
            !user ? <Navigate to="/login" replace />
            : <><AIAdviceScreen /><BottomNav /></>
          } />
          <Route path="/settings" element={
            !user ? <Navigate to="/login" replace />
            : <SettingsScreen />
          } />

          <Route path="/admin" element={
            !user ? <Navigate to="/login" replace />
            : <AdminScreen />
          } />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  );
}
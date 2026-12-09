import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { useSession, exchangeOtt } from "./lib/auth-client";
import Login from "./components/Auth/Login";
import Register from "./components/Auth/Register";
import ForgotPassword from "./components/Auth/ForgotPassword";
import ResetPassword from "./components/Auth/ResetPassword";
import VerifyEmail from "./components/Auth/VerifyEmail";
import AccountSettings from "./components/Auth/AccountSettings";
import WhiteboardHome from "./components/Whiteboard/WhiteboardHome";
import AdminLayout, { AdminRoute } from "./components/Admin/AdminLayout";
import AdminStats from "./components/Admin/AdminStats";
import AdminUsers from "./components/Admin/AdminUsers";
import AdminBoards from "./components/Admin/AdminBoards";
import AdminLive from "./components/Admin/AdminLive";
import Toaster from "./components/ui/Toast";
import { ThemeProvider } from "./theme/ThemeContext";

const WhiteboardEditor = lazy(() =>
  import("./components/Whiteboard/WhiteboardEditor")
);

// The full-screen study route (slice #9, D22/story 41): flashcards + mock exam over a
// board's cards open in their own full view, not a cramped side tab. Lazy like the
// editor so the study bundle doesn't load until the user studies.
const StudyRoute = lazy(() => import("./components/Whiteboard/StudyRoute"));

function EditorFallback() {
  return (
    <div className="flex h-screen w-screen items-center justify-center text-[var(--surface-muted)]">
      Loading whiteboard…
    </div>
  );
}

function OttExchange({ children }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ott = params.get("ott");
    if (!ott) { setDone(true); return; }
    // Remove ott from URL immediately so it isn't bookmarked or leaked.
    params.delete("ott");
    const clean = window.location.pathname + (params.size ? "?" + params : "");
    window.history.replaceState(null, "", clean);
    exchangeOtt(ott).finally(() => setDone(true));
  }, []);
  if (!done) return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[var(--surface-bg)] text-[var(--surface-muted)]">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-current border-t-transparent" />
      <p className="text-sm">Signing in…</p>
    </div>
  );
  return children;
}

function Protected({ children }) {
  const { data: session, isPending } = useSession();
  if (isPending) return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[var(--surface-bg)] text-[var(--surface-muted)]">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-current border-t-transparent" />
      <p className="text-sm">Connecting…</p>
    </div>
  );
  if (!session) {
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
    return <Navigate to={`/login?returnTo=${returnTo}`} />;
  }
  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <Router>
      <OttExchange>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot" element={<ForgotPassword />} />
          <Route path="/reset" element={<ResetPassword />} />
          <Route path="/verify" element={<VerifyEmail />} />
          <Route
            path="/whiteboards"
            element={<Protected><WhiteboardHome /></Protected>}
          />
          <Route
            path="/account"
            element={<Protected><AccountSettings /></Protected>}
          />
          {/* Whiteboard editor is publicly accessible — guests can join via link.
              Auth is enforced at the socket level based on shareAccess setting. */}
          <Route
            path="/whiteboard/:id"
            element={
              <Suspense fallback={<EditorFallback />}>
                <WhiteboardEditor />
              </Suspense>
            }
          />
          {/* Full-screen study route (D22/story 41): flashcards + mock exam in their
              own view. Public like the editor — access is enforced at the API level. */}
          <Route
            path="/whiteboard/:id/study"
            element={
              <Suspense fallback={<EditorFallback />}>
                <StudyRoute />
              </Suspense>
            }
          />
          {/* Admin panel */}
          <Route
            path="/admin"
            element={<AdminRoute><AdminLayout /></AdminRoute>}
          >
            <Route index element={<Navigate to="/admin/stats" />} />
            <Route path="stats" element={<AdminStats />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="boards" element={<AdminBoards />} />
            <Route path="live" element={<AdminLive />} />
          </Route>
          <Route path="*" element={<Navigate to="/whiteboards" />} />
        </Routes>
      </OttExchange>
      </Router>
      {/* The one place toasts appear, for every screen (slice 40). */}
      <Toaster />
    </ThemeProvider>
  );
}

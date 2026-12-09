import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { authClient } from "../../lib/auth-client";
import { API_BASE } from "../../api/config";
import AuthLayout from "./AuthLayout";
import Button from "../ui/Button";
import { FIELD } from "../ui/styles";
import { GoogleButton as GoogleButtonView, OrDivider, Notice, TextLink } from "./authUi";

function GoogleButton({ label, returnTo = "/whiteboards" }) {
  const handleGoogle = () => {
    const callbackURL = returnTo.startsWith("http")
      ? returnTo
      : `${window.location.origin}${returnTo}`;
    const errorCallbackURL = `${window.location.origin}/login?returnTo=${encodeURIComponent(returnTo)}`;
    // Navigate directly to the server's OAuth shim — first-party navigation so
    // the state cookie is set on onrender.com and survives the Google callback.
    const params = new URLSearchParams({ callbackURL, errorCallbackURL });
    window.location.assign(`${API_BASE}/api/oauth/google?${params}`);
  };
  return <GoogleButtonView label={label} onClick={handleGoogle} />;
}

const OAUTH_ERRORS = {
  unable_to_link_account: "This email is already registered with a password. Please sign in with your password instead.",
  account_already_linked_to_different_user: "This Google account is already linked to a different account.",
};

export default function Login() {
  const [searchParams] = useSearchParams();
  const raw = searchParams.get("returnTo") || "/whiteboards";
  const returnTo = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/whiteboards";
  const oauthError = searchParams.get("error");
  const oauthErrorMsg = oauthError ? (OAUTH_ERRORS[oauthError] ?? "Google sign-in failed. Please try again.") : null;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showWakeNotice, setShowWakeNotice] = useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setShowWakeNotice(true), 4000);
    return () => clearTimeout(t);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error: err } = await authClient.signIn.email({ email, password });
    if (err) {
      setError(err.message || "Login failed");
      setLoading(false);
    } else {
      window.location.assign(returnTo);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to Whitebored"
      footer={
        <>
          Don&apos;t have an account?{" "}
          <TextLink to="/register">Register</TextLink>
        </>
      }
    >
      <div className="space-y-3">
        <Notice kind="error">{oauthErrorMsg}</Notice>
        <GoogleButton label="Continue with Google" returnTo={returnTo} />
        <OrDivider />
        {showWakeNotice && (
          <p className="text-center text-xs text-[var(--surface-muted)]">
            Server may be waking up — first load can take ~30s
          </p>
        )}
      </div>
      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <input
          aria-label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          required
          className={FIELD}
        />
        <input
          aria-label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          required
          className={FIELD}
        />
        <Notice kind="error">{error}</Notice>
        <div className="text-right">
          <TextLink to="/forgot" className="text-xs font-medium">
            Forgot password?
          </TextLink>
        </div>
        <Button type="submit" variant="primary" loading={loading} className="w-full">
          Login
        </Button>
      </form>
    </AuthLayout>
  );
}

import React, { useState } from "react";
import { authClient } from "../../lib/auth-client";
import AuthLayout from "./AuthLayout";
import Button from "../ui/Button";
import { FIELD } from "../ui/styles";
import { GoogleButton as GoogleButtonView, OrDivider, Notice, TextLink } from "./authUi";

function GoogleButton() {
  const handleGoogle = async () => {
    await authClient.signIn.social({
      provider: "google",
      callbackURL: `${window.location.origin}/whiteboards`,
      errorCallbackURL: `${window.location.origin}/login`,
    });
  };
  return <GoogleButtonView label="Sign up with Google" onClick={handleGoogle} />;
}

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Password must be at least 8 characters");
    if (password !== confirm) return setError("Passwords do not match");

    setLoading(true);
    const { error: err } = await authClient.signUp.email({ email, password, name });
    if (err) {
      setError(err.message || "Registration failed");
      setLoading(false);
    } else {
      window.location.assign("/whiteboards");
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start drawing together in seconds"
      footer={
        <>
          Already have an account?{" "}
          <TextLink to="/login">Login</TextLink>
        </>
      }
    >
      <div className="space-y-3">
        <GoogleButton />
        <OrDivider />
      </div>
      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <input
          aria-label="Username"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Username"
          required
          className={FIELD}
        />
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
          placeholder="Password (min 8 characters)"
          required
          className={FIELD}
        />
        <input
          aria-label="Confirm password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Confirm password"
          required
          className={FIELD}
        />
        <Notice kind="error">{error}</Notice>
        <Button type="submit" variant="primary" loading={loading} className="w-full">
          Register
        </Button>
      </form>
    </AuthLayout>
  );
}

import React, { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { authClient } from "../../lib/auth-client";
import AuthLayout from "./AuthLayout";
import Button from "../ui/Button";
import { FIELD } from "../ui/styles";
import { Notice, TextLink } from "./authUi";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const invalidLink = !token;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Password must be at least 8 characters");
    if (password !== confirm) return setError("Passwords do not match");

    setLoading(true);
    const { error: err } = await authClient.resetPassword({ newPassword: password, token });
    if (err) {
      setError(err.message || "Could not reset password");
      setLoading(false);
    } else {
      setDone(true);
      setTimeout(() => navigate("/login"), 1500);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Enter and confirm your new password"
      footer={
        <TextLink to="/login">Back to login</TextLink>
      }
    >
      {invalidLink ? (
        <Notice kind="error">
          This reset link is missing information. Request a new one from the login page.
        </Notice>
      ) : done ? (
        <Notice>Password updated. Redirecting to login…</Notice>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            aria-label="New password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="New password (min 8 characters)"
            required
            className={FIELD}
          />
          <input
            aria-label="Confirm new password"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Confirm new password"
            required
            className={FIELD}
          />
          <Notice kind="error">{error}</Notice>
          <Button type="submit" variant="primary" loading={loading} className="w-full">
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

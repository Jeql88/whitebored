import React, { useState } from "react";
import { authClient } from "../../lib/auth-client";
import AuthLayout from "./AuthLayout";
import Button from "../ui/Button";
import { FIELD } from "../ui/styles";
import { Notice, TextLink } from "./authUi";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    await authClient.forgetPassword({
      email,
      redirectTo: `${window.location.origin}/reset`,
    }).catch(() => {});
    // Always show success — don't reveal whether email exists.
    setSent(true);
    setLoading(false);
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="We'll email you a link to set a new password"
      footer={
        <TextLink to="/login">Back to login</TextLink>
      }
    >
      {sent ? (
        <Notice>
          If an account exists for <strong>{email}</strong>, a reset link is on its
          way. Check your inbox (and spam).
        </Notice>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            aria-label="Your account email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Your account email"
            required
            className={FIELD}
          />
          <Button type="submit" variant="primary" loading={loading} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

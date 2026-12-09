import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { authClient, useSession } from "../../lib/auth-client";
import ThemeToggle from "../ThemeToggle";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { FIELD } from "../ui/styles";
import { Notice } from "./authUi";

export default function AccountSettings() {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const user = session?.user;

  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwMsg, setPwMsg] = useState({});

  const savePassword = async (e) => {
    e.preventDefault();
    setPwMsg({});
    if (pw.next.length < 8) return setPwMsg({ error: "New password must be at least 8 characters" });
    if (pw.next !== pw.confirm) return setPwMsg({ error: "New passwords do not match" });
    const { error } = await authClient.changePassword({
      currentPassword: pw.current,
      newPassword: pw.next,
      revokeOtherSessions: false,
    });
    if (error) {
      setPwMsg({ error: error.message || "Failed" });
    } else {
      setPwMsg({ ok: "Password changed" });
      setPw({ current: "", next: "", confirm: "" });
    }
  };

  return (
    <div className="min-h-screen bg-[var(--surface-bg)]">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-6 py-3">
        <div className="flex items-center gap-2">
          <IconButton label="Back to your boards" onClick={() => navigate("/whiteboards")}>
            <ArrowLeft size={18} />
          </IconButton>
          <h1 className="text-lg font-bold text-[var(--surface-text)]">Account settings</h1>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-md space-y-6 px-6 py-8">
        <section className="rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-6">
          <p className="mb-1 text-sm text-[var(--surface-muted)]">
            Signed in as <strong className="text-[var(--surface-text)]">{user?.name || user?.email}</strong>
          </p>
          <p className="text-sm text-[var(--surface-muted)]">{user?.email}</p>
        </section>

        <section className="rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-6">
          <form onSubmit={savePassword} className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--surface-text)]">Change password</h2>
            <input
              aria-label="Current password"
              type="password"
              value={pw.current}
              onChange={(e) => setPw({ ...pw, current: e.target.value })}
              placeholder="Current password"
              className={FIELD}
            />
            <input
              aria-label="New password"
              type="password"
              value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })}
              placeholder="New password (min 8 characters)"
              className={FIELD}
            />
            <input
              aria-label="Confirm new password"
              type="password"
              value={pw.confirm}
              onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
              placeholder="Confirm new password"
              className={FIELD}
            />
            <Notice kind="error">{pwMsg.error}</Notice>
            <Notice kind="ok">{pwMsg.ok}</Notice>
            <Button type="submit" variant="primary">
              Update password
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}

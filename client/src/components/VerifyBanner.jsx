import { useSession, authClient } from "../lib/auth-client";
import { MailWarning, X } from "lucide-react";
import { useState } from "react";
import IconButton from "./ui/IconButton";
import TextButton from "./ui/TextButton";

export default function VerifyBanner() {
  const { data: session } = useSession();
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem("verifyBannerDismissed") === "1"
  );
  const [resent, setResent] = useState(false);

  if (dismissed || !session?.user) return null;
  if (session.user.emailVerified) return null;

  const dismiss = () => {
    sessionStorage.setItem("verifyBannerDismissed", "1");
    setDismissed(true);
  };

  const resend = async () => {
    await authClient.sendVerificationEmail({
      email: session.user.email,
      callbackURL: "/whiteboards",
    }).catch(() => {});
    setResent(true);
  };

  return (
    <div className="flex items-center gap-3 border-b border-amber-300/60 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <MailWarning size={16} className="shrink-0" />
      <span className="flex-1">
        {resent ? (
          <>Verification email re-sent to <strong>{session.user.email}</strong>. Check your inbox.</>
        ) : (
          <>Please verify your email (<strong>{session.user.email}</strong>) to secure your account.</>
        )}
      </span>
      {!resent && (
        <TextButton tone="inherit" onClick={resend}>
          Resend email
        </TextButton>
      )}
      <IconButton
        label="Dismiss"
        size="sm"
        onClick={dismiss}
        className="text-amber-900! hover:bg-amber-100! dark:text-amber-200! dark:hover:bg-amber-500/20!"
      >
        <X size={15} />
      </IconButton>
    </div>
  );
}

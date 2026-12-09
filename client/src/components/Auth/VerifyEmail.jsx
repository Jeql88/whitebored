import React from "react";
import { useSession } from "../../lib/auth-client";
import AuthLayout from "./AuthLayout";
import { Notice, TextLink } from "./authUi";

export default function VerifyEmail() {
  const { data: session } = useSession();
  const loggedIn = !!session?.user;

  return (
    <AuthLayout
      title="Email verification"
      subtitle="Account email"
      footer={
        loggedIn ? (
          <TextLink to="/whiteboards">Go to your boards</TextLink>
        ) : (
          <TextLink to="/login">Continue to login</TextLink>
        )
      }
    >
      <Notice>✓ Your email has been verified. You&apos;re all set!</Notice>
    </AuthLayout>
  );
}

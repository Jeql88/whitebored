// Sign-in, register, reset and account pages on the shared controls (overhaul
// slice 44). Behaviour is unchanged; these pin it while the controls change:
// named fields, a busy submit button, errors announced, the back button named.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
const auth = {
  signInEmail: vi.fn(),
  signUpEmail: vi.fn(),
  forgetPassword: vi.fn(async () => ({})),
  resetPassword: vi.fn(),
  changePassword: vi.fn(async () => ({})),
};

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));
vi.mock("../../lib/auth-client", () => ({
  useSession: () => ({ data: { user: { name: "Ada", email: "ada@example.com" } } }),
  authClient: {
    signIn: { email: (...a) => auth.signInEmail(...a), social: vi.fn() },
    signUp: { email: (...a) => auth.signUpEmail(...a) },
    forgetPassword: (...a) => auth.forgetPassword(...a),
    resetPassword: (...a) => auth.resetPassword(...a),
    changePassword: (...a) => auth.changePassword(...a),
  },
}));

import Login from "./Login";
import Register from "./Register";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import AccountSettings from "./AccountSettings";

const at = (ui, path = "/") => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

beforeEach(() => {
  navigate.mockClear();
  Object.values(auth).forEach((f) => f.mockClear());
});

describe("Login", () => {
  it("has named fields and a busy Login button while signing in", async () => {
    let finish;
    auth.signInEmail.mockImplementation(() => new Promise((r) => { finish = r; }));
    at(<Login />, "/login");
    expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "hunter22");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(auth.signInEmail).toHaveBeenCalledWith({ email: "ada@example.com", password: "hunter22" });
    const button = screen.getByRole("button", { name: "Login" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    finish({ error: { message: "Invalid email or password" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
    expect(screen.getByRole("button", { name: "Login" })).not.toBeDisabled();
  });

  it("announces a Google sign-in error from the URL", () => {
    at(<Login />, "/login?error=unable_to_link_account");
    expect(screen.getByRole("alert")).toHaveTextContent(/already registered with a password/i);
  });
});

describe("Register", () => {
  it("checks the passwords match before calling the server", async () => {
    at(<Register />, "/register");
    await userEvent.type(screen.getByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "hunter2222");
    await userEvent.type(screen.getByLabelText("Confirm password"), "hunter3333");
    await userEvent.click(screen.getByRole("button", { name: "Register" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Passwords do not match");
    expect(auth.signUpEmail).not.toHaveBeenCalled();
  });
});

describe("ForgotPassword", () => {
  it("sends the link and confirms without saying whether the account exists", async () => {
    at(<ForgotPassword />, "/forgot");
    await userEvent.type(screen.getByLabelText("Your account email"), "ada@example.com");
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(auth.forgetPassword).toHaveBeenCalled();
    expect(await screen.findByText(/if an account exists/i)).toBeInTheDocument();
  });
});

describe("ResetPassword", () => {
  it("says the link is broken when it has no token", () => {
    at(<ResetPassword />, "/reset");
    expect(screen.getByRole("alert")).toHaveTextContent(/missing information/i);
  });
});

describe("AccountSettings", () => {
  it("goes back to the boards from a named icon button", async () => {
    at(<AccountSettings />, "/account");
    await userEvent.click(screen.getByRole("button", { name: "Back to your boards" }));
    expect(navigate).toHaveBeenCalledWith("/whiteboards");
    expect(document.querySelector("[title]")).toBeNull();
  });

  it("refuses a short new password, then changes it", async () => {
    at(<AccountSettings />, "/account");
    await userEvent.type(screen.getByLabelText("Current password"), "old-password");
    await userEvent.type(screen.getByLabelText("New password"), "short");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 8 characters/i);

    await userEvent.type(screen.getByLabelText("New password"), "-and-longer");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "-and-longer");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(auth.changePassword).toHaveBeenCalledWith({
      currentPassword: "old-password",
      newPassword: "short-and-longer",
      revokeOtherSessions: false,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Password changed");
  });
});

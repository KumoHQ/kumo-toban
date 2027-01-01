import { signInProblem } from "@kumo-toban/backend/convex/lib/signInProblem";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { getAuthClient } from "@/lib/auth-client";

import { SignInScreen } from "./sign-in-screen";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/server", () => ({ canChooseServer: false }));
jest.mock("@/lib/auth-client", () => {
  const client = { emailOtp: { sendVerificationOtp: jest.fn() }, signIn: { emailOtp: jest.fn() } };
  return { getAuthClient: () => client };
});
const authClient = getAuthClient();
const send = jest.mocked(authClient.emailOtp.sendVerificationOtp);
const signIn = jest.mocked(authClient.signIn.emailOtp);
beforeEach(() => {
  jest.clearAllMocks();
  send.mockResolvedValue({ data: { success: true }, error: null } as never);
});

async function askForCode() {
  await render(<SignInScreen />);
  await fireEvent.changeText(screen.getByLabelText("Email"), " me@test.dev ");
  await fireEvent.press(screen.getByRole("button", { name: "Email me a code" }));
}

test("email, then the emailed code, sent once its six digits are in; a wrong one is cleared", async () => {
  signIn.mockResolvedValue({ data: null, error: { code: "INVALID_OTP", message: "Invalid OTP" } } as never);
  await render(<SignInScreen />);
  await fireEvent(screen.getByLabelText("Email"), "submitEditing");
  expect(send).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Email me a code" })).toBeDisabled();

  await askForCode();
  expect(send).toHaveBeenCalledWith({ email: "me@test.dev", type: "sign-in" });
  expect(screen.getByText("We sent a six-digit code to me@test.dev. It works for 5 minutes.")).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText("Code"), "12 34 5");
  expect(signIn).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Code"), "12 34 56");
  expect(signIn).toHaveBeenCalledTimes(1);
  expect(signIn).toHaveBeenCalledWith({ email: "me@test.dev", otp: "123456" });
  expect(screen.getByRole("alert")).toHaveTextContent(signInProblem({ code: "INVALID_OTP" }));
  expect(screen.getByLabelText("Code")).toHaveDisplayValue("");
});

test("a correct code leaves the screen usable, in case the session never reaches Convex", async () => {
  signIn.mockResolvedValue({ data: {}, error: null } as never);
  await askForCode();
  await fireEvent.changeText(screen.getByLabelText("Code"), "123456");
  expect(signIn).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Send a new code" })).toBeEnabled();
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  expect(signIn).toHaveBeenCalledTimes(2);
});

test("a new code, or another email", async () => {
  await askForCode();
  await fireEvent.press(screen.getByRole("button", { name: "Send a new code" }));
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/^We sent a new six-digit code/)).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("button", { name: "Use another email" }));
  expect(screen.getByLabelText("Email")).toHaveDisplayValue(" me@test.dev ");
});

test("says so when Kumo can't be reached, and stays on the email", async () => {
  send.mockRejectedValue(new Error("Network request failed"));
  await askForCode();
  expect(screen.getByRole("alert")).toHaveTextContent("Kumo could not be reached. Check your connection and try again.");
  expect(screen.getByRole("button", { name: "Email me a code" })).toBeEnabled();
});

test("connects before collecting an email and lets the person correct a bad address", async () => {
  const connect = jest.fn();
  const fetch = jest.spyOn(global, "fetch");
  try {
    await render(<SignInScreen onConnect={connect} />);
    expect(screen.queryByLabelText("Email")).toBeNull();
    const address = screen.getByLabelText("Server address");
    const button = screen.getByRole("button", { name: "Connect" });
    await fireEvent.changeText(address, "http://insecure.example");
    await fireEvent.press(button);
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText(/Enter an HTTPS address/)).toBeOnTheScreen();
    await fireEvent.changeText(address, "toban.example");
    fetch.mockResolvedValueOnce({ ok: false } as Response);
    await fireEvent.press(button);
    expect(connect).not.toHaveBeenCalled();
    expect(screen.getByText(/Couldn’t find/)).toBeOnTheScreen();
    const url = "https://toban.example";
    fetch.mockResolvedValueOnce({ ok: true, url, json: async () => ({ ok: true }) } as Response);
    fetch.mockResolvedValueOnce({ ok: true, url, json: async () => ({ status: "success", value: [] }) } as Response);
    await fireEvent.press(button);
    expect(connect).toHaveBeenCalledWith(url);
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Privacy policy" })).toBeOnTheScreen();
    expect(fetch).toHaveBeenCalledWith("https://toban.example/api/auth/phone/ok", expect.anything());
  } finally {
    fetch.mockRestore();
  }
});

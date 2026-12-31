/** What the web and the phone say when a sign-in step fails. No server imports. */

const PROBLEMS: Record<string, string> = {
  INVALID_OTP: "That code is not right. Use the one in the newest email.",
  OTP_EXPIRED: "That code has run out. Send a new one.",
  TOO_MANY_ATTEMPTS: "That was one wrong code too many. Send a new one.",
};

export function signInProblem(error: { code?: string; status?: number; message?: string }) {
  if (error.status === 429) return "That was too many tries. Wait a minute, then try again.";
  return PROBLEMS[error.code ?? ""] ?? error.message ?? "That did not work. Try again.";
}

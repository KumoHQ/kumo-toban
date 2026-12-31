/** Sends Kumo's emails from a mutation. What they say is in emailHtml.ts. */

import { internal } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { resend } from "../auth";
import { type Email, emailFrom } from "./emailHtml";

export async function sendEmail(ctx: MutationCtx, to: string, email: Email): Promise<void> {
  if (process.env.SMTP_URL) await ctx.scheduler.runAfter(0, internal.smtp.send, { to, ...email });
  else await resend.sendEmail(ctx, { from: emailFrom(), to, ...email });
}

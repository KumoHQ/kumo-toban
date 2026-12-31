"use node";

import { v } from "convex/values";
import nodemailer from "nodemailer";
import { internalAction } from "./_generated/server";
import { emailFrom } from "./lib/emailHtml";

/** Kumo's emails through any mail server, when SMTP_URL is set: smtp://user:password@host:587. */
export const send = internalAction({
  args: { to: v.string(), subject: v.string(), html: v.string() },
  handler: async (_ctx, email): Promise<void> => {
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: emailFrom(), ...email });
  },
});

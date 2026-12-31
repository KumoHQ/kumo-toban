/**
 * What Kumo's emails say and how they look: apps/web/DESIGN.md, in the HTML
 * that mail apps can show (tables, inline styles, no SVG). No Convex imports,
 * so it is testable with `bun`; email.ts and auth.ts send them.
 */

import { escapeHtml } from "./commentMedia";

export type Email = { subject: string; html: string };

/** Who Kumo's emails come from: "Kumo Toban <kumo@example.com>". */
export function emailFrom() {
  if (!process.env.EMAIL_FROM) throw new Error("EMAIL_FROM is not set: the address Kumo's emails come from");
  return process.env.EMAIL_FROM;
}

export const SITE_URL = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const FONT = "Onest,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const INK = "#14222b";
const QUIET = "#465864";
const LINE = "#d8e1e7";
const SUN = "#ffc629";
const SKY = "#b9d5e5";

export const e = escapeHtml;
export const b = (text: string) => `<strong class="ink" style="font-weight:600;color:${INK};">${e(text)}</strong>`;
export const paragraph = (html: string) => `<p class="quiet" style="margin:0 0 20px;font-size:16px;line-height:25px;color:${QUIET};">${html}</p>`;
export const small = (html: string) => `<p class="quiet" style="margin:20px 0 0;font-size:13px;line-height:20px;color:${QUIET};">${html}</p>`;

export const button = (label: string, href: string) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="${SUN}" style="border-radius:8px;background:${SUN};">` +
  `<a href="${e(href)}" style="display:inline-block;padding:13px 20px;font-size:15px;line-height:20px;font-weight:600;color:${INK};text-decoration:none;">${e(label)}</a>` +
  `</td></tr></table>`;

export const address = (href: string) => `<a href="${e(href)}" class="link" style="color:#186599;word-break:break-all;">${e(href)}</a>`;

/** The handoff strip, as it looks when a developer has the issue. */
const strip = (() => {
  const cells = [["Lead", "Done"], ["Design", "Done"], ["Dev", "Has it now"], ["QA", "Next"]].map(([role, stage]) => {
    const now = role === "Dev";
    return (
      `<td width="${now ? 28 : 24}%"${now ? "" : ' class="quiet"'} style="padding:9px 0 9px 9px;white-space:nowrap;font-size:12px;line-height:18px;border-radius:7px;color:${now ? INK : QUIET};${now ? `background:${SUN};font-weight:600;` : ""}">` +
      `${role}<br>${stage}</td>`
    );
  });
  return (
    `<table role="presentation" class="line" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;border:1px solid ${LINE};border-radius:10px;border-collapse:separate;">` +
    `<tr>${cells.join("")}</tr></table>`
  );
})();

/** `title` and `preview` are plain text; `body` is HTML. */
export function layout({ title, preview, body }: { title: string; preview: string; body: string }): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${e(title)}</title>` +
    `<style>@media (max-width:480px){.pad{padding-left:24px!important;padding-right:24px!important}}` +
    `@media (prefers-color-scheme:dark){.page{background:#0d1419!important}.card{background:#1e2b33!important}.ink{color:#e7eef2!important}.quiet{color:#a9b8c2!important}.line{border-color:#31434f!important}.link{color:#74bbf0!important}.now{background:#3b3216!important}}</style></head>` +
    `<body class="page" style="margin:0;padding:0;background:#e4ecf1;">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(preview)}</div>` +
    `<table role="presentation" class="page" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#e4ecf1;font-family:${FONT};"><tr><td align="center" style="padding:32px 16px;">` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;">` +
    // Without pictures the band is still blue, and says the name.
    `<tr><td bgcolor="${SKY}" style="background:${SKY};border-radius:14px 14px 0 0;font-size:20px;line-height:0;font-weight:600;color:${INK};">` +
    `<img src="${e(SITE_URL)}/email/header.png" alt="Kumo Toban" width="560" style="display:block;width:100%;height:auto;min-height:56px;border:0;border-radius:14px 14px 0 0;line-height:56px;text-indent:24px;"></td></tr>` +
    `<tr><td class="card pad" bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 14px 14px;padding:36px 40px 40px;text-align:left;">` +
    `<h1 class="ink" style="margin:0 0 12px;font-size:26px;line-height:32px;font-weight:600;letter-spacing:-0.02em;color:${INK};">${e(title)}</h1>` +
    `${body}</td></tr>` +
    `<tr><td class="pad quiet" style="padding:20px 40px 0;font-size:13px;line-height:20px;color:${QUIET};text-align:left;">Sent by Kumo Toban at ${e(SITE_URL.replace(/^https?:\/\//, ""))}. If you didn't expect this email, you can ignore it.</td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}

const asRole = (role: string) => `${/^[aeiou]/.test(role) ? "an" : "a"} ${role}`;

/** The code goes in the subject too, so a notification is enough to read it. */
export function signInCodeEmail(code: string): Email {
  return {
    subject: `${code} is your Kumo Toban sign-in code`,
    html: layout({
      title: "Your sign-in code",
      preview: "It works once, for 5 minutes.",
      body:
        paragraph("Enter it where you asked for it. It works once, for 5 minutes.") +
        `<div class="now ink" style="padding:18px 8px 18px 16px;border:2px solid ${SUN};border-radius:10px;background:#fff4cc;text-align:center;font-family:'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:38px;line-height:46px;font-weight:600;letter-spacing:8px;color:${INK};">${e(code)}</div>` +
        small("Nobody from Kumo will ask you for this code. If you didn't ask for one, someone may have typed your address by mistake."),
    }),
  };
}

export function invitationEmail(o: { workspaceName: string; role: string; token: string; inviterName: string }): Email {
  const href = `${SITE_URL}/invite/${encodeURIComponent(o.token)}`;
  return {
    subject: `${o.inviterName} invited you to ${o.workspaceName} on Kumo Toban`,
    html: layout({
      title: `Join ${o.workspaceName}`,
      preview: `${o.inviterName} invited you. The link works for 7 days.`,
      body:
        paragraph(`${b(o.inviterName)} invited you to join as ${asRole(e(o.role))}. ${b(o.workspaceName)} plans its work in Kumo Toban, where every issue shows who has it now.`) +
        strip +
        button(`Join ${o.workspaceName}`, href) +
        small(`The link works for 7 days. If the button doesn't open, use this address:<br>${address(href)}`),
    }),
  };
}

export function addedToWorkspaceEmail(o: { workspaceName: string; workspaceSlug: string; role: string; inviterName: string }): Email {
  return {
    subject: `${o.inviterName} added you to ${o.workspaceName} on Kumo Toban`,
    html: layout({
      title: `You're in ${o.workspaceName}`,
      preview: `${o.inviterName} added you as ${asRole(o.role)}.`,
      body:
        paragraph(`${b(o.inviterName)} added you as ${asRole(e(o.role))}. When an issue reaches you, it is in My issues, under With you now.`) +
        strip +
        button(`Open ${o.workspaceName}`, `${SITE_URL}/${encodeURIComponent(o.workspaceSlug)}/my-issues`),
    }),
  };
}

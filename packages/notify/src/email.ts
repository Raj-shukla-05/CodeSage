import { Resend } from 'resend';

/**
 * Sends transactional email through Resend.
 *
 * Without a verified domain, Resend's test sender (onboarding@resend.dev) only
 * delivers to the Resend account owner's address. So outside production the
 * action link is also printed to the server console, letting you finish the
 * flow for any test account.
 */

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.EMAIL_FROM || 'CodeSage <onboarding@resend.dev>';
const isDev = process.env.NODE_ENV !== 'production';

interface ActionEmail {
  to: string;
  subject: string;
  heading: string;
  intro: string;
  buttonLabel: string;
  url: string;
  footnote: string;
}

export async function sendActionEmail(email: ActionEmail): Promise<void> {
  if (isDev || !resend) {
    console.log(`\n[email] ${email.subject} -> ${email.to}\n[email] ${email.url}\n`);
  }
  if (!resend) return;

  const { error } = await resend.emails.send({
    from: FROM,
    to: email.to,
    subject: email.subject,
    html: renderHtml(email),
    text: `${email.heading}\n\n${email.intro}\n\n${email.buttonLabel}: ${email.url}\n\n${email.footnote}`,
  });
  // Resend refuses non-owner recipients while on the test sender; in dev the
  // console link above still works, so just note it.
  if (error) console.error(`[email] Resend could not send to ${email.to}: ${error.message}`);
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderHtml(e: ActionEmail): string {
  return `<!doctype html>
<html><body style="margin:0;padding:32px 16px;background:#101112;font-family:Inter,Segoe UI,Arial,sans-serif;color:#F5F3EF">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#1B1C1F;border:1px solid #2a2b2f;border-radius:16px">
      <tr><td style="padding:32px">
        <div style="font-size:18px;font-weight:700;color:#F2D8B5;margin-bottom:24px">CodeSage</div>
        <h1 style="font-size:22px;margin:0 0 12px;color:#F5F3EF">${esc(e.heading)}</h1>
        <p style="font-size:15px;line-height:1.6;color:#A5A5A5;margin:0 0 24px">${esc(e.intro)}</p>
        <a href="${esc(e.url)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#F2D8B5;color:#17130d;font-weight:600;text-decoration:none">${esc(e.buttonLabel)}</a>
        <p style="font-size:13px;line-height:1.6;color:#7d7e83;margin:24px 0 0">${esc(e.footnote)}</p>
        <p style="font-size:12px;line-height:1.6;color:#5d5e63;margin:16px 0 0;word-break:break-all">Button not working? Paste this link into your browser:<br>${esc(e.url)}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

import { Resend } from "resend";
import { unsubscribeLinks } from "@/lib/server/unsubscribe";

const FROM = "Spin for Chinuch Yehudi <info@spinforchinuchyehudi.com>";
const REPLY_TO = "info@spinforchinuchyehudi.com"; // Forwarded to the campaign Gmail by /api/inbound-email.
const DEFAULT_SITE_URL = "https://www.spinforchinuchyehudi.com";
const ORG_LINE = "Chinuch Yehudi USA Inc. · 135 Cables Ave, Waterbury, CT 06710";

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c] ?? c);
}

/**
 * The invitation a friend receives. Written as a short personal note, not an ad: no button,
 * one link, and few money or prize words, because promotional-looking invites to people who
 * never asked for them were landing in spam.
 */
export function referralEmailContent(referrerName: string, inviteeEmail: string) {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const name = referrerName.replace(/[\r\n]+/g, " ").trim() || "A friend";
  // Naming the inviter reads as a personal message; the bare campaign name landed in spam.
  const subject = `${name} invited you to Spin for Chinuch Yehudi`;
  const text = `Hi,

${name} wanted to share Spin for Chinuch Yehudi with you.

Chinuch Yehudi helps Jewish families give their children a Jewish education. Under the guidance of our Nasi, Rabbi Sholom Kamenetsky, we have helped over 600 children move from public schools to Jewish day schools across the country. Spin for Chinuch Yehudi is our fundraiser, and every spin of our prize wheel supports that work.

${name} also asked us to pass along a welcome gift: if you sign up with this email address (${inviteeEmail}), $10 comes off your first spins. And when you join in, ${name} gets an extra spin as a thank-you.

You can take a look here: ${siteUrl}

With gratitude,
Chinuch Yehudi

You received this email because ${name} entered your address on our website. We won't email you again unless you sign up. To stop these emails, unsubscribe here: ${unsubscribeLinks(inviteeEmail).pageUrl}

${ORG_LINE}`;

  const safeName = escapeHtml(name);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1f2a3c;max-width:560px">
<p>Hi,</p>
<p>${safeName} wanted to share Spin for Chinuch Yehudi with you.</p>
<p>Chinuch Yehudi helps Jewish families give their children a Jewish education. Under the guidance of our Nasi, Rabbi Sholom Kamenetsky, we have helped over 600 children move from public schools to Jewish day schools across the country. Spin for Chinuch Yehudi is our fundraiser, and every spin of our prize wheel supports that work.</p>
<p>${safeName} also asked us to pass along a welcome gift: if you sign up with this email address (${escapeHtml(inviteeEmail)}), $10 comes off your first spins. And when you join in, ${safeName} gets an extra spin as a thank-you.</p>
<p>You can take a look here: <a href="${siteUrl}" style="color:#2f6ed8">${siteUrl.replace(/^https?:\/\//, "")}</a></p>
<p>With gratitude,<br>Chinuch Yehudi</p>
<p style="margin-top:28px;font-size:12px;color:#7b8da3">You received this email because ${safeName} entered your address on our website. We won&rsquo;t email you again unless you sign up. <a href="${unsubscribeLinks(inviteeEmail).pageUrl}" style="color:#7b8da3">Unsubscribe</a> to stop these emails.<br>${ORG_LINE}</p>
</div>`;
  return { subject, text, html };
}

export async function sendReferralEmail(to: string, referrerName: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Email sending is not configured");
  const { subject, text, html } = referralEmailContent(referrerName, to);
  const { data, error } = await new Resend(apiKey).emails.send({
    from: FROM, to, replyTo: REPLY_TO, subject, text, html,
    // Lets mail apps show their own one-click "Unsubscribe" button, which Gmail and Yahoo look for.
    headers: {
      "List-Unsubscribe": `<${unsubscribeLinks(to).oneClickUrl}>, <mailto:${REPLY_TO}?subject=Unsubscribe>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    // Lets the bounce handler know this was an invite (see /api/inbound-email).
    tags: [{ name: "kind", value: "referral" }],
  });
  if (error || !data?.id) throw new Error(error?.message || "The email service did not confirm the invitation was sent");
  return data.id;
}

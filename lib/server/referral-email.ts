import { Resend } from "resend";

const FROM = "Spin for Chinuch Yehudi <info@spinforchinuchyehudi.com>";
const REPLY_TO = "spinforchinuchyehudi@gmail.com";
const DEFAULT_SITE_URL = "https://www.spinforchinuchyehudi.com";
const ORG_LINE = "Chinuch Yehudi USA Inc. · 135 Cables Ave, Waterbury, CT 06710";

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c] ?? c);
}

/** The invitation a friend receives: what Chinuch Yehudi is, the $10 welcome discount, and a link to buy spins. */
export function referralEmailContent(referrerName: string, inviteeEmail: string) {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const buyUrl = `${siteUrl}/buy-spins`;
  const name = referrerName.replace(/[\r\n]+/g, " ").trim() || "A friend";
  // Naming the inviter reads as a personal message; the bare campaign name landed in spam.
  const subject = `${name} invited you to Spin for Chinuch Yehudi`;
  const text = `Hi,

${name} invited you to join Spin for Chinuch Yehudi!

Chinuch Yehudi helps Jewish families give their children a Jewish education. Spin for Chinuch Yehudi is our fundraiser, a fun way to make a real difference. Buy a spin on our prize wheel for a chance to win prizes, and know that every spin helps a child learn. Thank you for spinning with us!

Under the guidance of our Nasi, Rabbi Sholom Kamenetsky, Chinuch Yehudi has helped transfer over 600 children from public schools to Jewish day schools across the country. Learn more about our work at https://chinuchyehudiusa.org

As a welcome, you'll receive a $10 credit toward your spins. Just create an account using this email address (${inviteeEmail}), and it's added to your account automatically. Plus, when you buy your first spin, ${name} gets a free spin as a thank-you for inviting you.

Get your spins: ${buyUrl}

With gratitude,
Chinuch Yehudi

You received this email because ${name} entered your address on our website. We won't email you again unless you sign up. If you'd prefer not to hear from us, just reply with "unsubscribe".

${ORG_LINE}`;

  const safeName = escapeHtml(name);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1f2a3c;max-width:560px">
<p>Hi,</p>
<p><b>${safeName}</b> invited you to join <b>Spin for Chinuch Yehudi</b>!</p>
<p>Chinuch Yehudi helps Jewish families give their children a Jewish education. Spin for Chinuch Yehudi is our fundraiser, a fun way to make a real difference. Buy a spin on our prize wheel for a chance to win prizes, and know that every spin helps a child learn. Thank you for spinning with us!</p>
<p>Under the guidance of our Nasi, <b>Rabbi Sholom Kamenetsky</b>, Chinuch Yehudi has helped transfer <b>over 600 children</b> from public schools to Jewish day schools across the country. Learn more about our work at <a href="https://chinuchyehudiusa.org" style="color:#2f6ed8">chinuchyehudiusa.org</a>.</p>
<p>As a welcome, you&rsquo;ll receive a $10 credit toward your spins. Just create an account using this email address (${escapeHtml(inviteeEmail)}), and it&rsquo;s added to your account automatically. Plus, when you buy your first spin, ${safeName} gets a free spin as a thank-you for inviting you.</p>
<p style="margin:26px 0"><a href="${buyUrl}" style="display:inline-block;border-radius:999px;background:#142a52;padding:12px 26px;color:#ffffff;font-weight:bold;text-decoration:none">Get your spins</a></p>
<p>With gratitude,<br><b>Chinuch Yehudi</b></p>
<p style="margin-top:28px;font-size:12px;color:#7b8da3">You received this email because ${safeName} entered your address on our website. We won&rsquo;t email you again unless you sign up. If you&rsquo;d prefer not to hear from us, just <a href="mailto:${REPLY_TO}?subject=Unsubscribe" style="color:#7b8da3">reply with &ldquo;unsubscribe&rdquo;</a>.<br>${ORG_LINE}</p>
</div>`;
  return { subject, text, html };
}

export async function sendReferralEmail(to: string, referrerName: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Email sending is not configured");
  const { subject, text, html } = referralEmailContent(referrerName, to);
  const { data, error } = await new Resend(apiKey).emails.send({
    from: FROM, to, replyTo: REPLY_TO, subject, text, html,
    // Lets mail apps show their own "Unsubscribe" button; inbox providers expect it on invitations.
    headers: { "List-Unsubscribe": `<mailto:${REPLY_TO}?subject=Unsubscribe>` },
  });
  if (error || !data?.id) throw new Error(error?.message || "The email service did not confirm the invitation was sent");
  return data.id;
}

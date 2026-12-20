const DEFAULT_SITE_URL = "https://www.spinforchinuchyehudi.com";
const ORG_LINE = "Chinuch Yehudi USA Inc. · 135 Cables Ave, Waterbury, CT 06710";

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c] ?? c);
}

/** The thank-you a referrer receives when their invited friend buys spins for the first time. */
export function referralRewardEmailContent(referrerFirstName: string, friendName: string) {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  // Through the login page: signed-in people go straight on to /spin, others sign in first.
  const spinUrl = `${siteUrl}/login?redirect=%2Fspin`;
  const hello = referrerFirstName.trim() ? `Hi ${referrerFirstName.trim()},` : "Hi,";
  const friend = friendName.replace(/[\r\n]+/g, " ").trim() || "The friend you invited";
  const subject = "You earned a free spin";
  const text = `${hello}

Thank you for inviting ${friend} to Spin for Chinuch Yehudi! They just bought their first spin, so we've added a free spin to your account as a thank-you.

Your free spin is waiting for you: ${spinUrl}

Every spin helps a child get a Jewish education.

With gratitude,
Chinuch Yehudi

${ORG_LINE}`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1f2a3c;max-width:560px">
<p>${escapeHtml(hello)}</p>
<p>Thank you for inviting <b>${escapeHtml(friend)}</b> to Spin for Chinuch Yehudi! They just bought their first spin, so we&rsquo;ve added a <b>free spin</b> to your account as a thank-you.</p>
<p style="margin:26px 0"><a href="${spinUrl}" style="display:inline-block;border-radius:999px;background:#142a52;padding:12px 26px;color:#ffffff;font-weight:bold;text-decoration:none">Use your free spin</a></p>
<p>Every spin helps a child get a Jewish education.</p>
<p>With gratitude,<br><b>Chinuch Yehudi</b></p>
<p style="margin-top:28px;font-size:12px;color:#7b8da3">${ORG_LINE}</p>
</div>`;
  return { subject, text, html };
}

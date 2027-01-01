/** The promo code email. Shared by the server (sending) and the admin page (preview), so it has no server-only imports. */
const DEFAULT_SITE_URL = "https://www.spinforchinuchyehudi.com";
const ORG_LINE = "Chinuch Yehudi USA Inc. · 135 Cables Ave, Waterbury, CT 06710";

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c] ?? c);
}

/** "January 15, 2027" for the last day a code works. */
export function promoEndLabel(expiresAt: string) {
  return new Date(expiresAt).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
}

export function promoEmailContent(opts: { code: string; percent: number; expiresAt: string; note?: string | null; email: string; unsubscribeUrl: string; siteUrl?: string }) {
  const siteUrl = (opts.siteUrl || DEFAULT_SITE_URL).replace(/\/$/, "");
  const buyUrl = `${siteUrl}/buy-spins`;
  const endLabel = promoEndLabel(opts.expiresAt);
  const note = (opts.note || "").trim();
  const subject = `Your ${opts.percent}% off code for Spin for Chinuch Yehudi`;
  const text = `Hi,

${note ? `${note}\n\n` : ""}Here is your personal code for ${opts.percent}% off spins:

${opts.code}

Enter it on the Buy Spins page: ${buyUrl}
It works once, for the account with this email address (${opts.email}), through ${endLabel}.

With gratitude,
Chinuch Yehudi

To stop these emails, unsubscribe here: ${opts.unsubscribeUrl}

${ORG_LINE}`;

  const noteHtml = note ? note.split(/\n+/).map(p => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join("\n") : "";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1f2a3c;max-width:560px">
<p style="margin:0 0 14px">Hi,</p>
${noteHtml}
<p style="margin:0 0 14px">Here is your personal code for <strong>${opts.percent}% off</strong> spins:</p>
<p style="margin:18px 0;padding:14px 18px;border:2px dashed #c9a227;border-radius:10px;font-size:24px;font-weight:bold;letter-spacing:3px;text-align:center;color:#1f2a3c">${escapeHtml(opts.code)}</p>
<p style="margin:0 0 14px">Enter it on the Buy Spins page: <a href="${buyUrl}" style="color:#2f6ed8">${buyUrl.replace(/^https?:\/\//, "")}</a></p>
<p style="margin:0 0 14px">It works once, for the account with this email address (${escapeHtml(opts.email)}), through ${endLabel}.</p>
<p style="margin:0 0 14px">With gratitude,<br>Chinuch Yehudi</p>
<p style="margin-top:28px;font-size:12px;color:#7b8da3"><a href="${opts.unsubscribeUrl}" style="color:#7b8da3">Unsubscribe</a> to stop these emails.<br>${ORG_LINE}</p>
</div>`;
  return { subject, text, html };
}

import { randomInt } from "node:crypto";
import { Resend } from "resend";
import { unsubscribeLinks } from "@/lib/server/unsubscribe";
import { promoEmailContent } from "@/lib/promo-email";

const FROM = "Spin for Chinuch Yehudi <info@spinforchinuchyehudi.com>";
const REPLY_TO = "info@spinforchinuchyehudi.com";
// No 0/O, 1/I/L, so codes are easy to read and type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newPromoCode() {
  let s = "SPIN-";
  for (let i = 0; i < 5; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Same rule as public.normalize_email in the database, so a code matches the account's email. */
export function normalizeEmail(email: string) {
  const e = email.trim().toLowerCase();
  const [local = "", domain = ""] = e.split("@");
  const base = local.split("+")[0];
  return ["gmail.com", "googlemail.com"].includes(domain) ? `${base.replace(/\./g, "")}@gmail.com` : `${base}@${domain}`;
}

export type PromoRow = { id: number; code: string; email: string; percent: number; expires_at: string; note: string | null };

/** Sends one promo email per code (in batches of up to 100). Returns the Resend id per code id; codes that failed are left out. */
export async function sendPromoEmails(rows: PromoRow[]) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Email sending is not configured");
  const resend = new Resend(apiKey);
  const sent = new Map<number, string>();
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { data, error } = await resend.batch.send(chunk.map(row => {
      const links = unsubscribeLinks(row.email);
      const { subject, text, html } = promoEmailContent({
        code: row.code, percent: row.percent, expiresAt: row.expires_at, note: row.note, email: row.email,
        unsubscribeUrl: links.pageUrl, siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
      });
      return {
        from: FROM, to: row.email, replyTo: REPLY_TO, subject, text, html,
        headers: {
          "List-Unsubscribe": `<${links.oneClickUrl}>, <mailto:${REPLY_TO}?subject=Unsubscribe>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        tags: [{ name: "kind", value: "promo" }],
      };
    }));
    if (error) throw new Error(error.message);
    (data?.data ?? []).forEach((d, j) => { if (d?.id) sent.set(chunk[j].id, d.id); });
  }
  return sent;
}

import { createHmac, timingSafeEqual } from "node:crypto";

const DEFAULT_SITE_URL = "https://www.spinforchinuchyehudi.com";

// Signs the address so a link only unsubscribes the person it was sent to.
function secret() {
  const value = process.env.UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!value) throw new Error("Unsubscribe links are not configured");
  return value;
}

function sign(email: string) {
  return createHmac("sha256", secret()).update(`unsubscribe:${email.trim().toLowerCase()}`).digest("base64url");
}

/** The address carried in a link, or null when the link was altered. */
export function verifyUnsubscribe(encodedEmail: string | null, token: string | null) {
  if (!encodedEmail || !token) return null;
  let email: string;
  try { email = Buffer.from(encodedEmail, "base64url").toString("utf8"); } catch { return null; }
  if (!email.includes("@")) return null;
  const expected = Buffer.from(sign(email));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given) ? email : null;
}

/** Links for one recipient: the page people click, and the address mail apps call for one-click unsubscribe. */
export function unsubscribeLinks(email: string) {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, "");
  const query = `e=${Buffer.from(email.trim(), "utf8").toString("base64url")}&t=${sign(email)}`;
  return { pageUrl: `${siteUrl}/unsubscribe?${query}`, oneClickUrl: `${siteUrl}/api/unsubscribe?${query}` };
}

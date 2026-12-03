export const ADMIN_COOKIE = "vj_admin";

async function hmac(message: string) {
  const secret = process.env.ADMIN_PASSWORD ?? "";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Buffer.from(sig).toString("hex");
}

export function sessionToken() {
  return hmac("admin-session-v1");
}

export async function isValidSession(token: string | undefined) {
  if (!token || !process.env.ADMIN_PASSWORD) return false;
  const expected = await sessionToken();
  if (token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export async function passwordMatches(input: string) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return false;
  // Compare HMACs so the check runs in constant time regardless of length.
  return (await hmac(`pw:${input}`)) === (await hmac(`pw:${pw}`));
}

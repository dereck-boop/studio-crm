import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";

/** Two-step login codes (TOTP, RFC 6238): the 6 digits an authenticator app shows, new every 30 seconds. */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(buf: Buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(s: string) {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of s.replace(/[\s=]/g, "").toUpperCase()) {
    const i = B32.indexOf(ch);
    if (i < 0) continue;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32(randomBytes(20));

export function codeAt(secret: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** True if the code matches now or 30 seconds either side (phone clocks drift). */
export function checkCode(secret: string, code: string, now = Date.now()) {
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return false;
  const step = Math.floor(now / 30_000);
  return [-1, 0, 1].some((d) => timingSafeEqual(Buffer.from(codeAt(secret, step + d)), Buffer.from(c)));
}

export const otpauthUrl = (secret: string, account: string, issuer: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// The secret is stored encrypted with a key from AUTH_SECRET, so a database leak alone can't make codes.
const key = () => createHash("sha256").update(`totp:${process.env.AUTH_SECRET ?? ""}`).digest();

export function sealSecret(secret: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}

export function openSecret(sealed: string) {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unreadable two-step secret");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

/** Ten one-time backup codes like 7KQ4-M2XD, for when the phone is lost. Stored hashed. */
export async function newRecoveryCodes() {
  const plain = Array.from({ length: 10 }, () => base32(randomBytes(5)).replace(/(.{4})/, "$1-"));
  return { plain, hashed: await Promise.all(plain.map((c) => bcrypt.hash(c.replace("-", ""), 10))) };
}

/** The hashed codes left after using one, or null if the code doesn't match any. */
export async function useRecoveryCode(hashed: string[], code: string) {
  const c = code.replace(/[\s-]/g, "").toUpperCase();
  if (c.length !== 8) return null;
  for (let i = 0; i < hashed.length; i++) if (await bcrypt.compare(c, hashed[i]!)) return hashed.filter((_, j) => j !== i);
  return null;
}

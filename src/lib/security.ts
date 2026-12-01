import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32 || secret.includes("REPLACE_WITH")) throw new Error("SESSION_SECRET_NOT_CONFIGURED");
  return secret;
}

export function hashSession(token: string) {
  return createHash("sha256").update(token).digest();
}

export function seal(value: string) {
  const encoded = process.env.TOKEN_ENCRYPTION_KEY;
  if (!encoded || encoded.includes("REPLACE_WITH")) throw new Error("TOKEN_ENCRYPTION_KEY_NOT_CONFIGURED");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY_MUST_BE_32_BYTES_BASE64");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function unseal(value: string) {
  const encoded = process.env.TOKEN_ENCRYPTION_KEY;
  if (!encoded || encoded.includes("REPLACE_WITH")) throw new Error("TOKEN_ENCRYPTION_KEY_NOT_CONFIGURED");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY_MUST_BE_32_BYTES_BASE64");
  const [version, iv, tag, body] = value.split(".");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("TOKEN_CIPHERTEXT_INVALID");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

export function signValue(value: string) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function signMediaGrant(postId: string, key: string, expiresAt: number) {
  return signValue(`tiktok-media:v1:${postId}:${key}:${expiresAt}`);
}

export function verifySignature(value: string, signature: string) {
  const expected = Buffer.from(signValue(value));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function newOpaqueToken() { return randomBytes(32).toString("base64url"); }

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { roleLabLifetime } from "./role-lab-config";

type Controller = { owner: string; project: string; expires: number; nonce: string };
export function signRoleLabController(owner: string, project: string, secret: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ owner, project, expires: now + roleLabLifetime * 1000, nonce: randomUUID() })).toString("base64url");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}
export function verifyRoleLabController(token: string | undefined, project: string, secret: string, now = Date.now()): Controller | null {
  try {
    if (!token || token.length > 1024) return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const expected = createHmac("sha256", secret).update(parts[0]).digest();
    const actual = Buffer.from(parts[1], "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const value = JSON.parse(Buffer.from(parts[0], "base64url").toString()) as Controller;
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
    if (!uuid.test(value.owner) || value.project !== project || !uuid.test(value.nonce) ||
        !Number.isFinite(value.expires) || value.expires <= now || value.expires > now + roleLabLifetime * 1000) return null;
    return value;
  } catch { return null; }
}

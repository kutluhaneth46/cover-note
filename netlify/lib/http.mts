import { createHash, randomBytes } from "node:crypto";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export function hashIp(ip: string | undefined): string {
  const salt = process.env.COVER_SALT || process.env.SITE_ID || "cover-note";
  return createHash("sha256").update(`${salt}:${ip || "unknown"}`).digest("hex");
}

export function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export function newId(len = 10): string {
  const bytes = randomBytes(len);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export function newKey(): string {
  return randomBytes(24).toString("base64url");
}

const ID_RE = /^[a-z2-9]{10}$/;
export function cleanId(raw: unknown): string | null {
  return typeof raw === "string" && ID_RE.test(raw) ? raw : null;
}

export function label(raw: unknown, max = 40): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

export async function readBody(req: Request, maxBytes = 20_000): Promise<any | null> {
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

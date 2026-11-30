import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { AppConfig } from "./config.js";

export const ADMIN_COOKIE_NAME = "voting_admin_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

interface SessionPayload {
  u: string;
  exp: number;
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Compare against itself to keep timing roughly constant, then return false
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function verifyAdminCredentials(
  username: string,
  password: string,
  config: AppConfig
): boolean {
  const uOk = safeEqualString(username.trim(), config.adminUsername);
  const pOk = safeEqualString(password, config.adminPassword);
  return uOk && pOk;
}

export function signAdminToken(username: string, secret: string, now: number = Date.now()): string {
  const payload: SessionPayload = { u: username, exp: now + SESSION_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(
  token: string | undefined,
  secret: string,
  now: number = Date.now()
): { valid: true; username: string } | { valid: false } {
  if (!token) return { valid: false };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false };
  const encoded = parts[0] ?? "";
  const sig = parts[1] ?? "";
  if (!encoded || !sig) return { valid: false };

  const expectedSig = createHmac("sha256", secret).update(encoded).digest("base64url");
  if (!safeEqualString(sig, expectedSig)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<SessionPayload>;
    if (typeof parsed.u !== "string" || typeof parsed.exp !== "number") {
      return { valid: false };
    }
    if (parsed.exp <= now) {
      return { valid: false };
    }
    return { valid: true, username: parsed.u };
  } catch {
    return { valid: false };
  }
}

export function setAdminSessionCookie(res: Response, username: string, config: AppConfig): void {
  const token = signAdminToken(username, config.sessionSecret);
  res.cookie(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: SESSION_TTL_MS,
  });
}

export function clearAdminSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
  });
}

export function getAdminSession(
  req: Request,
  config: AppConfig
): { authenticated: true; username: string } | { authenticated: false; username: null } {
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  const token = cookies?.[ADMIN_COOKIE_NAME];
  const check = verifyAdminToken(token, config.sessionSecret);
  if (!check.valid) {
    return { authenticated: false, username: null };
  }
  return { authenticated: true, username: check.username };
}

import { createHash } from "node:crypto";

/**
 * Clean display text: normalize Unicode to NFC, trim leading/trailing whitespace,
 * and collapse internal consecutive whitespace into a single space.
 */
export function cleanText(input: string): string {
  return input.normalize("NFC").trim().replace(/\s+/g, " ");
}

/**
 * Normalize Vietnamese full name for exact identity matching:
 * Unicode NFC + trim + collapse spaces + Vietnamese-safe lowercasing.
 */
export function normalizeFullName(input: string): string {
  return cleanText(input).toLocaleLowerCase("vi-VN");
}

/**
 * Normalize student ID (MSSV): Unicode NFC + strip all whitespace + uppercase.
 */
export function normalizeMssv(input: string): string {
  return input.normalize("NFC").replace(/\s+/g, "").toUpperCase();
}

/**
 * Mask MSSV for public audit display (e.g., SE204238 -> SE20****38).
 */
export function maskMssv(mssv: string): string {
  const norm = normalizeMssv(mssv);
  if (!norm) return "";
  if (norm.length <= 4) {
    return `${norm.slice(0, 1)}***`;
  }
  if (norm.length <= 6) {
    return `${norm.slice(0, 2)}**${norm.slice(-2)}`;
  }
  return `${norm.slice(0, 4)}****${norm.slice(-2)}`;
}

/**
 * Convert a Vietnamese block name like "Nhóm 1" to a stable slug "nhom-1".
 */
export function slugifyBlock(blockName: string): string {
  const cleaned = cleanText(blockName)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "nhom";
}

/**
 * Extract numeric sort order from a block name like "Nhóm 10" -> 10.
 */
export function extractBlockSortOrder(blockName: string, fallback: number): number {
  const match = /\d+/.exec(blockName);
  if (!match) return fallback;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Validate a demo URL to strictly allow empty string or http(s):// URLs (blocks javascript:, data:, etc.).
 */
export function validateDemoUrl(rawUrl: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (trimmed === "") {
    return { ok: true, value: "" };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Link Web Demo chỉ chấp nhận giao thức http:// hoặc https://" };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: "Link Web Demo không đúng định dạng URL hợp lệ" };
  }
}

/**
 * Hash IP address with salt so raw client IPs are not stored in plaintext.
 */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 16);
}

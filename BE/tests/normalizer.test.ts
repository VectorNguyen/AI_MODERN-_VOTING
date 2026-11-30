import { describe, expect, it } from "vitest";
import {
  cleanText,
  maskMssv,
  normalizeFullName,
  normalizeMssv,
  slugifyBlock,
  validateDemoUrl,
} from "../src/normalizer.js";

describe("normalizer", () => {
  it("normalizes Vietnamese Unicode NFD and NFC identically and collapses spaces", () => {
    const nfc = "Huỳnh Khắc Kiệt".normalize("NFC");
    const nfd = "  Huỳnh   Khắc   Kiệt  ".normalize("NFD");
    expect(cleanText(nfd)).toBe(nfc);
    expect(normalizeFullName(nfd)).toBe(normalizeFullName(nfc));
    expect(normalizeFullName("NGUYỄN DƯƠNG THIÊN Ý")).toBe(
      normalizeFullName("nguyễn dương thiên ý")
    );
    expect(normalizeFullName("Đỗ Minh An")).toBe(normalizeFullName("đỗ minh an"));
  });

  it("normalizes MSSV case-insensitively and strips spaces", () => {
    expect(normalizeMssv(" ss204050 ")).toBe("SS204050");
    expect(normalizeMssv("ce 200178")).toBe("CE200178");
  });

  it("masks MSSV safely for public logs", () => {
    expect(maskMssv("SE204238")).toBe("SE20****38");
    expect(maskMssv("CE200178")).toBe("CE20****78");
    expect(maskMssv("AB12")).toBe("A***");
    expect(maskMssv("")).toBe("");
  });

  it("slugifies Vietnamese block names deterministically", () => {
    expect(slugifyBlock("Nhóm 1")).toBe("nhom-1");
    expect(slugifyBlock("  Nhóm   10 ")).toBe("nhom-10");
  });

  it("validates demo URLs and blocks XSS protocols", () => {
    expect(validateDemoUrl("")).toEqual({ ok: true, value: "" });
    expect(validateDemoUrl("https://veteran-ai.vercel.app")).toEqual({
      ok: true,
      value: "https://veteran-ai.vercel.app/",
    });
    expect(validateDemoUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateDemoUrl("data:text/html,<h1>x</h1>").ok).toBe(false);
    expect(validateDemoUrl("not a url").ok).toBe(false);
  });
});

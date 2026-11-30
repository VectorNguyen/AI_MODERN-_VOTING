import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const BE_URL = process.env.E2E_BE_URL || "http://127.0.0.1:4000";
const SCREENSHOT_DIR = resolve("e2e/screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error(`REPORT VERIFY FAILED: ${msg}`);
}

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const defaultPath = chromium.executablePath();
  if (existsSync(defaultPath)) return undefined;
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const pwRoot = join(localAppData, "ms-playwright");
    if (existsSync(pwRoot)) {
      const dirs = readdirSync(pwRoot)
        .filter((d) => d.startsWith("chromium-"))
        .sort()
        .reverse();
      for (const dir of dirs) {
        const candidate = join(pwRoot, dir, "chrome-win64", "chrome.exe");
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

async function auditHtmlFile(browser, filePath, label, desktopShotPath) {
  const errors = [];
  const fileUrl = pathToFileURL(filePath).href;

  // Desktop 1440x900
  const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const dPage = await dCtx.newPage();
  dPage.on("console", (m) => {
    if (m.type() === "error") errors.push(`[${label} desktop] console.error: ${m.text()}`);
  });
  dPage.on("pageerror", (e) => errors.push(`[${label} desktop] pageerror: ${e.message}`));

  await dPage.goto(fileUrl, { waitUntil: "load" });
  await dPage.waitForTimeout(250);

  const dStats = await dPage.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll("img[src]"));
    const brokenImgs = imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      imgCount: imgs.length,
      brokenImgs,
      svgCount: document.querySelectorAll("svg").length,
    };
  });
  console.log(`  [${label} desktop] scroll=${dStats.scrollWidth}/${dStats.innerWidth}, imgs=${dStats.imgCount} (broken=${dStats.brokenImgs.length}), svgs=${dStats.svgCount}`);
  assert(dStats.scrollWidth <= dStats.innerWidth, `${label} desktop overflow: ${dStats.scrollWidth} > ${dStats.innerWidth}`);
  assert(dStats.brokenImgs.length === 0, `${label} broken images: ${dStats.brokenImgs.join(", ")}`);
  assert(dStats.svgCount > 0, `${label} must render at least 1 SVG chart/diagram`);

  await dPage.screenshot({ path: desktopShotPath, fullPage: true });
  await dCtx.close();

  // Mobile 375x812
  const mCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mPage = await mCtx.newPage();
  mPage.on("console", (m) => {
    if (m.type() === "error") errors.push(`[${label} mobile] console.error: ${m.text()}`);
  });
  mPage.on("pageerror", (e) => errors.push(`[${label} mobile] pageerror: ${e.message}`));

  await mPage.goto(fileUrl, { waitUntil: "load" });
  await mPage.waitForTimeout(200);
  const mDims = await mPage.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  console.log(`  [${label} mobile]  scroll=${mDims.scrollWidth}/${mDims.innerWidth}`);
  assert(mDims.scrollWidth <= mDims.innerWidth, `${label} mobile overflow: ${mDims.scrollWidth} > ${mDims.innerWidth}`);
  await mCtx.close();

  assert(errors.length === 0, `${label} errors:\n${errors.join("\n")}`);
}

async function main() {
  // 1. Verify 401 when unauthenticated
  const unauthRes = await fetch(`${BE_URL}/api/admin/report.html`);
  assert(unauthRes.status === 401, `Expected 401 unauthenticated, got ${unauthRes.status}`);

  // 2. Seed votes + blocked attempts + demo URLs and download live HTML report
  const loginRes = await fetch(`${BE_URL}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: process.env.ADMIN_PASSWORD || "admin123456" }),
  });
  assert(loginRes.status === 200, "Admin login failed");
  const cookieHeader = (loginRes.headers.get("set-cookie") || "").split(";")[0];
  assert(cookieHeader.startsWith("voting_admin_session="), "Missing admin session cookie");

  await fetch(`${BE_URL}/api/admin/groups/nhom-2`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookieHeader },
    body: JSON.stringify({
      topic: "Nền tảng phân tích CV & phỏng vấn AI",
      demoUrl: "https://veteran-ai.vercel.app",
    }),
  });
  await fetch(`${BE_URL}/api/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Huỳnh Khắc Kiệt", mssv: "CE200178", targetGroupId: "nhom-2" }),
  });
  await fetch(`${BE_URL}/api/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Nguyễn Khắc Thành", mssv: "SE204238", targetGroupId: "nhom-2" }),
  });
  await fetch(`${BE_URL}/api/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Nguyễn Văn Minh Tâm", mssv: "SE203202", targetGroupId: "nhom-3" }),
  });
  await fetch(`${BE_URL}/api/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Hồ Quang Thành", mssv: "SE183846", targetGroupId: "nhom-1" }),
  });
  // Trigger blocked attempts
  await fetch(`${BE_URL}/api/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Nguyễn Văn Minh Tâm", mssv: "SE203202", targetGroupId: "nhom-2" }),
  });
  await fetch(`${BE_URL}/api/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Huỳnh Khắc Kiệt", mssv: "CE200178", targetGroupId: "nhom-3" }),
  });

  const reportRes = await fetch(`${BE_URL}/api/admin/report.html`, {
    headers: { Cookie: cookieHeader },
  });
  assert(reportRes.status === 200, `Expected 200 report, got ${reportRes.status}`);
  const ct = reportRes.headers.get("content-type") || "";
  const cd = reportRes.headers.get("content-disposition") || "";
  assert(ct.includes("text/html; charset=utf-8"), `Bad Content-Type: ${ct}`);
  assert(/^attachment; filename="ai-modern-voting-report-\d{8}-\d{4}\.html"$/.test(cd), `Bad Content-Disposition: ${cd}`);
  console.log(`Live report headers verified: Content-Type="${ct}", Content-Disposition="${cd}"`);

  const exportedHtml = await reportRes.text();
  const tmpExportPath = resolve("e2e/.tmp-exported-report.html");
  writeFileSync(tmpExportPath, exportedHtml, "utf8");

  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveChromiumExecutable(),
  });
  try {
    console.log("Auditing docs/reports/final-report.html ...");
    await auditHtmlFile(
      browser,
      resolve("docs/reports/final-report.html"),
      "final-report",
      resolve(SCREENSHOT_DIR, "09-final-report-desktop.png")
    );

    console.log("Auditing exported GET /api/admin/report.html ...");
    await auditHtmlFile(
      browser,
      tmpExportPath,
      "admin-exported-report",
      resolve(SCREENSHOT_DIR, "10-admin-exported-report-desktop.png")
    );

    console.log("\n✅ BOTH HTML REPORTS PASSED PLAYWRIGHT AUDIT (0 console errors, 0 broken images, 0 overflow)!");
  } finally {
    await browser.close();
    rmSync(tmpExportPath, { force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

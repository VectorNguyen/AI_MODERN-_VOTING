import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const SCREENSHOT_DIR = resolve("e2e/screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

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

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`E2E ASSERTION FAILED: ${msg}`);
  }
}

async function checkNoOverflow(page, label) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  console.log(`  [layout] ${label}: scrollWidth=${dims.scrollWidth}, innerWidth=${dims.innerWidth}`);
  assert(
    dims.scrollWidth <= dims.innerWidth,
    `${label} horizontal overflow detected (${dims.scrollWidth} > ${dims.innerWidth})`
  );
}

async function main() {
  const executablePath = resolveChromiumExecutable();
  const browser = await chromium.launch({ headless: true, executablePath });
  const consoleErrors = [];
  const pageErrors = [];
  const hydrationWarnings = [];

  const attachErrorListeners = (page, tag) => {
    page.on("console", (msg) => {
      const txt = msg.text();
      if (msg.type() === "error") {
        // Ignore expected HTTP 403/409 network status logs triggered intentionally by anti-cheating tests
        if (/Failed to load resource: the server responded with a status of (403|409)/i.test(txt)) {
          return;
        }
        consoleErrors.push(`[${tag}] console.error: ${txt}`);
      }
      if (/hydration|did not match|text content does not match/i.test(txt)) {
        hydrationWarnings.push(`[${tag}] hydration: ${txt}`);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(`[${tag}] pageerror: ${err.message}`);
    });
  };

  try {
    // =========================================================================
    // 1. DESKTOP 1440x900 FULL FLOW
    // =========================================================================
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await desktopCtx.newPage();
    attachErrorListeners(page, "desktop");

    console.log("1. Opening Desktop Home (/) ...");
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="vote-btn-nhom-1"]', { timeout: 15_000 });
    await page.waitForTimeout(400);
    await checkNoOverflow(page, "Desktop / (initial)");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "01-home-desktop-initial.png"),
      fullPage: true,
    });

    // 1a. Wrong voter name/MSSV -> 403 VOTER_NOT_FOUND
    console.log("2. Testing invalid voter rejection (403 VOTER_NOT_FOUND) ...");
    await page.fill("#voter-fullname", "Nguyễn Văn Giả");
    await page.fill("#voter-mssv", "CE200178");
    await page.click('button:has-text("Xác thực ngay")');
    await page.waitForSelector('[data-testid="verify-error-alert"]', { timeout: 10_000 });
    const errAlert = await page.textContent('[data-testid="verify-error-alert"]');
    assert(errAlert && errAlert.includes("Không tìm thấy"), `Expected error alert, got: ${errAlert}`);

    // 1b. Valid voter (Huỳnh Khắc Kiệt, ce200178 lowercase) -> Nhóm 1 locked!
    console.log("3. Verifying valid voter (Huỳnh Khắc Kiệt / ce200178) ...");
    await page.fill("#voter-fullname", "  Huỳnh   Khắc Kiệt  ");
    await page.fill("#voter-mssv", "ce200178");
    await page.click('button:has-text("Xác thực ngay")');
    await page.waitForSelector('text=Cử tri đã xác thực', { timeout: 10_000 });
    await page.waitForTimeout(300);

    const ownBtn = page.locator('[data-testid="vote-btn-nhom-1"]');
    assert(await ownBtn.isDisabled(), "Own group (nhom-1) vote button must be disabled");
    const ownBtnText = (await ownBtn.textContent()) ?? "";
    assert(ownBtnText.includes("Nhóm của bạn"), `Expected own team lock text, got: ${ownBtnText}`);

    await checkNoOverflow(page, "Desktop / (verified)");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "02-home-desktop-verified.png"),
      fullPage: true,
    });

    // 1c. Vote for Nhóm 2 (VETERAN) -> Confirm modal -> Receipt
    console.log("4. Casting valid vote for Nhóm 2 (VETERAN) ...");
    await page.click('[data-testid="vote-btn-nhom-2"]');
    await page.waitForSelector('[data-testid="confirm-vote-submit"]', { timeout: 10_000 });
    await page.click('[data-testid="confirm-vote-submit"]');
    await page.waitForSelector('text=Bình chọn thành công!', { timeout: 10_000 });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "03-vote-receipt-desktop.png"),
      fullPage: false,
    });

    // 1d. Direct API anti-cheating verification (2nd vote -> 409, self-vote -> 403)
    console.log("5. Verifying duplicate vote (409) & self-vote (403) at API boundary ...");
    const dupRes = await page.evaluate(async () => {
      const r = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Huỳnh Khắc Kiệt",
          mssv: "CE200178",
          targetGroupId: "nhom-3",
        }),
      });
      return { status: r.status, body: await r.json() };
    });
    assert(dupRes.status === 409 && dupRes.body.code === "ALREADY_VOTED", `Expected 409 ALREADY_VOTED, got ${JSON.stringify(dupRes)}`);

    const selfRes = await page.evaluate(async () => {
      const r = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Nguyễn Văn Minh Tâm",
          mssv: "SE203202",
          targetGroupId: "nhom-2",
        }),
      });
      return { status: r.status, body: await r.json() };
    });
    assert(selfRes.status === 403 && selfRes.body.code === "SELF_VOTE_FORBIDDEN", `Expected 403 SELF_VOTE_FORBIDDEN, got ${JSON.stringify(selfRes)}`);

    // Seed 2 more legitimate votes so Top 3 Podium looks rich and accurate
    await page.evaluate(async () => {
      await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Nguyễn Khắc Thành", mssv: "SE204238", targetGroupId: "nhom-2" }),
      });
      await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Nguyễn Văn Minh Tâm", mssv: "SE203202", targetGroupId: "nhom-3" }),
      });
      await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Hồ Quang Thành", mssv: "SE183846", targetGroupId: "nhom-1" }),
      });
    });

    // 1e. Leaderboard Desktop
    console.log("6. Verifying Realtime Leaderboard (/leaderboard) ...");
    await page.goto(`${BASE_URL}/leaderboard`, { waitUntil: "networkidle" });
    await page.waitForSelector('text=Sân Khấu Top 3 Vinh Danh', { timeout: 10_000 });
    await page.waitForTimeout(500);
    const lbText = (await page.textContent("body")) ?? "";
    assert(lbText.includes("VETERAN"), "Leaderboard must show VETERAN");
    assert(lbText.includes("CE20****78"), "Public audit log must show masked MSSV CE20****78");
    await checkNoOverflow(page, "Desktop /leaderboard");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "04-leaderboard-desktop.png"),
      fullPage: true,
    });

    // 1f. Admin Login + Dashboard + Audit Log Desktop
    console.log("7. Verifying Admin Portal (/admin) with HttpOnly cookie ...");
    await page.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="admin-login-submit"]', { timeout: 10_000 });
    await page.fill("#admin-username", "admin");
    await page.fill("#admin-password", process.env.ADMIN_PASSWORD || "admin123456");
    await page.click('[data-testid="admin-login-submit"]');
    await page.waitForSelector('[data-testid="admin-sync-btn"]', { timeout: 10_000 });
    await page.waitForTimeout(400);

    // Check HttpOnly cookie is set and localStorage has zero admin tokens
    const cookies = await desktopCtx.cookies();
    const adminCookie = cookies.find((c) => c.name === "voting_admin_session");
    assert(adminCookie && adminCookie.httpOnly, "Admin cookie must exist with httpOnly=true");
    const lsLen = await page.evaluate(() => window.localStorage.length);
    assert(lsLen === 0, `Expected 0 localStorage keys, found ${lsLen}`);

    const adminBody = (await page.textContent("body")) ?? "";
    assert(adminBody.includes("ALREADY_VOTED"), "Admin audit log must display ALREADY_VOTED");
    assert(adminBody.includes("SELF_VOTE_FORBIDDEN"), "Admin audit log must display SELF_VOTE_FORBIDDEN");
    assert(adminBody.includes("Ngô Thị Kim Ngân"), "Admin warnings must display missing MSSV warning");

    await checkNoOverflow(page, "Desktop /admin");
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, "05-admin-desktop.png"),
      fullPage: true,
    });

    // =========================================================================
    // 2. MOBILE 375x812 RESPONSIVE & ZERO OVERFLOW CHECK
    // =========================================================================
    console.log("8. Checking Mobile 375x812 viewports ...");
    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      reducedMotion: "reduce",
    });
    const mPage = await mobileCtx.newPage();
    attachErrorListeners(mPage, "mobile");

    await mPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await mPage.waitForSelector('[data-testid="vote-btn-nhom-1"]', { timeout: 15_000 });
    // Verify voter on mobile too so we verify the verified state & locked card on 375px!
    await mPage.fill("#voter-fullname", "Huỳnh Hữu Phúc");
    await mPage.fill("#voter-mssv", "SE201562");
    await mPage.click('button:has-text("Xác thực ngay")');
    await mPage.waitForSelector('text=Cử tri đã xác thực', { timeout: 10_000 });
    await mPage.waitForTimeout(400);
    await checkNoOverflow(mPage, "Mobile 375px /");
    await mPage.screenshot({
      path: resolve(SCREENSHOT_DIR, "06-home-mobile-375.png"),
      fullPage: true,
    });

    await mPage.goto(`${BASE_URL}/leaderboard`, { waitUntil: "networkidle" });
    await mPage.waitForSelector('text=Sân Khấu Top 3 Vinh Danh', { timeout: 10_000 });
    await mPage.waitForTimeout(400);
    await checkNoOverflow(mPage, "Mobile 375px /leaderboard");
    await mPage.screenshot({
      path: resolve(SCREENSHOT_DIR, "07-leaderboard-mobile-375.png"),
      fullPage: true,
    });

    await mPage.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
    await mPage.waitForSelector('[data-testid="admin-login-submit"]', { timeout: 10_000 });
    await mPage.waitForTimeout(300);
    await checkNoOverflow(mPage, "Mobile 375px /admin (login)");
    await mPage.screenshot({
      path: resolve(SCREENSHOT_DIR, "08-admin-mobile-375.png"),
      fullPage: true,
    });

    await desktopCtx.close();
    await mobileCtx.close();

    assert(consoleErrors.length === 0, `Console errors found:\n${consoleErrors.join("\n")}`);
    assert(pageErrors.length === 0, `Uncaught page errors found:\n${pageErrors.join("\n")}`);
    assert(hydrationWarnings.length === 0, `Hydration warnings found:\n${hydrationWarnings.join("\n")}`);

    console.log("\n✅ ALL PLAYWRIGHT E2E CHECKS PASSED (0 console errors, 0 page errors, 0 hydration warnings, 0 horizontal overflow)!");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

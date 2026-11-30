import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { VotingDatabase } from "./db.js";
import { SheetSyncService } from "./sheet-sync.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const db = new VotingDatabase(config.dbPath, config.initialVotingOpen);
  const syncService = new SheetSyncService(db, config.googleSheetCsvUrl);

  // Initial sync on startup (graceful fallback if Google Sheet is temporarily unreachable)
  try {
    const summary = await syncService.syncNow();
    console.log(
      `[BE] Synced Google Sheet: ${summary.groupCount} groups, ${summary.totalMembers} members (${summary.totalEligibleVoters} eligible voters), ${summary.warnings.length} warnings.`
    );
  } catch (err) {
    console.warn(
      "[BE] Initial Google Sheet sync failed, keeping existing DB snapshot:",
      err instanceof Error ? err.message : err
    );
  }

  const { app } = createApp({ config, db, syncService });

  const server = app.listen(config.port, () => {
    console.log(`[BE] AI Modern Voting API listening on http://0.0.0.0:${config.port}`);
  });

  const shutdown = (): void => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[BE] Fatal startup error:", err);
  process.exit(1);
});

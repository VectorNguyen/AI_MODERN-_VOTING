import { parseRegistrationSheetCsv, type SyncWarning } from "./csv-parser.js";
import type { VotingDatabase } from "./db.js";

export type SheetFetcher = (url: string) => Promise<string>;

export async function defaultSheetFetcher(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "AI-Modern-Voting-Sync/1.0",
        Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8",
      },
    });
    if (!res.ok) {
      throw new Error(`Google Sheet trả về HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export interface SyncOutcome {
  syncedAt: string;
  groupCount: number;
  totalMembers: number;
  totalEligibleVoters: number;
  warnings: SyncWarning[];
}

export class SheetSyncService {
  private inflight: Promise<SyncOutcome> | null = null;

  constructor(
    private readonly db: VotingDatabase,
    private readonly csvUrl: string,
    private readonly fetcher: SheetFetcher = defaultSheetFetcher
  ) {}

  async syncNow(): Promise<SyncOutcome> {
    if (this.inflight) {
      return this.inflight;
    }
    this.inflight = this.doSync().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async doSync(): Promise<SyncOutcome> {
    const csvText = await this.fetcher(this.csvUrl);
    const parsed = parseRegistrationSheetCsv(csvText);
    return this.db.upsertSyncedSheet(parsed);
  }
}

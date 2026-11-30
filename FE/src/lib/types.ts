import { z } from "zod";

export const SyncWarningSchema = z.object({
  rowNumber: z.number(),
  blockName: z.string(),
  teamName: z.string(),
  code: z.enum(["MISSING_MSSV", "MISSING_NAME", "DUPLICATE_MSSV", "EMPTY_TEAM_NAME"]),
  message: z.string(),
});

export const GroupMemberSchema = z.object({
  id: z.number(),
  slotLabel: z.string(),
  fullName: z.string(),
  hasMssv: z.boolean(),
  isEligibleVoter: z.boolean(),
});

export const GroupSchema = z.object({
  id: z.string(),
  blockName: z.string(),
  sortOrder: z.number(),
  teamName: z.string(),
  topic: z.string(),
  description: z.string(),
  demoUrl: z.string(),
  members: z.array(GroupMemberSchema),
  voteCount: z.number().nullable(),
});

export const StatsSchema = z.object({
  totalGroups: z.number(),
  totalMembers: z.number(),
  totalEligibleVoters: z.number(),
  totalVotes: z.number(),
  participationRate: z.number(),
});

export const GroupsResponseSchema = z.object({
  votingOpen: z.boolean(),
  hideResults: z.boolean(),
  lastSyncedAt: z.string().nullable(),
  stats: StatsSchema,
  groups: z.array(GroupSchema),
});

export const VoterVerifyResponseSchema = z.object({
  ok: z.literal(true),
  fullName: z.string(),
  mssv: z.string(),
  mssvMasked: z.string(),
  groupId: z.string(),
  blockName: z.string(),
  teamName: z.string(),
  alreadyVoted: z.boolean(),
  votedGroupId: z.string().nullable(),
  votedTeamName: z.string().nullable(),
  receiptCode: z.string().nullable(),
  votedAt: z.string().nullable(),
});

export const CastVoteResponseSchema = z.object({
  ok: z.literal(true),
  voteId: z.number(),
  receiptCode: z.string(),
  mssvMasked: z.string(),
  voterGroupId: z.string(),
  targetGroupId: z.string(),
  targetTeamName: z.string(),
  targetBlockName: z.string(),
  createdAt: z.string(),
});

export const LeaderboardEntrySchema = z.object({
  rank: z.number().nullable(),
  groupId: z.string(),
  blockName: z.string(),
  teamName: z.string(),
  topic: z.string(),
  demoUrl: z.string(),
  memberCount: z.number(),
  voteCount: z.number().nullable(),
  percentage: z.number().nullable(),
});

export const PublicAuditLogSchema = z.object({
  id: z.number(),
  mssvMasked: z.string(),
  targetGroupId: z.string().nullable(),
  targetTeamName: z.string().nullable(),
  targetBlockName: z.string().nullable(),
  receiptCode: z.string(),
  createdAt: z.string(),
});

export const LeaderboardResponseSchema = z.object({
  votingOpen: z.boolean(),
  hideResults: z.boolean(),
  totalVotes: z.number(),
  totalEligibleVoters: z.number(),
  participationRate: z.number(),
  updatedAt: z.string(),
  entries: z.array(LeaderboardEntrySchema),
  recentPublicAudit: z.array(PublicAuditLogSchema),
});

export const AdminSessionSchema = z.object({
  authenticated: z.boolean(),
  username: z.string().nullable().optional(),
});

export const AppSettingsSchema = z.object({
  votingOpen: z.boolean(),
  hideResults: z.boolean(),
  lastSyncedAt: z.string().nullable(),
  lastSyncWarnings: z.array(SyncWarningSchema),
  updatedAt: z.string(),
});

export const FraudStatsSchema = z.object({
  totalBlocked: z.number(),
  byErrorCode: z.object({
    VOTER_NOT_FOUND: z.number(),
    SELF_VOTE_FORBIDDEN: z.number(),
    ALREADY_VOTED: z.number(),
    VOTING_CLOSED: z.number(),
    RATE_LIMITED: z.number(),
  }),
});

export const AdminOverviewSchema = z.object({
  settings: AppSettingsSchema,
  stats: StatsSchema,
  groups: z.array(GroupSchema),
  leaderboard: LeaderboardResponseSchema,
  fraudStats: FraudStatsSchema,
});

export const AdminAuditLogSchema = z.object({
  id: z.number(),
  eventType: z.string(),
  outcome: z.enum(["SUCCESS", "REJECTED"]),
  errorCode: z.string(),
  mssvMasked: z.string(),
  mssvRaw: z.string(),
  fullNameInput: z.string(),
  targetGroupId: z.string().nullable(),
  targetTeamName: z.string().nullable(),
  receiptCode: z.string(),
  ipHash: z.string(),
  userAgent: z.string(),
  createdAt: z.string(),
});

export const AdminAuditLogsResponseSchema = z.object({
  logs: z.array(AdminAuditLogSchema),
  fraudStats: FraudStatsSchema,
});

export const SyncSheetResponseSchema = z.object({
  syncedAt: z.string(),
  groupCount: z.number(),
  totalMembers: z.number(),
  totalEligibleVoters: z.number(),
  warnings: z.array(SyncWarningSchema),
});

export type Group = z.infer<typeof GroupSchema>;
export type GroupsResponse = z.infer<typeof GroupsResponseSchema>;
export type VerifiedVoter = z.infer<typeof VoterVerifyResponseSchema>;
export type VoteReceipt = z.infer<typeof CastVoteResponseSchema>;
export type LeaderboardResponse = z.infer<typeof LeaderboardResponseSchema>;
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;
export type AdminAuditLog = z.infer<typeof AdminAuditLogSchema>;
export type FraudStats = z.infer<typeof FraudStatsSchema>;
export type SyncWarning = z.infer<typeof SyncWarningSchema>;

import type { Category } from "./analysis";

export interface CategoryBreakdown {
  DONATE: number;
  REPAIR: number;
  RECYCLE: number;
}

export interface TimelineMonthData {
  monthUtc: string; // YYYY-MM
  label: string; // e.g., "Dec 2026"
  scanned: number;
  verified: number;
}

export interface PointHistoryItem {
  id: string;
  points: number;
  reason: string;
  category: "DONATE" | "REPAIR" | "RECYCLE" | "BONUS" | "ADJUSTMENT" | null;
  transaction_type: "VERIFICATION_REWARD" | "BONUS" | "ADJUSTMENT";
  clothing_item_id: string | null;
  related_item_action: Category | null;
  related_item_status: string | null;
  created_at: string;
}

export interface UserStatisticsData {
  totalScanned: number;
  totalSubmitted: number;
  submissionsCount: number;
  totalVerified: number;
  totalProcessed: number;
  totalPending: number;
  totalManualReview: number;
  /** Verified-only category counts (confirmed contributions). */
  verifiedByCategory: CategoryBreakdown;
  verifiedCategoryPercentages: CategoryBreakdown;
  /** All scanned items category counts (initial AI recommendations only). */
  scannedByCategory: CategoryBreakdown;
  scannedCategoryPercentages: CategoryBreakdown;
  timeline: TimelineMonthData[];
  totalPoints: number;
  pointsPerVerifiedItem: number;
  pointHistory: PointHistoryItem[];
}

export type LeaderboardScope = "monthly" | "all_time";

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  username: string;
  avatar_url: string | null;
  country: string;
  verified_count: number;
  total_entries: number;
  period_month_utc: string | null;
}

export interface MyLeaderboardStanding {
  rank: number | null;
  user_id: string;
  username: string;
  avatar_url: string | null;
  country: string;
  verified_count: number;
  total_entries: number;
  period_month_utc: string | null;
}

export interface LeaderboardPageResult {
  scope: LeaderboardScope;
  periodMonthUtc: string | null;
  totalEntries: number;
  entries: LeaderboardEntry[];
  currentUser: MyLeaderboardStanding | null;
}

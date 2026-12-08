import { supabase } from "../lib/supabase";
import type {
  LeaderboardEntry,
  LeaderboardPageResult,
  LeaderboardScope,
  MyLeaderboardStanding,
} from "../types/stats";

function requireClient() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
    );
  }
  return supabase;
}

export function formatUtcMonthLabel(yyyyMm: string | null): string {
  const now = new Date();
  const [yStr, mStr] = (
    yyyyMm ||
    `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`
  ).split("-");
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  if (Number.isNaN(year) || Number.isNaN(month)) return yyyyMm || "Current Month";
  return new Date(Date.UTC(year, month, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export async function fetchGlobalLeaderboard(params: {
  scope: LeaderboardScope;
  limit: number;
  offset: number;
  isAuthenticated: boolean;
}): Promise<LeaderboardPageResult> {
  const { scope, limit, offset, isAuthenticated } = params;
  const client = requireClient();

  const [lbRes, meRes] = await Promise.all([
    client.rpc("get_global_leaderboard", {
      p_scope: scope,
      p_limit: limit,
      p_offset: offset,
    }),
    isAuthenticated
      ? client.rpc("get_my_leaderboard_rank", { p_scope: scope })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (lbRes.error) {
    const msg = (lbRes.error.message || "").toLowerCase();
    if (
      lbRes.error.code === "PGRST202" ||
      msg.includes("get_global_leaderboard") ||
      msg.includes("could not find the function")
    ) {
      throw new Error(
        "Leaderboard database function is not installed yet. Run supabase/migrations/004_statistics_points_leaderboard.sql in Supabase SQL Editor.",
      );
    }
    throw new Error(
      lbRes.error.message || "Could not load the global leaderboard.",
    );
  }

  const rawEntries = (lbRes.data ?? []) as Record<string, unknown>[];
  const entries: LeaderboardEntry[] = rawEntries.map((r) => ({
    rank: Number(r.rank),
    user_id: String(r.user_id),
    username: String(r.username),
    avatar_url: (r.avatar_url as string | null) ?? null,
    country: String(r.country || "Indonesia"),
    verified_count: Number(r.verified_count ?? 0),
    total_entries: Number(r.total_entries ?? 0),
    period_month_utc: (r.period_month_utc as string | null) ?? null,
  }));

  let currentUser: MyLeaderboardStanding | null = null;
  if (!meRes.error && Array.isArray(meRes.data) && meRes.data.length > 0) {
    const row = meRes.data[0] as Record<string, unknown>;
    currentUser = {
      rank: row.rank !== null && row.rank !== undefined ? Number(row.rank) : null,
      user_id: String(row.user_id),
      username: String(row.username),
      avatar_url: (row.avatar_url as string | null) ?? null,
      country: String(row.country || "Indonesia"),
      verified_count: Number(row.verified_count ?? 0),
      total_entries: Number(row.total_entries ?? 0),
      period_month_utc: (row.period_month_utc as string | null) ?? null,
    };
  }

  const totalEntries =
    entries.length > 0
      ? entries[0].total_entries
      : (currentUser?.total_entries ?? 0);

  const periodMonthUtc =
    scope === "monthly"
      ? (entries[0]?.period_month_utc ??
        currentUser?.period_month_utc ??
        `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`)
      : null;

  return {
    scope,
    periodMonthUtc,
    totalEntries,
    entries,
    currentUser,
  };
}

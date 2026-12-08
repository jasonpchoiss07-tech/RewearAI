import { supabase } from "../lib/supabase";
import type { Category } from "../types/analysis";
import type {
  CategoryBreakdown,
  PointHistoryItem,
  TimelineMonthData,
  UserStatisticsData,
} from "../types/stats";

const CONFIRMED_STATUSES = new Set(["verified", "processed"]);

function requireClient() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
    );
  }
  return supabase;
}

function toUtcMonthKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function buildLastMonthsUtc(count = 6): TimelineMonthData[] {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth(); // 0..11
  const out: TimelineMonthData[] = [];

  for (let i = 0; i < count; i += 1) {
    const dt = new Date(Date.UTC(year, month, 1));
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    const label = dt.toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    out.push({ monthUtc: key, label, scanned: 0, verified: 0 });
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }
  return out.reverse();
}

function computePercentages(counts: CategoryBreakdown): CategoryBreakdown {
  const total = counts.DONATE + counts.REPAIR + counts.RECYCLE;
  if (total === 0) return { DONATE: 0, REPAIR: 0, RECYCLE: 0 };
  return {
    DONATE: Number(((counts.DONATE / total) * 100).toFixed(1)),
    REPAIR: Number(((counts.REPAIR / total) * 100).toFixed(1)),
    RECYCLE: Number(((counts.RECYCLE / total) * 100).toFixed(1)),
  };
}

interface RawClothingRow {
  id: string;
  submission_id: string | null;
  recommended_action: Category | null;
  verification_status: string;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchUserStatistics(
  userId: string,
): Promise<UserStatisticsData> {
  const client = requireClient();

  const [profileRes, itemsRes, subsRes, rulesRes] = await Promise.all([
    client
      .from("profiles")
      .select("total_points")
      .eq("id", userId)
      .maybeSingle(),
    client
      .from("clothing_items")
      .select(
        "id,submission_id,recommended_action,verification_status,verified_at,created_at,updated_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    client
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
    client
      .from("point_rules")
      .select("points")
      .eq("rule_key", "verified_clothing_item")
      .maybeSingle(),
  ]);

  if (itemsRes.error) {
    throw new Error(
      itemsRes.error.message || "Could not load clothing statistics.",
    );
  }

  // Fetch complete point history (gracefully handle pre-migration-004 transaction_type column)
  let rawPoints: Record<string, unknown>[] = [];
  const pointsWithType = await client
    .from("point_transactions")
    .select(
      "id,points,reason,category,transaction_type,clothing_item_id,created_at",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (!pointsWithType.error && pointsWithType.data) {
    rawPoints = pointsWithType.data as Record<string, unknown>[];
  } else {
    const fallbackPoints = await client
      .from("point_transactions")
      .select("id,points,reason,category,clothing_item_id,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (fallbackPoints.error) {
      throw new Error(
        fallbackPoints.error.message || "Could not load point transactions.",
      );
    }
    rawPoints = (fallbackPoints.data ?? []) as Record<string, unknown>[];
  }

  const items = (itemsRes.data ?? []) as RawClothingRow[];
  const itemById = new Map<string, RawClothingRow>(
    items.map((row) => [row.id, row]),
  );

  // Deduplicate by id
  const uniqueItems = Array.from(itemById.values());

  const totalScanned = uniqueItems.length;
  const totalSubmitted = uniqueItems.filter(
    (i) =>
      Boolean(i.submission_id) ||
      i.verification_status === "submitted" ||
      CONFIRMED_STATUSES.has(i.verification_status),
  ).length;
  const verifiedItems = uniqueItems.filter((i) =>
    CONFIRMED_STATUSES.has(i.verification_status),
  );
  const totalVerified = verifiedItems.length;
  const totalProcessed = uniqueItems.filter(
    (i) => i.verification_status === "processed",
  ).length;
  const totalPending = uniqueItems.filter(
    (i) => i.verification_status === "pending",
  ).length;
  const totalManualReview = uniqueItems.filter(
    (i) =>
      i.recommended_action === "NEEDS_MANUAL_REVIEW" ||
      i.verification_status === "needs_manual_review",
  ).length;

  const verifiedByCategory: CategoryBreakdown = {
    DONATE: 0,
    REPAIR: 0,
    RECYCLE: 0,
  };
  for (const item of verifiedItems) {
    if (item.recommended_action === "DONATE") verifiedByCategory.DONATE += 1;
    else if (item.recommended_action === "REPAIR") verifiedByCategory.REPAIR += 1;
    else if (item.recommended_action === "RECYCLE") verifiedByCategory.RECYCLE += 1;
  }

  const scannedByCategory: CategoryBreakdown = {
    DONATE: 0,
    REPAIR: 0,
    RECYCLE: 0,
  };
  for (const item of uniqueItems) {
    if (item.recommended_action === "DONATE") scannedByCategory.DONATE += 1;
    else if (item.recommended_action === "REPAIR") scannedByCategory.REPAIR += 1;
    else if (item.recommended_action === "RECYCLE") scannedByCategory.RECYCLE += 1;
  }

  const timeline = buildLastMonthsUtc(6);
  const timelineByKey = new Map<string, TimelineMonthData>(
    timeline.map((m) => [m.monthUtc, m]),
  );

  for (const item of uniqueItems) {
    const scanKey = toUtcMonthKey(item.created_at);
    if (scanKey && timelineByKey.has(scanKey)) {
      timelineByKey.get(scanKey)!.scanned += 1;
    }
    if (CONFIRMED_STATUSES.has(item.verification_status)) {
      const verKey = toUtcMonthKey(
        item.verified_at || item.updated_at || item.created_at,
      );
      if (verKey && timelineByKey.has(verKey)) {
        timelineByKey.get(verKey)!.verified += 1;
      }
    }
  }

  const pointHistory: PointHistoryItem[] = rawPoints.map((row) => {
    const itemId = (row.clothing_item_id as string | null) ?? null;
    const related = itemId ? itemById.get(itemId) : undefined;
    const txType =
      row.transaction_type === "BONUS" || row.transaction_type === "ADJUSTMENT"
        ? row.transaction_type
        : "VERIFICATION_REWARD";

    return {
      id: String(row.id),
      points: Number(row.points ?? 0),
      reason: String(row.reason ?? "Point transaction"),
      category: (row.category as PointHistoryItem["category"]) ?? null,
      transaction_type: txType,
      clothing_item_id: itemId,
      related_item_action: related?.recommended_action ?? null,
      related_item_status: related?.verification_status ?? null,
      created_at: String(row.created_at),
    };
  });

  const pointsPerVerifiedItem =
    !rulesRes.error && rulesRes.data?.points
      ? Number(rulesRes.data.points)
      : 10;

  return {
    totalScanned,
    totalSubmitted,
    submissionsCount: subsRes.count ?? 0,
    totalVerified,
    totalProcessed,
    totalPending,
    totalManualReview,
    verifiedByCategory,
    verifiedCategoryPercentages: computePercentages(verifiedByCategory),
    scannedByCategory,
    scannedCategoryPercentages: computePercentages(scannedByCategory),
    timeline,
    totalPoints: Number(profileRes.data?.total_points ?? 0),
    pointsPerVerifiedItem,
    pointHistory,
  };
}

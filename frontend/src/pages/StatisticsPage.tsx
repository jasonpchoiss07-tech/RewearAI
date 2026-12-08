import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Award,
  BarChart3,
  Camera,
  CheckCircle2,
  HeartHandshake,
  Info,
  Loader2,
  PackageCheck,
  Recycle,
  RefreshCw,
  Send,
  ShieldCheck,
  Trophy,
  Wrench,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";
import { useAuth } from "../context/AuthContext";
import { fetchUserStatistics } from "../services/statisticsService";
import type { UserStatisticsData } from "../types/stats";

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

const TX_TYPE_LABELS: Record<string, string> = {
  VERIFICATION_REWARD: "Verification Reward",
  BONUS: "Bonus",
  ADJUSTMENT: "Adjustment",
};

export default function StatisticsPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<UserStatisticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [breakdownView, setBreakdownView] = useState<"verified" | "scanned">(
    "verified",
  );
  const [showAllPoints, setShowAllPoints] = useState(false);

  const loadStats = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchUserStatistics(user.id);
      setStats(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load your statistics.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (loading) {
    return (
      <section className="section flex min-h-[50vh] items-center justify-center py-16">
        <div className="flex items-center gap-3 text-sm font-medium text-muted">
          <Loader2
            className="h-5 w-5 animate-spin text-forest"
            aria-hidden="true"
          />
          <span>Calculating your statistics from Supabase...</span>
        </div>
      </section>
    );
  }

  if (error || !stats) {
    return (
      <section className="section py-16">
        <div className="card mx-auto max-w-lg border border-recycle/30 p-8 text-center">
          <AlertCircle
            className="mx-auto h-10 w-10 text-recycle"
            aria-hidden="true"
          />
          <h1 className="mt-3 text-xl font-bold text-charcoal">
            Could Not Load Statistics
          </h1>
          <p className="mt-2 text-sm text-muted">
            {error || "An unexpected error occurred."}
          </p>
          <button
            type="button"
            onClick={() => void loadStats()}
            className="btn-primary mt-5 text-sm"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try Again
          </button>
        </div>
      </section>
    );
  }

  const activeCounts =
    breakdownView === "verified"
      ? stats.verifiedByCategory
      : stats.scannedByCategory;
  const activePercentages =
    breakdownView === "verified"
      ? stats.verifiedCategoryPercentages
      : stats.scannedCategoryPercentages;

  const maxTimelineValue = Math.max(
    1,
    ...stats.timeline.map((m) => Math.max(m.scanned, m.verified)),
  );

  const visibleTransactions = showAllPoints
    ? stats.pointHistory
    : stats.pointHistory.slice(0, 5);

  return (
    <section className="section py-6 sm:py-10 lg:py-14">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              Personal Impact &amp; Points
            </p>
            <h1 className="mt-1 text-2xl font-bold text-charcoal sm:text-4xl">
              Your Statistics Dashboard
            </h1>
            <p className="mt-2 max-w-2xl text-xs text-muted sm:text-sm">
              Live totals calculated from your Supabase records. Only{" "}
              <strong className="text-charcoal">verified</strong> clothing counts
              as a confirmed contribution and earns points.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
            <Link to="/scan" className="btn-primary px-4 py-2.5 text-xs">
              Scan Clothes
            </Link>
            <Link to="/leaderboard" className="btn-secondary px-4 py-2.5 text-xs">
              <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Leaderboard
            </Link>
          </div>
        </div>

        {/* 4-Stage Lifecycle Summary Cards (Scanned vs Submitted vs Verified vs Processed) */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted sm:text-xs">
                1. Scanned
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-beige/30 text-charcoal sm:h-8 sm:w-8">
                <Camera className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2.5 font-heading text-2xl font-extrabold text-charcoal sm:mt-3 sm:text-3xl">
              {stats.totalScanned}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted sm:text-xs">
              Analyzed by AI in scan sessions. Not yet confirmed contributions.
            </p>
          </div>

          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted sm:text-xs">
                2. Submitted
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-repair/15 text-repair sm:h-8 sm:w-8">
                <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2.5 font-heading text-2xl font-extrabold text-charcoal sm:mt-3 sm:text-3xl">
              {stats.totalSubmitted}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted sm:text-xs">
              Attached to collection or handover requests ({stats.submissionsCount}{" "}
              {stats.submissionsCount === 1 ? "request" : "requests"}).
            </p>
          </div>

          <div className="card border-2 border-forest/30 bg-forest/[0.03] p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-[11px] font-bold uppercase tracking-wider text-forest sm:text-xs">
                3. Verified
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-forest text-offwhite sm:h-8 sm:w-8">
                <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2.5 font-heading text-2xl font-extrabold text-forest sm:mt-3 sm:text-3xl">
              {stats.totalVerified}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-charcoal/80 sm:text-xs">
              Physically checked &amp; accepted.{" "}
              <strong>Confirmed contributions</strong> counted on leaderboards.
            </p>
          </div>

          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-[11px] font-bold uppercase tracking-wider text-donate sm:text-xs">
                4. Processed
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-donate/15 text-donate sm:h-8 sm:w-8">
                <PackageCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2.5 font-heading text-2xl font-extrabold text-charcoal sm:mt-3 sm:text-3xl">
              {stats.totalProcessed}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted sm:text-xs">
              Verified garments that completed donation, repair, or recycling.
            </p>
          </div>
        </div>

        {/* Category Breakdown & Contribution Timeline */}
        <div className="grid gap-5 sm:gap-6 lg:grid-cols-12">
          {/* Category Breakdown with Verified vs Scanned Toggle */}
          <div className="card border border-charcoal/10 p-4 sm:p-6 lg:col-span-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <div>
                <h2 className="font-heading text-base font-bold text-charcoal sm:text-lg">
                  Category Breakdown
                </h2>
                <p className="text-xs text-muted">
                  {breakdownView === "verified"
                    ? "Confirmed verified contributions by category"
                    : "All AI-scanned items (initial recommendations only)"}
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Category breakdown scope"
                className="grid w-full grid-cols-2 rounded-full bg-offwhite p-1 text-xs font-semibold sm:inline-flex sm:w-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={breakdownView === "verified"}
                  onClick={() => setBreakdownView("verified")}
                  className={`rounded-full px-3 py-1.5 transition sm:py-1 ${
                    breakdownView === "verified"
                      ? "bg-forest text-offwhite"
                      : "text-muted hover:text-charcoal"
                  }`}
                >
                  Verified ({stats.totalVerified})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={breakdownView === "scanned"}
                  onClick={() => setBreakdownView("scanned")}
                  className={`rounded-full px-3 py-1.5 transition sm:py-1 ${
                    breakdownView === "scanned"
                      ? "bg-charcoal text-offwhite"
                      : "text-muted hover:text-charcoal"
                  }`}
                >
                  Scanned ({stats.totalScanned})
                </button>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              {/* DONATE */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 font-semibold text-charcoal">
                    <HeartHandshake
                      className="h-4 w-4 text-donate"
                      aria-hidden="true"
                    />
                    DONATE
                  </span>
                  <span className="font-heading text-sm font-bold text-charcoal">
                    {activeCounts.DONATE} items{" "}
                    <span className="text-xs font-medium text-muted">
                      ({activePercentages.DONATE.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-offwhite">
                  <div
                    className="h-full rounded-full bg-donate transition-all duration-300"
                    style={{ width: `${activePercentages.DONATE}%` }}
                  />
                </div>
              </div>

              {/* REPAIR */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 font-semibold text-charcoal">
                    <Wrench
                      className="h-4 w-4 text-repair"
                      aria-hidden="true"
                    />
                    REPAIR
                  </span>
                  <span className="font-heading text-sm font-bold text-charcoal">
                    {activeCounts.REPAIR} items{" "}
                    <span className="text-xs font-medium text-muted">
                      ({activePercentages.REPAIR.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-offwhite">
                  <div
                    className="h-full rounded-full bg-repair transition-all duration-300"
                    style={{ width: `${activePercentages.REPAIR}%` }}
                  />
                </div>
              </div>

              {/* RECYCLE */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 font-semibold text-charcoal">
                    <Recycle
                      className="h-4 w-4 text-recycle"
                      aria-hidden="true"
                    />
                    RECYCLE
                  </span>
                  <span className="font-heading text-sm font-bold text-charcoal">
                    {activeCounts.RECYCLE} items{" "}
                    <span className="text-xs font-medium text-muted">
                      ({activePercentages.RECYCLE.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-offwhite">
                  <div
                    className="h-full rounded-full bg-recycle transition-all duration-300"
                    style={{ width: `${activePercentages.RECYCLE}%` }}
                  />
                </div>
              </div>
            </div>

            {stats.totalManualReview > 0 && (
              <p className="mt-5 rounded-xl bg-offwhite/70 px-3.5 py-2.5 text-xs text-muted">
                Note: <strong className="text-charcoal">{stats.totalManualReview}</strong>{" "}
                additional item(s) are currently flagged for{" "}
                <strong>NEEDS MANUAL REVIEW</strong> and excluded from the three
                primary category percentages until assessed.
              </p>
            )}
          </div>

          {/* Contribution History Over Time (Last 6 UTC Months) */}
          <div className="card border border-charcoal/10 p-4 sm:p-6 lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-heading text-base font-bold text-charcoal sm:text-lg">
                  <BarChart3 className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                  Contribution History (UTC)
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Last 6 calendar months &mdash; verified contributions vs scanned items
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-forest" />
                  Verified
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-beige" />
                  Scanned
                </span>
              </div>
            </div>

            <div className="mt-5 flex h-48 items-end justify-between gap-1.5 border-b border-charcoal/10 pb-3 pt-4 sm:mt-6 sm:h-52 sm:gap-2">
              {stats.timeline.map((point) => {
                const verPct = Math.round(
                  (point.verified / maxTimelineValue) * 100,
                );
                const scanPct = Math.round(
                  (point.scanned / maxTimelineValue) * 100,
                );
                return (
                  <div
                    key={point.monthUtc}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                  >
                    <div className="flex h-36 w-full items-end justify-center gap-1 sm:h-40 sm:gap-1.5">
                      <div className="flex h-full flex-col items-center justify-end">
                        <span className="mb-1 text-[10px] font-bold text-forest">
                          {point.verified > 0 ? point.verified : ""}
                        </span>
                        <div
                          className="w-3 rounded-t-md bg-forest transition-all duration-300 sm:w-5"
                          style={{
                            height: point.verified > 0 ? `${Math.max(8, verPct)}%` : "3px",
                            opacity: point.verified > 0 ? 1 : 0.2,
                          }}
                          title={`${point.label}: ${point.verified} verified`}
                        />
                      </div>
                      <div className="flex h-full flex-col items-center justify-end">
                        <span className="mb-1 text-[10px] font-medium text-muted">
                          {point.scanned > 0 ? point.scanned : ""}
                        </span>
                        <div
                          className="w-3 rounded-t-md bg-beige transition-all duration-300 sm:w-5"
                          style={{
                            height: point.scanned > 0 ? `${Math.max(8, scanPct)}%` : "3px",
                            opacity: point.scanned > 0 ? 1 : 0.25,
                          }}
                          title={`${point.label}: ${point.scanned} scanned`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex justify-between gap-2 text-center text-[11px] font-medium text-muted">
              {stats.timeline.map((point) => (
                <span key={point.monthUtc} className="flex-1 truncate">
                  {point.label.split(" ")[0]}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Point System & Point History Section */}
        <section
          id="points"
          aria-label="Points and point history"
          className="card border border-charcoal/10 p-4 sm:p-6 lg:p-8"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-charcoal/10 pb-5 sm:flex-row sm:items-center sm:pb-6">
            <div>
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                <h2 className="font-heading text-lg font-bold text-charcoal sm:text-xl">
                  Points &amp; Point History
                </h2>
              </div>
              <p className="mt-1 text-xs text-muted">
                Rule: <strong>1 physically verified clothing item = {stats.pointsPerVerifiedItem} points</strong>{" "}
                (awarded once per item by server-side verification).
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl bg-forest px-4 py-3 text-offwhite sm:justify-start sm:px-5">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-offwhite/75">
                  Total Points
                </p>
                <p className="font-heading text-2xl font-extrabold">
                  {stats.totalPoints}{" "}
                  <span className="text-xs font-medium text-beige">pts</span>
                </p>
              </div>
              <ShieldCheck
                className="h-7 w-7 shrink-0 text-beige"
                aria-hidden="true"
              />
            </div>
          </div>

          <div
            role="note"
            className="mt-5 flex gap-3 rounded-xl border border-beige bg-beige/20 p-4 text-xs leading-relaxed text-charcoal"
          >
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-forest"
              aria-hidden="true"
            />
            <p>
              Points are <strong>never</strong> awarded for uploading photos,
              scanning clothing, creating a scan session, or submitting an
              unverified collection request. Transactions are read-only and
              protected against duplicate awards.
            </p>
          </div>

          {stats.pointHistory.length === 0 ? (
            <div className="mt-6 rounded-2xl bg-offwhite/70 p-8 text-center">
              <p className="font-heading text-base font-bold text-charcoal">
                No Point Transactions Yet
              </p>
              <p className="mt-1.5 text-sm text-muted">
                Once your handed-over clothing items are physically verified,
                each verified item will appear here with +{stats.pointsPerVerifiedItem}{" "}
                points.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile card list (no horizontal scroll) */}
              <ul className="mt-5 space-y-3 md:hidden">
                {visibleTransactions.map((tx) => (
                  <li
                    key={tx.id}
                    className="rounded-xl border border-charcoal/10 bg-offwhite/40 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-charcoal">
                          {tx.reason}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {formatDateTime(tx.created_at)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-heading text-sm font-bold ${
                          tx.points >= 0 ? "text-donate" : "text-recycle"
                        }`}
                      >
                        {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-charcoal">
                        {TX_TYPE_LABELS[tx.transaction_type] ||
                          tx.transaction_type}
                      </span>
                      {tx.related_item_action ? (
                        <CategoryBadge category={tx.related_item_action} />
                      ) : tx.clothing_item_id ? (
                        <span className="font-mono text-[11px] text-muted">
                          #{tx.clothing_item_id.slice(0, 8)}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>

              {/* Desktop table */}
              <div className="mt-6 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-charcoal/10 text-xs uppercase tracking-wider text-muted">
                      <th className="pb-3 font-semibold">Date</th>
                      <th className="pb-3 font-semibold">Description</th>
                      <th className="pb-3 font-semibold">Type</th>
                      <th className="pb-3 font-semibold">Related Item</th>
                      <th className="pb-3 text-right font-semibold">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-charcoal/10">
                    {visibleTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="whitespace-nowrap py-3.5 text-xs text-muted">
                          {formatDateTime(tx.created_at)}
                        </td>
                        <td className="py-3.5 pr-4 font-medium text-charcoal">
                          {tx.reason}
                        </td>
                        <td className="whitespace-nowrap py-3.5 text-xs text-muted">
                          <span className="rounded-full bg-offwhite px-2.5 py-1 font-medium text-charcoal">
                            {TX_TYPE_LABELS[tx.transaction_type] ||
                              tx.transaction_type}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3.5 text-xs">
                          {tx.related_item_action ? (
                            <CategoryBadge category={tx.related_item_action} />
                          ) : tx.clothing_item_id ? (
                            <span className="font-mono text-[11px] text-muted">
                              #{tx.clothing_item_id.slice(0, 8)}
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td
                          className={`whitespace-nowrap py-3.5 text-right font-heading font-bold ${
                            tx.points >= 0 ? "text-donate" : "text-recycle"
                          }`}
                        >
                          {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {stats.pointHistory.length > 5 && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllPoints((prev) => !prev)}
                    className="btn-secondary px-5 py-2 text-xs"
                  >
                    {showAllPoints
                      ? "Show Recent Only"
                      : `View Complete History (${stats.pointHistory.length} transactions)`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}

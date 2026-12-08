import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Crown,
  Globe,
  Info,
  Loader2,
  Medal,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  fetchGlobalLeaderboard,
  formatUtcMonthLabel,
} from "../services/leaderboardService";
import type {
  LeaderboardEntry,
  LeaderboardPageResult,
  LeaderboardScope,
} from "../types/stats";

const PAGE_SIZE = 20;

function AvatarCircle({
  username,
  avatarUrl,
  size = "md",
}: {
  username: string;
  avatarUrl: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const dims =
    size === "lg"
      ? "h-16 w-16 text-xl"
      : size === "sm"
        ? "h-9 w-9 text-xs"
        : "h-12 w-12 text-base";

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={`@${username}`}
        className={`${dims} shrink-0 rounded-full border-2 border-offwhite object-cover`}
      />
    );
  }
  return (
    <span
      className={`${dims} flex shrink-0 items-center justify-center rounded-full bg-forest font-heading font-bold text-offwhite`}
    >
      {(username || "U").charAt(0).toUpperCase()}
    </span>
  );
}

export default function LeaderboardPage() {
  const { user, isConfigured } = useAuth();
  const [scope, setScope] = useState<LeaderboardScope>("monthly");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<LeaderboardPageResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      setError(
        "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchGlobalLeaderboard({
        scope,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        isAuthenticated: Boolean(user),
      });
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load leaderboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [scope, page, user, isConfigured]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const handleScopeChange = (nextScope: LeaderboardScope) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setPage(0);
  };

  const entries = result?.entries ?? [];
  const totalEntries = result?.totalEntries ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalEntries / PAGE_SIZE));

  // Show Top 3 podium only on page 1
  const topThree: LeaderboardEntry[] = page === 0 ? entries.slice(0, 3) : [];
  const tableEntries: LeaderboardEntry[] = page === 0 ? entries.slice(3) : entries;

  const currentStanding = result?.currentUser ?? null;

  return (
    <section className="section py-6 sm:py-10 lg:py-14">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              Global Community Impact
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-charcoal sm:gap-2.5 sm:text-4xl">
              <Trophy className="h-6 w-6 shrink-0 text-forest sm:h-8 sm:w-8" aria-hidden="true" />
              Global Leaderboard
            </h1>
            <p className="mt-2 max-w-2xl text-xs text-muted sm:text-sm">
              Rankings are calculated strictly from{" "}
              <strong className="text-charcoal">
                verified clothing item contributions
              </strong>{" "}
              &mdash; never from scan counts, uploaded photos, unverified
              submissions, or points.
            </p>
          </div>

          {/* Monthly vs All-Time Tabs */}
          <div
            role="tablist"
            aria-label="Leaderboard timeframe"
            className="grid w-full grid-cols-2 rounded-full border border-charcoal/10 bg-white p-1 shadow-card sm:inline-flex sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scope === "monthly"}
              onClick={() => handleScopeChange("monthly")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                scope === "monthly"
                  ? "bg-forest text-offwhite"
                  : "text-muted hover:text-charcoal"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Monthly
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === "all_time"}
              onClick={() => handleScopeChange("all_time")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                scope === "all_time"
                  ? "bg-forest text-offwhite"
                  : "text-muted hover:text-charcoal"
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              All-Time
            </button>
          </div>
        </div>

        {/* Active period banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-charcoal/10 bg-white px-4 py-3 text-xs sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2 text-charcoal">
            <ShieldCheck className="h-4 w-4 text-forest" aria-hidden="true" />
            {scope === "monthly" ? (
              <span>
                Showing verified contributions for{" "}
                <strong>
                  {formatUtcMonthLabel(result?.periodMonthUtc ?? null)} (UTC)
                </strong>
                . Resets automatically each calendar month.
              </span>
            ) : (
              <span>
                Showing <strong>All-Time</strong> verified clothing
                contributions across every month. Never resets.
              </span>
            )}
          </div>
          <span className="font-heading font-semibold text-muted">
            {totalEntries} ranked{" "}
            {totalEntries === 1 ? "contributor" : "contributors"}
          </span>
        </div>

        {/* Current User Standing Highlight Card */}
        {currentStanding && (
          <div className="rounded-2xl border-2 border-forest bg-forest p-4 text-offwhite shadow-soft sm:p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex min-w-0 items-center gap-3.5">
                <AvatarCircle
                  username={currentStanding.username}
                  avatarUrl={currentStanding.avatar_url}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-beige">
                    Your {scope === "monthly" ? "Monthly" : "All-Time"} Ranking
                  </p>
                  <p className="truncate font-heading text-lg font-bold">
                    @{currentStanding.username}
                  </p>
                  <p className="text-xs text-offwhite/80">
                    {currentStanding.country}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center sm:gap-6">
                <div className="rounded-xl bg-offwhite/10 px-3.5 py-2.5 sm:bg-transparent sm:p-0">
                  <p className="text-[11px] uppercase tracking-wider text-offwhite/75">
                    Rank
                  </p>
                  <p className="font-heading text-xl font-extrabold text-beige sm:text-2xl">
                    {currentStanding.rank !== null
                      ? `#${currentStanding.rank}`
                      : "Unranked"}
                  </p>
                </div>
                <div className="rounded-xl bg-offwhite/10 px-3.5 py-2.5 sm:bg-transparent sm:p-0">
                  <p className="text-[11px] uppercase tracking-wider text-offwhite/75">
                    Verified Items
                  </p>
                  <p className="font-heading text-xl font-extrabold sm:text-2xl">
                    {currentStanding.verified_count}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="card flex min-h-[260px] items-center justify-center border border-charcoal/10 p-10">
            <div className="flex items-center gap-3 text-sm font-medium text-muted">
              <Loader2
                className="h-5 w-5 animate-spin text-forest"
                aria-hidden="true"
              />
              <span>Loading global leaderboard...</span>
            </div>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div
            role="alert"
            className="card border border-recycle/30 p-8 text-center"
          >
            <AlertCircle
              className="mx-auto h-10 w-10 text-recycle"
              aria-hidden="true"
            />
            <h2 className="mt-3 font-heading text-lg font-bold text-charcoal">
              Leaderboard Unavailable
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted">{error}</p>
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              className="btn-primary mt-5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && entries.length === 0 && (
          <div className="card border border-charcoal/10 p-10 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest/10 text-forest">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-heading text-xl font-bold text-charcoal">
              No Verified Contributions{" "}
              {scope === "monthly" ? "This Month Yet" : "Yet"}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              {scope === "monthly"
                ? `No clothing items have been physically verified in ${formatUtcMonthLabel(result?.periodMonthUtc ?? null)} (UTC) yet.`
                : "No clothing items have been physically verified yet."}{" "}
              Scanning or uploading items alone does not add users to the
              leaderboard.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/scan" className="btn-primary text-sm">
                Scan Your Clothes
              </Link>
              <Link to="/statistics" className="btn-secondary text-sm">
                View Your Statistics
              </Link>
            </div>
          </div>
        )}

        {/* Top 3 Podium Presentation (#1, #2, #3 on mobile; #2, #1, #3 podium on md+) */}
        {!loading && !error && topThree.length > 0 && (
          <div
            aria-label="Top 3 contributors"
            className="grid gap-3.5 sm:gap-4 md:grid-cols-3 md:items-end"
          >
            {topThree.map((entry) => {
              const isFirst = entry.rank === 1;
              const isMe = user?.id === entry.user_id;
              const podiumOrder =
                entry.rank === 1
                  ? "md:order-2"
                  : entry.rank === 2
                    ? "md:order-1"
                    : "md:order-3";
              const medalColor =
                entry.rank === 1
                  ? "bg-beige text-charcoal"
                  : entry.rank === 2
                    ? "bg-charcoal/10 text-charcoal"
                    : "bg-repair/15 text-repair";

              return (
                <article
                  key={entry.user_id}
                  className={`card relative flex flex-col items-center p-5 text-center transition sm:p-6 ${podiumOrder} ${
                    isFirst
                      ? "border-2 border-forest md:pb-8 md:pt-8"
                      : "border border-charcoal/10"
                  } ${isMe ? "ring-2 ring-beige ring-offset-2 ring-offset-offwhite" : ""}`}
                >
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-heading text-xs font-bold ${medalColor}`}
                  >
                    {isFirst ? (
                      <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Medal className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Rank #{entry.rank}
                  </span>

                  <div className="mt-3.5 sm:mt-4">
                    <AvatarCircle
                      username={entry.username}
                      avatarUrl={entry.avatar_url}
                      size={isFirst ? "lg" : "md"}
                    />
                  </div>

                  <h2 className="mt-3 max-w-full truncate font-heading text-base font-bold text-charcoal sm:text-lg">
                    @{entry.username}
                    {isMe && (
                      <span className="ml-1.5 rounded-full bg-forest/10 px-2 py-0.5 text-[10px] font-semibold text-forest">
                        You
                      </span>
                    )}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">{entry.country}</p>

                  <div className="mt-3.5 rounded-xl bg-offwhite/80 px-5 py-2 sm:mt-4 sm:py-2.5">
                    <p className="font-heading text-2xl font-extrabold text-forest">
                      {entry.verified_count}
                    </p>
                    <p className="text-[11px] font-medium text-muted">
                      verified{" "}
                      {entry.verified_count === 1 ? "item" : "items"}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Remaining Rankings */}
        {!loading && !error && tableEntries.length > 0 && (
          <div className="card overflow-hidden border border-charcoal/10">
            <div className="border-b border-charcoal/10 px-4 py-3.5 sm:px-5 sm:py-4">
              <h2 className="font-heading text-base font-bold text-charcoal">
                {page === 0 ? "All Other Contributors" : `Rankings — Page ${page + 1}`}
              </h2>
            </div>

            {/* Mobile compact ranked list (no horizontal scroll) */}
            <ul className="divide-y divide-charcoal/10 sm:hidden">
              {tableEntries.map((entry) => {
                const isMe = user?.id === entry.user_id;
                return (
                  <li
                    key={entry.user_id}
                    className={`flex items-center justify-between gap-3 px-4 py-3 ${
                      isMe ? "bg-forest/5" : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-8 shrink-0 font-heading text-sm font-bold text-charcoal">
                        #{entry.rank}
                      </span>
                      <AvatarCircle
                        username={entry.username}
                        avatarUrl={entry.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-charcoal">
                          @{entry.username}
                          {isMe && (
                            <span className="ml-1.5 rounded-full bg-forest px-1.5 py-0.5 text-[10px] font-semibold text-offwhite">
                              You
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {entry.country}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-heading text-base font-bold text-forest">
                        {entry.verified_count}
                      </p>
                      <p className="text-[10px] text-muted">verified</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Tablet/Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead>
                  <tr className="border-b border-charcoal/10 bg-offwhite/60 text-xs uppercase tracking-wider text-muted">
                    <th className="px-5 py-3 font-semibold">Rank</th>
                    <th className="px-5 py-3 font-semibold">Contributor</th>
                    <th className="px-5 py-3 font-semibold">Country</th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Verified Items
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-charcoal/10">
                  {tableEntries.map((entry) => {
                    const isMe = user?.id === entry.user_id;
                    return (
                      <tr
                        key={entry.user_id}
                        className={isMe ? "bg-forest/5 font-semibold" : ""}
                      >
                        <td className="whitespace-nowrap px-5 py-3.5 font-heading font-bold text-charcoal">
                          #{entry.rank}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <AvatarCircle
                              username={entry.username}
                              avatarUrl={entry.avatar_url}
                              size="sm"
                            />
                            <span className="font-medium text-charcoal">
                              @{entry.username}
                              {isMe && (
                                <span className="ml-2 rounded-full bg-forest px-2 py-0.5 text-[10px] font-semibold text-offwhite">
                                  You
                                </span>
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted">
                          {entry.country}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-heading font-bold text-forest">
                          {entry.verified_count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && totalPages > 1 && (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="btn-secondary px-4 py-2 text-xs"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>
            <span className="text-xs font-medium text-muted">
              Page {page + 1} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page + 1 >= totalPages}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Integrity footnote */}
        <div
          role="note"
          className="flex gap-2.5 rounded-xl border border-charcoal/10 bg-white px-4 py-3 text-xs text-muted"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
          <p>
            Leaderboard counts are computed directly from verified database
            records using UTC calendar months and cannot be edited by users.
          </p>
        </div>
      </div>
    </section>
  );
}

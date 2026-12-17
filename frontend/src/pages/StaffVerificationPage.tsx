import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";
import ItemStatusBadge from "../components/ItemStatusBadge";
import { useAuth } from "../context/AuthContext";
import {
  fetchStaffStatus,
  fetchStaffSubmissions,
  submitStaffItemVerification,
} from "../services/submissionService";
import type { Category, Condition } from "../types/analysis";
import type {
  StaffDecision,
  SubmissionClothingItem,
  SubmissionRecord,
} from "../types/submission";

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  { key: "submitted", label: "Submitted" },
  { key: "in_review", label: "In Review" },
  { key: "verified", label: "Verified" },
  { key: "collected", label: "Processed / Collected" },
] as const;

export default function StaffVerificationPage() {
  const { user } = useAuth();
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [isStaff, setIsStaff] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Per-item draft notes & overrides
  const [notesByItem, setNotesByItem] = useState<Record<string, string>>({});
  const [actionByItem, setActionByItem] = useState<Record<string, Category | "">>({});
  const [conditionByItem, setConditionByItem] = useState<Record<string, Condition | "">>({});
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const loadQueue = useCallback(async (filter: string) => {
    setLoadingQueue(true);
    setError(null);
    try {
      const rows = await fetchStaffSubmissions(filter);
      setSubmissions(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load verification queue.",
      );
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchStaffStatus()
      .then((res) => {
        if (!active) return;
        setIsStaff(res.is_staff);
        if (res.is_staff) {
          void loadQueue(statusFilter);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not verify staff access.",
        );
      })
      .finally(() => {
        if (active) setCheckingAccess(false);
      });

    return () => {
      active = false;
    };
  }, [loadQueue, statusFilter]);

  const handleDecision = async (
    item: SubmissionClothingItem,
    decision: StaffDecision,
  ) => {
    setBusyItemId(item.id);
    setError(null);
    setFeedback(null);

    try {
      const res = await submitStaffItemVerification(item.id, {
        decision,
        verified_condition: (conditionByItem[item.id] || item.predicted_condition || null) as Condition | null,
        verified_action: (actionByItem[item.id] || item.recommended_action || null) as Category | null,
        notes: notesByItem[item.id]?.trim() || undefined,
      });

      const ptsNote =
        res.points_delta > 0
          ? ` (+${res.points_delta} pts awarded)`
          : res.points_delta < 0
            ? ` (${res.points_delta} pts reversed)`
            : res.already_rewarded
              ? " (points already awarded previously — no duplicate)"
              : "";

      setFeedback(
        `Item #${item.id.slice(0, 8)} transitioned ${res.previous_status.toUpperCase()} → ${res.new_status.toUpperCase()}${ptsNote}.`,
      );
      await loadQueue(statusFilter);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Verification action failed.",
      );
    } finally {
      setBusyItemId(null);
    }
  };

  if (checkingAccess) {
    return (
      <section className="section flex min-h-[50vh] items-center justify-center py-16">
        <div className="flex items-center gap-3 text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-forest" />
          <span>Checking staff authorization...</span>
        </div>
      </section>
    );
  }

  if (!isStaff) {
    return (
      <section className="section py-16">
        <div className="card mx-auto max-w-lg border border-recycle/30 p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-recycle/10 text-recycle">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-heading text-2xl font-bold text-charcoal">
            Authorized Staff Access Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Physical clothing verification and point awarding are restricted to
            authorized ReWear AI staff accounts. Normal users cannot verify
            their own clothing or access this interface.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/profile" className="btn-primary text-sm">
              Go to Profile
            </Link>
            <Link to="/" className="btn-secondary text-sm">
              Back to Home
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section py-6 sm:py-10 lg:py-14">
      <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              <ShieldCheck className="h-4 w-4" />
              Authorized Staff Portal
            </p>
            <h1 className="mt-1 text-2xl font-bold text-charcoal sm:text-3xl">
              Physical Clothing Verification
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs text-muted sm:text-sm">
              Inspect physically handed-over garments, record notes, accept or
              reject items, and update processing status. Accepting an item
              atomically awards verification points once and updates both
              leaderboards.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadQueue(statusFilter)}
            className="btn-secondary w-full px-4 py-2 text-xs sm:w-auto sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Queue
          </button>
        </div>

        {/* Filter bar (horizontally scrollable on narrow mobile screens) */}
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition sm:py-1.5 ${
                statusFilter === f.key
                  ? "bg-forest text-offwhite"
                  : "border border-charcoal/15 bg-white text-charcoal hover:border-forest"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-donate/30 bg-donate/10 p-4 text-xs font-medium text-donate"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-recycle/30 bg-recycle/10 p-4 text-xs text-charcoal"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-recycle" />
            <span>{error}</span>
          </div>
        )}

        {loadingQueue ? (
          <div className="card flex min-h-[220px] items-center justify-center border border-charcoal/10 p-10">
            <Loader2 className="h-5 w-5 animate-spin text-forest" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="card border border-charcoal/10 p-10 text-center text-sm text-muted">
            No clothing submissions match this filter.
          </div>
        ) : (
          <div className="space-y-6">
            {submissions.map((sub) => {
              const isOwnSubmission = user?.id === sub.user_id;
              return (
                <article
                  key={sub.id}
                  className="card border border-charcoal/10 p-4 sm:p-6"
                >
                  <div className="flex flex-col justify-between gap-2 border-b border-charcoal/10 pb-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-heading text-lg font-bold text-charcoal">
                          Submission #{sub.id.slice(0, 8)}
                        </h2>
                        <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-xs font-bold uppercase text-forest">
                          {sub.status.replace(/_/g, " ")}
                        </span>
                        {sub.contributor_username && (
                          <span className="text-xs font-semibold text-muted">
                            by @{sub.contributor_username} ({sub.contributor_country || "—"})
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Handover: {sub.pickup_full_name} &middot;{" "}
                        {sub.pickup_whatsapp} &middot; {sub.pickup_address}
                      </p>
                    </div>
                  </div>

                  {isOwnSubmission && (
                    <p className="mt-3 rounded-xl border border-repair/30 bg-repair/10 px-3.5 py-2 text-xs text-charcoal">
                      <strong>Self-verification disabled:</strong> Another
                      authorized staff member must inspect your own submission.
                    </p>
                  )}

                  <div className="mt-5 grid gap-5 md:grid-cols-2">
                    {sub.items.map((item) => {
                      const isBusy = busyItemId === item.id;
                      const status = item.verification_status;
                      const canVerifyOrReject =
                        !isOwnSubmission &&
                        ["submitted", "pending", "scanned", "needs_manual_review"].includes(
                          status,
                        );
                      const canMarkProcessed =
                        !isOwnSubmission && status === "verified";
                      const canReverse =
                        !isOwnSubmission &&
                        (status === "verified" || status === "processed");

                      return (
                        <div
                          key={item.id}
                          className="flex flex-col rounded-2xl border border-charcoal/10 bg-offwhite/40 p-4"
                        >
                          <div className="flex gap-3 sm:gap-4">
                            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-charcoal/5 sm:h-28 sm:w-28">
                              {item.signed_url ? (
                                <img
                                  src={item.signed_url}
                                  alt="Submitted garment"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full items-center justify-center text-[11px] text-muted">
                                  No image
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <CategoryBadge
                                  category={
                                    item.recommended_action ??
                                    "NEEDS_MANUAL_REVIEW"
                                  }
                                />
                                <ItemStatusBadge status={status} />
                              </div>
                              <p className="text-xs text-charcoal">
                                AI condition:{" "}
                                <strong>
                                  {item.predicted_condition || "Pending"}
                                </strong>
                                {item.confidence !== null
                                  ? ` (${(item.confidence * 100).toFixed(0)}%)`
                                  : ""}
                              </p>
                              <p className="line-clamp-2 text-[11px] text-muted">
                                {item.explanation || "No AI explanation."}
                              </p>
                            </div>
                          </div>

                          {item.damage_signed_urls &&
                            item.damage_signed_urls.length > 0 && (
                              <div className="mt-3 rounded-xl border border-charcoal/10 bg-white/80 p-2.5">
                                <p className="text-[11px] font-semibold text-charcoal">
                                  Damage Close-Up Photos (
                                  {item.damage_signed_urls.length})
                                </p>
                                <div className="mt-1.5 flex gap-2 overflow-x-auto">
                                  {item.damage_signed_urls.map((url, idx) => (
                                    <a
                                      key={url}
                                      href={url}
                                      target="_blank"
                                      rel="noreferrer"
                                      title={`Inspect damage close-up #${idx + 1}`}
                                      className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-charcoal/15 bg-charcoal/5"
                                    >
                                      <img
                                        src={url}
                                        alt={`Damage close-up #${idx + 1}`}
                                        className="h-full w-full object-cover"
                                      />
                                      <span className="absolute left-1 top-1 rounded bg-charcoal/80 px-1 text-[9px] font-bold text-white">
                                        #{idx + 1}
                                      </span>
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                          {/* Inspection controls */}
                          <div className="mt-4 space-y-2.5 border-t border-charcoal/10 pt-3">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <select
                                aria-label="Verified condition override"
                                value={
                                  conditionByItem[item.id] ??
                                  item.predicted_condition ??
                                  ""
                                }
                                onChange={(e) =>
                                  setConditionByItem((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value as Condition | "",
                                  }))
                                }
                                disabled={isBusy || isOwnSubmission}
                                className="w-full rounded-lg border border-charcoal/15 bg-white px-2.5 py-2 text-sm sm:py-1.5 sm:text-xs"
                              >
                                <option value="">Condition (keep AI)</option>
                                <option value="GOOD">GOOD</option>
                                <option value="MINOR_DAMAGE">MINOR_DAMAGE</option>
                                <option value="SEVERE_DAMAGE">SEVERE_DAMAGE</option>
                              </select>

                              <select
                                aria-label="Verified category override"
                                value={
                                  actionByItem[item.id] ??
                                  item.recommended_action ??
                                  ""
                                }
                                onChange={(e) =>
                                  setActionByItem((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value as Category | "",
                                  }))
                                }
                                disabled={isBusy || isOwnSubmission}
                                className="w-full rounded-lg border border-charcoal/15 bg-white px-2.5 py-2 text-sm sm:py-1.5 sm:text-xs"
                              >
                                <option value="">Action (keep AI)</option>
                                <option value="DONATE">DONATE</option>
                                <option value="REPAIR">REPAIR</option>
                                <option value="RECYCLE">RECYCLE</option>
                              </select>
                            </div>

                            <input
                              type="text"
                              placeholder="Physical inspection / processing notes (optional)"
                              value={notesByItem[item.id] ?? ""}
                              onChange={(e) =>
                                setNotesByItem((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              disabled={isBusy || isOwnSubmission}
                              className="w-full rounded-lg border border-charcoal/15 bg-white px-3 py-2 text-base focus:border-forest focus:outline-none sm:py-1.5 sm:text-xs"
                            />

                            <div className="flex flex-wrap gap-2">
                              {canVerifyOrReject && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleDecision(item, "verified")
                                    }
                                    disabled={isBusy}
                                    className="btn-primary flex-1 px-3 py-2 text-xs"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Verify &amp; Accept
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleDecision(item, "rejected")
                                    }
                                    disabled={isBusy}
                                    className="btn-secondary px-3 py-2 text-xs text-recycle hover:bg-recycle/10"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    Reject
                                  </button>
                                </>
                              )}

                              {canMarkProcessed && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDecision(item, "processed")
                                  }
                                  disabled={isBusy}
                                  className="btn-primary flex-1 px-3 py-2 text-xs"
                                >
                                  <PackageCheck className="h-3.5 w-3.5" />
                                  Mark Processed
                                </button>
                              )}

                              {canReverse && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDecision(item, "reversed")
                                  }
                                  disabled={isBusy}
                                  className="btn-ghost px-3 py-2 text-xs text-recycle hover:bg-recycle/10"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Reverse Verification
                                </button>
                              )}
                            </div>

                            {/* Latest audit record */}
                            {item.audit_records.length > 0 && (
                              <div className="rounded-lg bg-white p-2.5 text-[11px] text-muted">
                                <p className="font-semibold text-charcoal">
                                  Latest Audit ({item.audit_records.length}):
                                </p>
                                <p>
                                  {item.audit_records[0].previous_status} &rarr;{" "}
                                  <strong>{item.audit_records[0].new_status}</strong>
                                  {item.audit_records[0].notes
                                    ? ` — "${item.audit_records[0].notes}"`
                                    : ""}
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

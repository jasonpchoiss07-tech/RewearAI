import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Calendar,
  Info,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  User,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";
import ItemStatusBadge from "../components/ItemStatusBadge";
import { fetchMySubmissions } from "../services/submissionService";
import type { SubmissionRecord } from "../types/submission";

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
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

const PROCESSING_MEANING: Record<string, string> = {
  DONATE:
    "Intended for donation to people or organizations in need (confirmed only once marked PROCESSED).",
  REPAIR:
    "Intended for repair before donation (confirmed only once marked PROCESSED).",
  RECYCLE:
    "Intended for textile recycling assessment or processing; actual recyclability depends on fabric material, contamination, and available facilities.",
  NEEDS_MANUAL_REVIEW:
    "Requires physical staff inspection to determine the appropriate handling pathway.",
};

export default function SubmissionsPage() {
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMySubmissions();
      setSubmissions(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load your submissions.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="section py-6 sm:py-10 lg:py-14">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              Clothing Handover Tracking
            </p>
            <h1 className="mt-1 text-2xl font-bold text-charcoal sm:text-4xl">
              Your Clothing Submissions
            </h1>
            <p className="mt-2 max-w-2xl text-xs text-muted sm:text-sm">
              Track each clothing item from <strong>SCANNED</strong> &rarr;{" "}
              <strong>SUBMITTED</strong> &rarr; <strong>VERIFIED</strong> &rarr;{" "}
              <strong>PROCESSED</strong>. Points are awarded once per item only
              after physical verification by authorized staff.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
            <Link to="/scan" className="btn-primary px-4 py-2.5 text-xs">
              Scan &amp; Submit
            </Link>
            <Link to="/statistics" className="btn-secondary px-4 py-2.5 text-xs">
              Statistics
            </Link>
          </div>
        </div>

        <div
          role="note"
          className="flex gap-3 rounded-2xl border border-beige bg-beige/20 p-4 text-xs leading-relaxed text-charcoal"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
          <p>
            An item is only counted as a confirmed contribution after physical
            inspection (<strong>VERIFIED</strong>), and has only completed final
            donation, repair, or recycling once authorized staff record it as{" "}
            <strong>PROCESSED</strong>.
          </p>
        </div>

        {loading && (
          <div className="card flex min-h-[220px] items-center justify-center border border-charcoal/10 p-10">
            <div className="flex items-center gap-3 text-sm text-muted">
              <Loader2 className="h-5 w-5 animate-spin text-forest" />
              <span>Loading your submissions...</span>
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="card border border-recycle/30 p-8 text-center">
            <AlertCircle className="mx-auto h-9 w-9 text-recycle" />
            <p className="mt-3 text-sm text-charcoal">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="btn-primary mt-4 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {!loading && !error && submissions.length === 0 && (
          <div className="card border border-charcoal/10 p-10 text-center">
            <Package className="mx-auto h-10 w-10 text-forest" />
            <h2 className="mt-4 font-heading text-xl font-bold text-charcoal">
              No Submissions Yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Finish a batch scan on the Scan Clothes page, select your clothing
              items, and submit them for physical handover.
            </p>
            <Link to="/scan" className="btn-primary mt-6 inline-flex text-sm">
              Go to Scan Clothes
            </Link>
          </div>
        )}

        {!loading && !error && submissions.length > 0 && (
          <div className="space-y-6">
            {submissions.map((sub) => (
              <article
                key={sub.id}
                className="card border border-charcoal/10 p-4 sm:p-6"
              >
                <div className="flex flex-col justify-between gap-3 border-b border-charcoal/10 pb-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-heading text-lg font-bold text-charcoal">
                        Submission #{sub.id.slice(0, 8)}
                      </h2>
                      <span className="rounded-full bg-forest/10 px-3 py-0.5 font-heading text-xs font-bold uppercase text-forest">
                        {sub.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
                      <Calendar className="h-3.5 w-3.5" />
                      Submitted {formatDate(sub.created_at)} &middot;{" "}
                      {sub.items.length}{" "}
                      {sub.items.length === 1 ? "item" : "items"}
                    </p>
                  </div>
                </div>

                {/* Handover / Collection info */}
                <dl className="mt-4 grid gap-2.5 rounded-xl bg-offwhite/60 p-3.5 text-xs sm:grid-cols-2 sm:gap-3 sm:p-4">
                  <div className="flex min-w-0 items-center gap-2">
                    <User className="h-3.5 w-3.5 shrink-0 text-forest" />
                    <span className="truncate font-semibold text-charcoal">
                      {sub.pickup_full_name}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-forest" />
                    <span className="break-all text-muted">{sub.pickup_email}</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-forest" />
                    <span className="text-muted">{sub.pickup_whatsapp}</span>
                  </div>
                  <div className="flex min-w-0 items-start gap-2 sm:col-span-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                    <span className="break-words text-muted">{sub.pickup_address}</span>
                  </div>
                  {sub.notes && (
                    <div className="sm:col-span-2 text-muted">
                      <strong className="text-charcoal">Notes:</strong>{" "}
                      {sub.notes}
                    </div>
                  )}
                </dl>

                {/* Individual submitted clothing items */}
                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {sub.items.map((item) => {
                    const actionKey =
                      item.recommended_action ?? "NEEDS_MANUAL_REVIEW";
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col overflow-hidden rounded-xl border border-charcoal/10 bg-white"
                      >
                        <div className="relative aspect-[4/3] bg-charcoal/5">
                          {item.signed_url ? (
                            <img
                              src={item.signed_url}
                              alt={`Submitted item (${actionKey})`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-muted">
                              Image unavailable
                            </div>
                          )}
                          {(item.damage_signed_urls?.length ?? 0) > 0 && (
                            <span className="absolute bottom-2 right-2 rounded-full bg-charcoal/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                              +{item.damage_signed_urls?.length} close-up
                              {(item.damage_signed_urls?.length ?? 0) > 1
                                ? "s"
                                : ""}
                            </span>
                          )}
                        </div>
                        {item.damage_signed_urls &&
                          item.damage_signed_urls.length > 0 && (
                            <div className="flex gap-1.5 overflow-x-auto border-t border-charcoal/10 bg-offwhite/60 px-2.5 py-2">
                              {item.damage_signed_urls.map((url, idx) => (
                                <a
                                  key={url}
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={`Open damage close-up #${idx + 1}`}
                                  className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-charcoal/15 bg-white"
                                >
                                  <img
                                    src={url}
                                    alt={`Damage detail #${idx + 1}`}
                                    className="h-full w-full object-cover"
                                  />
                                </a>
                              ))}
                            </div>
                          )}
                        <div className="flex flex-1 flex-col p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <CategoryBadge category={actionKey} />
                            <ItemStatusBadge status={item.verification_status} />
                          </div>

                          <p className="mt-2 text-[11px] leading-relaxed text-muted">
                            {PROCESSING_MEANING[actionKey]}
                          </p>

                          {item.audit_records.length > 0 &&
                            item.audit_records[0].notes && (
                              <p className="mt-2 rounded-lg bg-offwhite/80 p-2 text-[11px] text-charcoal">
                                <strong>Staff note:</strong>{" "}
                                {item.audit_records[0].notes}
                              </p>
                            )}

                          {item.verified_at && (
                            <p className="mt-2 text-[11px] text-forest">
                              Verified: {formatDate(item.verified_at)}
                            </p>
                          )}
                          {item.processed_at && (
                            <p className="text-[11px] text-donate">
                              Processed: {formatDate(item.processed_at)}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckSquare,
  Clock,
  Eye,
  HeartHandshake,
  HelpCircle,
  Info,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Recycle,
  RefreshCw,
  Send,
  Square,
  Trash2,
  User,
  Wrench,
  X,
} from "lucide-react";
import CategoryBadge from "./CategoryBadge";
import ItemStatusBadge from "./ItemStatusBadge";
import ProbabilityChart from "./ProbabilityChart";
import { useAuth } from "../context/AuthContext";
import { useSubmission } from "../context/SubmissionContext";
import { groupScannedItemsByCategory } from "../services/scanSessionService";
import { createClothingSubmission } from "../services/submissionService";
import type { Category, Condition } from "../types/analysis";
import type { PickupErrors, PickupInformation } from "../types/pickup";
import type { ScannedClothingItem, ScanSessionRecord } from "../types/scan";
import { hasErrors, validatePickup } from "../utils/validation";

interface BatchSummaryViewProps {
  session: ScanSessionRecord;
  items: ScannedClothingItem[];
  busyItemId: string | null;
  onReturnToScanning: () => void;
  onStartNewSession: () => void;
  onRescanItem: (item: ScannedClothingItem) => void;
  onRemoveItem: (item: ScannedClothingItem) => void;
}

const conditionLabel: Record<Condition, string> = {
  GOOD: "Good Condition",
  MINOR_DAMAGE: "Minor Damage",
  SEVERE_DAMAGE: "Severe Damage",
  UNCERTAIN: "Uncertain (Low Confidence)",
};

interface GroupMeta {
  key: Category;
  title: string;
  subtitle: string;
  Icon: typeof HeartHandshake;
  headerTint: string;
}

const PRIMARY_GROUPS: GroupMeta[] = [
  {
    key: "DONATE",
    title: "DONATE",
    subtitle: "Wearable clothing recommended for donation",
    Icon: HeartHandshake,
    headerTint: "bg-donate/10 text-donate",
  },
  {
    key: "REPAIR",
    title: "REPAIR",
    subtitle: "Minor visible damage suitable for repair",
    Icon: Wrench,
    headerTint: "bg-repair/10 text-repair",
  },
  {
    key: "RECYCLE",
    title: "RECYCLE",
    subtitle: "Severe damage directed to textile recycling assessment",
    Icon: Recycle,
    headerTint: "bg-recycle/10 text-recycle",
  },
];

const REVIEW_GROUP: GroupMeta = {
  key: "NEEDS_MANUAL_REVIEW",
  title: "NEEDS MANUAL REVIEW",
  subtitle: "Low-confidence or pending AI classification items",
  Icon: HelpCircle,
  headerTint: "bg-charcoal/10 text-charcoal",
};

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function isSubmittable(item: ScannedClothingItem): boolean {
  return (
    !item.submission_id &&
    (item.verification_status === "pending" ||
      item.verification_status === "scanned")
  );
}

export default function BatchSummaryView({
  session,
  items,
  busyItemId,
  onReturnToScanning,
  onStartNewSession,
  onRescanItem,
  onRemoveItem,
}: BatchSummaryViewProps) {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { pickupInfo, setPickupInfo } = useSubmission();

  const [selectedItem, setSelectedItem] = useState<ScannedClothingItem | null>(
    null,
  );
  const submittableIds = useMemo(
    () => items.filter(isSubmittable).map((i) => i.id),
    [items],
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(submittableIds);
  const [showSubmitForm, setShowSubmitForm] = useState(false);

  const [form, setForm] = useState<PickupInformation>(() => ({
    fullName: pickupInfo.fullName || profile?.username || "",
    email: pickupInfo.email || profile?.email || user?.email || "",
    whatsapp: pickupInfo.whatsapp || "",
    address: pickupInfo.address || "",
  }));
  const [notes, setNotes] = useState("");
  const [formErrors, setFormErrors] = useState<PickupErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const grouped = groupScannedItemsByCategory(items);
  const visibleGroups: GroupMeta[] = [
    ...PRIMARY_GROUPS,
    ...(grouped.NEEDS_MANUAL_REVIEW.length > 0 ? [REVIEW_GROUP] : []),
  ];

  const activeSelectedIds = selectedIds.filter((id) =>
    submittableIds.includes(id),
  );

  const toggleItemSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleConfirmSubmission = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    setSubmitError(null);

    if (activeSelectedIds.length === 0) {
      setSubmitError("Select at least one scanned item to submit.");
      return;
    }

    const trimmed: PickupInformation = {
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      whatsapp: form.whatsapp.trim(),
      address: form.address.trim(),
    };
    const nextErrors = validatePickup(trimmed);
    setFormErrors(nextErrors);
    if (hasErrors(nextErrors)) return;

    setSubmitting(true);
    try {
      setPickupInfo(trimmed);
      await createClothingSubmission({
        scan_session_id: session.id,
        item_ids: activeSelectedIds,
        pickup_full_name: trimmed.fullName,
        pickup_email: trimmed.email,
        pickup_whatsapp: trimmed.whatsapp,
        pickup_address: trimmed.address,
        notes: notes.trim() || undefined,
      });
      navigate("/submissions");
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Could not submit your clothing items.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="card border border-charcoal/10 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
              Batch Scan Summary
            </p>
            <h1 className="mt-1 text-xl font-bold text-charcoal sm:text-3xl">
              {session.title || "Clothing Scan Session"}
            </h1>
            <p className="mt-1.5 text-xs text-muted sm:text-sm">
              {items.length} clothing {items.length === 1 ? "item" : "items"}{" "}
              reviewed in this session ({submittableIds.length} ready to submit).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-2.5">
            {submittableIds.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowSubmitForm((prev) => !prev)}
                className="btn-primary col-span-2 min-h-[42px] px-4 py-2.5 text-xs sm:order-2 sm:col-span-1"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Submit Selected ({activeSelectedIds.length})
              </button>
            ) : (
              <Link
                to="/submissions"
                className="btn-primary col-span-2 min-h-[42px] px-4 py-2.5 text-xs sm:order-2 sm:col-span-1"
              >
                View Submissions
              </Link>
            )}
            <button
              type="button"
              onClick={onReturnToScanning}
              className="btn-secondary min-h-[42px] px-3 py-2.5 text-xs sm:order-1 sm:px-4"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Return to Scan
            </button>
            <button
              type="button"
              onClick={onStartNewSession}
              className="btn-ghost min-h-[42px] px-3 py-2.5 text-xs sm:order-3 sm:px-3.5"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              New Session
            </button>
          </div>
        </div>

        {/* Summary counters */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:grid-cols-4 sm:gap-3">
          <div className="rounded-xl bg-donate/10 p-3.5 sm:p-4">
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-donate sm:text-xs">
              Donate
            </p>
            <p className="mt-1 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {grouped.DONATE.length}
            </p>
          </div>
          <div className="rounded-xl bg-repair/10 p-3.5 sm:p-4">
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-repair sm:text-xs">
              Repair
            </p>
            <p className="mt-1 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {grouped.REPAIR.length}
            </p>
          </div>
          <div className="rounded-xl bg-recycle/10 p-3.5 sm:p-4">
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-recycle sm:text-xs">
              Recycle
            </p>
            <p className="mt-1 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {grouped.RECYCLE.length}
            </p>
          </div>
          <div className="rounded-xl bg-charcoal/5 p-3.5 sm:p-4">
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-charcoal sm:text-xs">
              Manual Review
            </p>
            <p className="mt-1 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {grouped.NEEDS_MANUAL_REVIEW.length}
            </p>
          </div>
        </div>

        {/* Selection bar for unsubmitted items */}
        {submittableIds.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-offwhite/70 px-4 py-3 text-xs">
            <span className="font-medium text-charcoal">
              <strong>{activeSelectedIds.length}</strong> of{" "}
              {submittableIds.length} scanned{" "}
              {submittableIds.length === 1 ? "item" : "items"} selected for
              handover submission.
            </span>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSelectedIds(submittableIds)}
                className="font-semibold text-forest hover:underline"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="font-semibold text-muted hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Handover / Collection Submission Form (reuses validatePickup & PickupInformation) */}
        {showSubmitForm && submittableIds.length > 0 && (
          <form
            onSubmit={handleConfirmSubmission}
            noValidate
            className="mt-5 rounded-2xl border-2 border-forest/25 bg-offwhite/50 p-4 sm:p-6"
          >
            <h2 className="font-heading text-lg font-bold text-charcoal">
              Confirm Handover &amp; Collection Details
            </h2>
            <p className="mt-1 text-xs text-muted">
              Submitting {activeSelectedIds.length}{" "}
              {activeSelectedIds.length === 1 ? "item" : "items"} for physical
              inspection. Points are awarded only after authorized staff
              physically inspect and verify each garment.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sub-name"
                  className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-charcoal"
                >
                  <User className="h-3.5 w-3.5 text-forest" />
                  Full Name
                </label>
                <input
                  id="sub-name"
                  type="text"
                  value={form.fullName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, fullName: e.target.value }))
                  }
                  className={`input-field py-2.5 ${formErrors.fullName ? "input-error" : ""}`}
                />
                {formErrors.fullName && (
                  <p className="mt-1 text-xs text-recycle">
                    {formErrors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="sub-email"
                  className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-charcoal"
                >
                  <Mail className="h-3.5 w-3.5 text-forest" />
                  Email Address
                </label>
                <input
                  id="sub-email"
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  className={`input-field py-2.5 ${formErrors.email ? "input-error" : ""}`}
                />
                {formErrors.email && (
                  <p className="mt-1 text-xs text-recycle">{formErrors.email}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="sub-whatsapp"
                  className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-charcoal"
                >
                  <Phone className="h-3.5 w-3.5 text-forest" />
                  WhatsApp Number
                </label>
                <input
                  id="sub-whatsapp"
                  type="tel"
                  placeholder="081234567890"
                  value={form.whatsapp}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, whatsapp: e.target.value }))
                  }
                  className={`input-field py-2.5 ${formErrors.whatsapp ? "input-error" : ""}`}
                />
                {formErrors.whatsapp && (
                  <p className="mt-1 text-xs text-recycle">
                    {formErrors.whatsapp}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="sub-notes"
                  className="mb-1 block text-xs font-semibold text-charcoal"
                >
                  Handover Notes (optional)
                </label>
                <input
                  id="sub-notes"
                  type="text"
                  placeholder="Preferred handover time or drop-off note"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-field py-2.5"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="sub-address"
                  className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-charcoal"
                >
                  <MapPin className="h-3.5 w-3.5 text-forest" />
                  Collection / Home Address
                </label>
                <textarea
                  id="sub-address"
                  rows={2}
                  value={form.address}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, address: e.target.value }))
                  }
                  className={`input-field py-2.5 ${formErrors.address ? "input-error" : ""}`}
                />
                {formErrors.address && (
                  <p className="mt-1 text-xs text-recycle">
                    {formErrors.address}
                  </p>
                )}
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-recycle/30 bg-recycle/10 p-3 text-xs text-charcoal"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-recycle" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:flex-wrap sm:justify-end">
              <button
                type="button"
                onClick={() => setShowSubmitForm(false)}
                disabled={submitting}
                className="btn-secondary w-full px-4 py-2.5 text-xs sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || activeSelectedIds.length === 0}
                className="btn-primary w-full px-5 py-2.5 text-xs sm:w-auto"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    Confirm Submission ({activeSelectedIds.length})
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Important honesty & non-verification notice */}
        <div
          role="note"
          className="mt-5 flex gap-3 rounded-xl border border-beige bg-beige/20 p-4 text-xs leading-relaxed text-charcoal"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-forest"
            aria-hidden="true"
          />
          <p>
            <strong>Assessment Notice:</strong> Every clothing item is accepted
            for assessment. These results are initial visual AI recommendations
            only—AI cannot reliably detect hidden damage, odors, mold,
            cleanliness, or contamination. Points and leaderboard contributions
            are only awarded after authorized staff physically inspect and mark
            an item <strong>VERIFIED</strong>.
          </p>
        </div>
      </div>

      {/* Category Groups */}
      {visibleGroups.map(({ key, title, subtitle, Icon, headerTint }) => {
        const groupItems = grouped[key];
        return (
          <section
            key={key}
            className="card border border-charcoal/10 p-4 sm:p-6"
            aria-label={`${title} group`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal/10 pb-4">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${headerTint}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-heading text-lg font-bold text-charcoal">
                    {title}
                  </h2>
                  <p className="text-xs text-muted">{subtitle}</p>
                </div>
              </div>
              <span className="rounded-full bg-offwhite px-3.5 py-1 font-heading text-xs font-bold text-charcoal">
                {groupItems.length} {groupItems.length === 1 ? "item" : "items"}
              </span>
            </div>

            {groupItems.length === 0 ? (
              <p className="mt-4 text-sm text-muted">
                No items categorized under {title} in this session.
              </p>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {groupItems.map((item) => {
                  const isBusy = busyItemId === item.id;
                  const canSubmit = isSubmittable(item);
                  const isSelected = activeSelectedIds.includes(item.id);
                  return (
                    <article
                      key={item.id}
                      className={`flex flex-col overflow-hidden rounded-2xl border bg-offwhite/40 transition ${
                        isSelected
                          ? "border-forest ring-1 ring-forest/30"
                          : "border-charcoal/10"
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-charcoal/5">
                        {item.signed_url ? (
                          <img
                            src={item.signed_url}
                            alt={`Scanned clothing item (${title})`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-muted">
                            Image unavailable
                          </div>
                        )}
                        {canSubmit && (
                          <button
                            type="button"
                            onClick={() => toggleItemSelection(item.id)}
                            aria-label={
                              isSelected
                                ? "Deselect item for submission"
                                : "Select item for submission"
                            }
                            className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-charcoal shadow"
                          >
                            {isSelected ? (
                              <CheckSquare className="h-3.5 w-3.5 text-forest" />
                            ) : (
                              <Square className="h-3.5 w-3.5 text-muted" />
                            )}
                            {isSelected ? "Selected" : "Select"}
                          </button>
                        )}
                        {(item.damage_signed_urls?.length ??
                          item.damage_image_paths?.length ??
                          0) > 0 && (
                          <span className="absolute bottom-2 right-2 rounded-full bg-charcoal/80 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            +
                            {item.damage_signed_urls?.length ||
                              item.damage_image_paths?.length}{" "}
                            damage close-up
                            {(item.damage_signed_urls?.length ||
                              item.damage_image_paths?.length ||
                              0) > 1
                              ? "s"
                              : ""}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CategoryBadge
                            category={
                              item.recommended_action ?? "NEEDS_MANUAL_REVIEW"
                            }
                          />
                          <ItemStatusBadge status={item.verification_status} />
                        </div>

                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted">
                          {item.explanation ||
                            "Queued for assessment in this scan session."}
                        </p>

                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-muted">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatTimestamp(item.created_at)}
                          {item.confidence !== null
                            ? ` · ${(item.confidence * 100).toFixed(0)}% conf`
                            : ""}
                        </p>

                        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-charcoal/10 pt-3">
                          <button
                            type="button"
                            onClick={() => setSelectedItem(item)}
                            className="btn-secondary min-h-[38px] flex-1 px-2.5 py-1.5 text-xs"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Details
                          </button>
                          {canSubmit && (
                            <>
                              <button
                                type="button"
                                onClick={() => onRescanItem(item)}
                                disabled={isBusy}
                                className="btn-secondary min-h-[38px] px-2.5 py-1.5 text-xs"
                                title="Rescan this clothing item"
                              >
                                <RefreshCw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Rescan
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveItem(item)}
                                disabled={isBusy}
                                className="btn-ghost min-h-[38px] px-2.5 py-1.5 text-xs text-recycle hover:bg-recycle/10"
                                title="Remove item from session"
                              >
                                <Trash2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {/* Item Details Modal (bottom sheet on mobile, centered dialog on sm+) */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Clothing item AI review details"
          className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-soft sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
                  Item Assessment Details
                </p>
                <h3 className="mt-1 font-heading text-xl font-bold text-charcoal">
                  {selectedItem.predicted_condition
                    ? conditionLabel[selectedItem.predicted_condition]
                    : "Pending Model / Manual Review"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close item details"
                className="rounded-xl p-2 text-muted hover:bg-charcoal/5 hover:text-charcoal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedItem.signed_url && (
              <div className="mt-4 flex justify-center rounded-xl bg-charcoal/5 p-3">
                <img
                  src={selectedItem.signed_url}
                  alt="Scanned clothing full-size view"
                  className="max-h-72 w-auto rounded-lg object-contain"
                />
              </div>
            )}

            {selectedItem.damage_signed_urls &&
              selectedItem.damage_signed_urls.length > 0 && (
                <div className="mt-4">
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-charcoal">
                    Damage Close-Up Photos (
                    {selectedItem.damage_signed_urls.length})
                  </h4>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {selectedItem.damage_signed_urls.map((url, idx) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative aspect-square overflow-hidden rounded-lg border border-charcoal/10 bg-charcoal/5"
                      >
                        <img
                          src={url}
                          alt={`Damage detail #${idx + 1}`}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute left-1 top-1 rounded bg-charcoal/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          #{idx + 1}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <CategoryBadge
                category={
                  selectedItem.recommended_action ?? "NEEDS_MANUAL_REVIEW"
                }
                size="lg"
              />
              <ItemStatusBadge status={selectedItem.verification_status} />
              {selectedItem.confidence !== null && (
                <span className="rounded-full bg-offwhite px-3.5 py-1.5 text-xs font-semibold text-forest">
                  Confidence: {(selectedItem.confidence * 100).toFixed(1)}%
                </span>
              )}
            </div>

            {selectedItem.probabilities && (
              <div className="mt-5">
                <h4 className="mb-2 font-heading text-sm font-bold text-charcoal">
                  Class Probabilities
                </h4>
                <ProbabilityChart probabilities={selectedItem.probabilities} />
              </div>
            )}

            <div className="mt-5 rounded-xl bg-offwhite/70 p-4 text-xs leading-relaxed text-charcoal">
              <p className="font-semibold">AI Explanation</p>
              <p className="mt-1 text-muted">
                {selectedItem.explanation ||
                  "No automated AI classification was produced yet."}
              </p>
              <p className="mt-2 text-[11px] text-muted">
                AI provides an initial visual assessment only and cannot
                reliably identify hidden damage, odor, mold, cleanliness, or
                contamination.
              </p>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
              {isSubmittable(selectedItem) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedItem;
                    setSelectedItem(null);
                    onRescanItem(target);
                  }}
                  className="btn-secondary w-full px-4 py-2.5 text-xs sm:w-auto"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rescan Item
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="btn-primary w-full px-5 py-2.5 text-xs sm:w-auto"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

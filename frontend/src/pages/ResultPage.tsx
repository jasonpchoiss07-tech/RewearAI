import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Cpu,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  User,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";
import ProbabilityChart from "../components/ProbabilityChart";
import StepIndicator from "../components/StepIndicator";
import { useSubmission } from "../context/SubmissionContext";
import type { Condition } from "../types/analysis";

const conditionDisplay: Record<Condition, string> = {
  GOOD: "Good Condition",
  MINOR_DAMAGE: "Minor Damage",
  SEVERE_DAMAGE: "Severe Damage",
  UNCERTAIN: "Uncertain (Low Confidence)",
};

export default function ResultPage() {
  const navigate = useNavigate();
  const {
    pickupInfo,
    hasPickupInfo,
    imageFile,
    imagePreviewUrl,
    damagePhotos,
    analysisResult,
    modelUnavailableNotice,
    resetSubmission,
  } = useSubmission();

  const hasSubmission = Boolean(
    imagePreviewUrl && (analysisResult || modelUnavailableNotice),
  );

  const handleAnalyzeAnother = () => {
    resetSubmission();
    navigate("/analyze");
  };

  if (!hasSubmission) {
    return (
      <section className="section py-8 sm:py-16">
        <StepIndicator currentStep={3} />
        <div className="card mx-auto max-w-xl border border-charcoal/10 p-6 text-center sm:p-10">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-xl font-bold text-charcoal sm:text-2xl">
            No Analysis Result Yet
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Upload a clothing photo on the Analyze page to view your assessment
            result and submission summary here.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
            <Link to="/analyze" className="btn-primary w-full text-sm sm:w-auto">
              Go to Analyze Page
            </Link>
            <Link to="/pickup-information" className="btn-secondary w-full text-sm sm:w-auto">
              Enter Pickup Information
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isRealResult =
    analysisResult !== null && analysisResult.model_status === "available";

  return (
    <section className="section py-6 sm:py-12 lg:py-16">
      <StepIndicator currentStep={3} />

      <div className="mx-auto max-w-5xl">
        {/* Top confirmation banner — clearly states submission acceptance */}
        <div className="rounded-2xl border border-donate/25 bg-donate/10 p-4 sm:p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 h-6 w-6 shrink-0 text-donate"
              aria-hidden="true"
            />
            <div>
              <h1 className="font-heading text-lg font-bold text-charcoal sm:text-xl">
                Clothing Item Accepted for Assessment
              </h1>
              <p className="mt-1 text-sm leading-relaxed text-charcoal/85">
                {analysisResult?.acceptance_message ||
                  "Regardless of the analysis result, ReWear AI accepts your clothing for assessment."}
              </p>
            </div>
          </div>
        </div>

        {/* Clear three-way status distinction */}
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-charcoal/10 bg-white p-5">
            <div className="flex items-center gap-2 text-donate">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span className="font-heading text-xs font-bold uppercase tracking-wider">
                1. Submission Acceptance
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-charcoal">
              Accepted for Assessment
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Every clothing item submitted to ReWear AI is accepted regardless
              of visible wear or damage.
            </p>
          </div>

          <div className="rounded-2xl border border-charcoal/10 bg-white p-5">
            <div className="flex items-center gap-2 text-forest">
              <Cpu className="h-4 w-4" aria-hidden="true" />
              <span className="font-heading text-xs font-bold uppercase tracking-wider">
                2. AI Classification
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-charcoal">
              {isRealResult
                ? `${analysisResult.recommendation.replace(/_/g, " ")}`
                : "Pending Trained AI Model"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {isRealResult
                ? "Generated by the loaded PyTorch image classification model."
                : "No trained checkpoint is currently loaded; no fabricated classification is displayed."}
            </p>
          </div>

          <div className="rounded-2xl border border-beige bg-beige/20 p-5">
            <div className="flex items-center gap-2 text-charcoal">
              <Clock className="h-4 w-4 text-forest" aria-hidden="true" />
              <span className="font-heading text-xs font-bold uppercase tracking-wider">
                3. Pickup Confirmation
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-charcoal">
              Not Scheduled or Confirmed Yet
            </p>
            <p className="mt-1 text-xs leading-relaxed text-charcoal/80">
              This MVP keeps your details in temporary session state only and
              does not send a request to staff. Actual pickup coordination
              requires a future backend submission system.
            </p>
          </div>
        </div>

        {/* Main 2-column result grid */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Left: Uploaded clothing photos (full-size + optional damage close-ups) */}
          <div className="space-y-4 lg:col-span-5">
            <div className="card overflow-hidden border border-charcoal/10">
              <div className="flex items-center justify-between gap-2 border-b border-charcoal/10 px-5 py-3.5">
                <h2 className="font-heading text-sm font-bold text-charcoal">
                  Full-Size Clothing Photo
                </h2>
                <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                  Full View
                </span>
              </div>
              <div className="flex items-center justify-center bg-charcoal/5 p-4 sm:p-5">
                {imagePreviewUrl && (
                  <img
                    src={imagePreviewUrl}
                    alt="Submitted full-size clothing item"
                    className="max-h-72 w-auto max-w-full rounded-xl object-contain sm:max-h-96"
                  />
                )}
              </div>
              {imageFile && (
                <div className="truncate border-t border-charcoal/10 px-4 py-3 text-xs text-muted sm:px-5">
                  File: <span className="font-medium text-charcoal">{imageFile.name}</span>
                </div>
              )}
            </div>

            {damagePhotos.length > 0 && (
              <div className="card overflow-hidden border border-charcoal/10">
                <div className="flex items-center justify-between gap-2 border-b border-charcoal/10 px-5 py-3.5">
                  <h2 className="font-heading text-sm font-bold text-charcoal">
                    Damage Close-Up Photos
                  </h2>
                  <span className="rounded-full bg-repair/15 px-2.5 py-0.5 text-[11px] font-semibold text-repair">
                    {damagePhotos.length}{" "}
                    {damagePhotos.length === 1 ? "detail" : "details"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 p-4">
                  {damagePhotos.map((photo, idx) => (
                    <div
                      key={photo.id}
                      className="overflow-hidden rounded-xl border border-charcoal/10 bg-offwhite/50"
                    >
                      <div className="relative aspect-square bg-charcoal/5">
                        <img
                          src={photo.previewUrl}
                          alt={`Damage close-up #${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-charcoal/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Detail #{idx + 1}
                        </span>
                      </div>
                      <p className="truncate px-2.5 py-1.5 text-[11px] text-muted">
                        {photo.file.name}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Classification details + pickup summary */}
          <div className="space-y-6 lg:col-span-7">
            {/* Classification result card */}
            <div className="card border border-charcoal/10 p-4 sm:p-7">
              {isRealResult ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-heading text-xs font-semibold uppercase tracking-wider text-muted">
                        Recommended Action
                      </p>
                      <h2 className="mt-1 text-2xl font-bold text-charcoal">
                        {analysisResult.title}
                      </h2>
                    </div>
                    <CategoryBadge
                      category={analysisResult.recommendation}
                      size="lg"
                    />
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-muted">
                    {analysisResult.description}
                  </p>

                  {/* Condition + confidence metrics */}
                  <div className="mt-6 grid gap-4 rounded-xl bg-offwhite/70 p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium text-muted">
                        Predicted Condition
                      </p>
                      <p className="mt-1 font-heading text-base font-bold text-charcoal">
                        {conditionDisplay[analysisResult.condition]}
                      </p>
                    </div>
                    {analysisResult.confidence !== null && (
                      <div>
                        <p className="text-xs font-medium text-muted">
                          Model Confidence
                        </p>
                        <p className="mt-1 font-heading text-base font-bold text-forest">
                          {(analysisResult.confidence * 100).toFixed(1)}%
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Probability distribution */}
                  {analysisResult.probabilities && (
                    <div className="mt-6">
                      <h3 className="font-heading text-sm font-bold text-charcoal">
                        Class Probability Distribution
                      </h3>
                      <div className="mt-3">
                        <ProbabilityChart
                          probabilities={analysisResult.probabilities}
                        />
                      </div>
                    </div>
                  )}

                  {/* Explanation */}
                  <div className="mt-6 border-t border-charcoal/10 pt-5">
                    <h3 className="font-heading text-sm font-bold text-charcoal">
                      Classification Explanation
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {analysisResult.explanation}
                    </p>

                    {analysisResult.photo_assessments &&
                      analysisResult.photo_assessments.length > 1 && (
                        <div className="mt-4 rounded-xl bg-offwhite/70 p-4">
                          <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-charcoal">
                            Per-Photo Assessment Breakdown (
                            {analysisResult.photo_assessments.length} Photos)
                          </h4>
                          <ul className="mt-2.5 space-y-2">
                            {analysisResult.photo_assessments.map((pa) => (
                              <li
                                key={`${pa.role}-${pa.index}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs"
                              >
                                <span className="font-medium text-charcoal">
                                  {pa.role === "full"
                                    ? "Full-Size Photo"
                                    : `Damage Close-Up #${pa.index}`}
                                  {pa.filename ? (
                                    <span className="ml-1.5 text-[11px] font-normal text-muted">
                                      ({pa.filename})
                                    </span>
                                  ) : null}
                                </span>
                                <span className="font-semibold text-forest">
                                  {conditionDisplay[pa.condition]} &middot;{" "}
                                  {(pa.confidence * 100).toFixed(0)}%
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {analysisResult.model_version && (
                      <p className="mt-2 text-xs text-muted">
                        Model version: {analysisResult.model_version}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-heading text-xs font-semibold uppercase tracking-wider text-muted">
                        AI Assessment Status
                      </p>
                      <h2 className="mt-1 text-2xl font-bold text-charcoal">
                        Trained AI Model Not Available Yet
                      </h2>
                    </div>
                    <CategoryBadge category="MODEL_UNAVAILABLE" size="lg" />
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-muted">
                    Your clothing photo passed backend format and integrity
                    validation, and ReWear AI accepts your item for assessment.
                    Because no trained PyTorch model checkpoint is currently
                    loaded, no predicted condition, confidence score, or
                    probability distribution is displayed.
                  </p>

                  {modelUnavailableNotice && (
                    <div className="mt-4 rounded-xl bg-offwhite/80 p-4 text-xs leading-relaxed text-charcoal/80">
                      <strong className="font-semibold text-charcoal">
                        Backend status:
                      </strong>{" "}
                      {modelUnavailableNotice}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Pickup Information Summary Card */}
            <div className="card border border-charcoal/10 p-4 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-heading text-base font-bold text-charcoal">
                  Your Pickup Contact Information
                </h2>
                <Link
                  to="/pickup-information"
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  {hasPickupInfo ? "Edit Info" : "Add Info"}
                </Link>
              </div>

              {hasPickupInfo ? (
                <dl className="mt-4 grid gap-3.5 text-sm sm:grid-cols-2">
                  <div className="rounded-xl bg-offwhite/60 p-3.5">
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
                      <User className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                      Full Name
                    </dt>
                    <dd className="mt-1 font-medium text-charcoal">
                      {pickupInfo.fullName}
                    </dd>
                  </div>

                  <div className="rounded-xl bg-offwhite/60 p-3.5">
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
                      <Mail className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                      Email
                    </dt>
                    <dd className="mt-1 break-all font-medium text-charcoal">
                      {pickupInfo.email}
                    </dd>
                  </div>

                  <div className="rounded-xl bg-offwhite/60 p-3.5">
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
                      <Phone className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                      WhatsApp
                    </dt>
                    <dd className="mt-1 font-medium text-charcoal">
                      {pickupInfo.whatsapp}
                    </dd>
                  </div>

                  <div className="rounded-xl bg-offwhite/60 p-3.5 sm:col-span-2">
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-muted">
                      <MapPin className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                      Home Address
                    </dt>
                    <dd className="mt-1 whitespace-pre-line font-medium text-charcoal">
                      {pickupInfo.address}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  No pickup contact details were entered in this session.{" "}
                  <Link
                    to="/pickup-information"
                    className="font-semibold text-forest hover:underline"
                  >
                    Fill out the pickup information form
                  </Link>{" "}
                  to include your details here.
                </p>
              )}

              <p className="mt-4 text-xs leading-relaxed text-muted">
                Note: This contact information is displayed from temporary
                session state only. It has not been permanently stored or
                forwarded to collection staff, and no pickup has been scheduled.
              </p>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-3 sm:mt-8 sm:flex-row sm:items-center">
          <Link to="/" className="btn-ghost w-full text-sm sm:w-auto">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Home
          </Link>
          <button
            type="button"
            onClick={handleAnalyzeAnother}
            className="btn-primary w-full text-sm sm:w-auto"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Analyze Another Item
          </button>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Sparkles,
  UserCheck,
} from "lucide-react";
import DamageDetailPhotosInput from "../components/DamageDetailPhotosInput";
import StepIndicator from "../components/StepIndicator";
import UploadDropzone from "../components/UploadDropzone";
import { useSubmission } from "../context/SubmissionContext";
import {
  analyzeImage,
  ApiRequestError,
  getModelInfo,
} from "../services/api";
import type { ModelInfo, ModelReadinessState } from "../types/analysis";
import type { PreparedScanImage } from "../utils/imageInput";

const READINESS_HEADINGS: Record<ModelReadinessState, string> = {
  ready: "AI Model Ready",
  dataset_not_ready: "AI Model Not Ready — Dataset Not Provided & Model Not Trained Yet",
  model_not_trained: "AI Model Not Ready — Dataset Present, Model Not Trained Yet",
  model_file_missing: "AI Model Not Ready — Trained Model File Missing",
  model_load_error: "AI Model Not Ready — Trained Model Failed to Load",
};

export default function AnalyzePage() {
  const navigate = useNavigate();
  const {
    pickupInfo,
    hasPickupInfo,
    imageFile,
    imagePreviewUrl,
    setImageFile,
    damagePhotos,
    addDamagePhotos,
    removeDamagePhoto,
    clearDamagePhotos,
    clearImage,
    setAnalysisResult,
    modelUnavailableNotice,
    setModelUnavailableNotice,
  } = useSubmission();

  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getModelInfo()
      .then((info) => {
        if (!active) return;
        setModelInfo(info);
        setBackendOffline(false);
      })
      .catch(() => {
        if (!active) return;
        setBackendOffline(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFileSelect = (file: File) => {
    setErrorMessage(null);
    setImageFile(file);
  };

  const handleFileRemove = () => {
    setErrorMessage(null);
    clearImage();
  };

  const handleAddDamagePhotos = (prepared: PreparedScanImage[]) => {
    setErrorMessage(null);
    setModelUnavailableNotice(null);
    addDamagePhotos(prepared);
  };

  const handleAnalyze = async () => {
    if (!imageFile) {
      setErrorMessage(
        "Please upload the required full-size clothing photo before starting analysis.",
      );
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setModelUnavailableNotice(null);

    try {
      const result = await analyzeImage(
        imageFile,
        damagePhotos.map((p) => p.file),
      );
      setAnalysisResult(result);
      navigate("/result");
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === "model_unavailable" || err.status === 503) {
          setAnalysisResult(null);
          setModelUnavailableNotice(err.message);
        } else {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage("An unexpected error occurred. Please try again.");
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const isModelUnavailable = modelInfo?.model_status === "unavailable";

  return (
    <section className="section py-6 sm:py-12 lg:py-16">
      <StepIndicator currentStep={2} />

      <div className="mx-auto max-w-3xl">
        <div className="text-center">
          <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
            Step 2 of 3
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-charcoal sm:mt-2 sm:text-4xl">
            Upload &amp; Analyze Your Clothing
          </h1>
          <p className="mt-2.5 text-xs leading-relaxed text-muted sm:mt-3 sm:text-base">
            Upload <strong>1 full-size photo</strong> of your garment
            (required), then optionally add close-up photos of any holes, tears,
            stains, or scuffs for more detailed accuracy. Every garment is
            accepted regardless of its condition.
          </p>
        </div>

        {/* Pickup information summary / prompt */}
        <div className="mt-5 flex flex-col justify-between gap-3 rounded-2xl border border-charcoal/10 bg-white p-4 sm:mt-6 sm:flex-row sm:items-center sm:px-5">
          {hasPickupInfo ? (
            <>
              <div className="flex items-start gap-3">
                <UserCheck
                  className="mt-0.5 h-5 w-5 shrink-0 text-forest"
                  aria-hidden="true"
                />
                <div className="text-sm">
                  <p className="font-semibold text-charcoal">
                    Pickup contact ready: {pickupInfo.fullName}
                  </p>
                  <p className="text-xs text-muted">
                    {pickupInfo.email} &middot; {pickupInfo.whatsapp}
                  </p>
                </div>
              </div>
              <Link
                to="/pickup-information"
                className="text-xs font-semibold text-forest hover:underline"
              >
                Edit details
              </Link>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-repair"
                  aria-hidden="true"
                />
                <div className="text-sm">
                  <p className="font-semibold text-charcoal">
                    Pickup contact details not entered yet
                  </p>
                  <p className="text-xs text-muted">
                    You can still test uploading an image, or add your contact
                    information so it appears on the result summary.
                  </p>
                </div>
              </div>
              <Link
                to="/pickup-information"
                className="btn-secondary w-full shrink-0 px-4 py-2 text-xs sm:w-auto"
              >
                Add Pickup Info
              </Link>
            </>
          )}
        </div>

        {/* Honest model status notice */}
        {backendOffline && (
          <div
            role="status"
            className="mt-4 flex gap-3 rounded-2xl border border-recycle/30 bg-recycle/10 p-4 text-sm text-charcoal"
          >
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-recycle"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Analysis backend is not reachable</p>
              <p className="mt-1 text-xs leading-relaxed text-charcoal/80">
                Make sure the FastAPI server is running so your image can be
                validated and checked against the analysis API.
              </p>
            </div>
          </div>
        )}

        {!backendOffline && isModelUnavailable && (
          <div
            role="status"
            className="mt-4 flex gap-3 rounded-2xl border border-beige bg-beige/20 p-4 text-sm text-charcoal"
          >
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-forest"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                {modelInfo?.readiness_state
                  ? READINESS_HEADINGS[modelInfo.readiness_state]
                  : "AI Model Status: Not Available Yet"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-charcoal/80">
                The backend is online and will validate your image upload, but
                no trained PyTorch model is currently loaded. ReWear AI never
                generates fake or random predictions.
              </p>
            </div>
          </div>
        )}

        {!backendOffline && modelInfo?.model_status === "available" && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2.5 rounded-2xl border border-donate/25 bg-donate/10 px-4 py-3 text-xs font-medium text-donate"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              AI model ready ({modelInfo.model_backbone}
              {modelInfo.model_version ? ` · v${modelInfo.model_version}` : ""})
            </span>
          </div>
        )}

        {/* Main upload card */}
        <div className="card mt-5 border border-charcoal/10 p-4 sm:mt-6 sm:p-8">
          {/* Section 1: Required full-size garment photo */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-sm font-bold text-charcoal sm:text-base">
                  1. Full-Size Clothing Photo
                </h2>
                <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                  Required &middot; 1 photo
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                Capture the entire garment clearly in good lighting before
                adding optional damage close-ups.
              </p>
            </div>
          </div>

          <UploadDropzone
            file={imageFile}
            previewUrl={imagePreviewUrl}
            disabled={isAnalyzing}
            onFileSelect={handleFileSelect}
            onFileRemove={handleFileRemove}
            onValidationError={(msg) => {
              setErrorMessage(msg);
              setModelUnavailableNotice(null);
            }}
          />

          {/* Section 2: Optional repeatable damage close-up photos */}
          <div className="mt-5">
            <DamageDetailPhotosInput
              hasFullPhoto={Boolean(imageFile)}
              photos={damagePhotos}
              disabled={isAnalyzing}
              onAddPhotos={handleAddDamagePhotos}
              onRemovePhoto={removeDamagePhoto}
              onClearAll={clearDamagePhotos}
              onError={(msg) => {
                setErrorMessage(msg);
                setModelUnavailableNotice(null);
              }}
            />
          </div>

          {/* Photo guidance */}
          <div className="mt-5 grid gap-2 rounded-xl bg-offwhite/70 p-4 text-xs text-muted sm:grid-cols-3">
            <p>
              <strong className="text-charcoal">Formats:</strong> JPG, JPEG,
              PNG, WEBP
            </p>
            <p>
              <strong className="text-charcoal">Max size:</strong> 5 MB per
              photo
            </p>
            <p>
              <strong className="text-charcoal">Photos:</strong> 1 full-size
              (required) + up to 10 close-ups (optional)
            </p>
          </div>

          {/* Validation / API error alert */}
          {errorMessage && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 rounded-xl border border-recycle/30 bg-recycle/10 p-4 text-sm text-charcoal"
            >
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-recycle"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-recycle">Upload Error</p>
                <p className="mt-0.5 text-sm text-charcoal">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Honest model-unavailable response panel after clicking Analyze */}
          {modelUnavailableNotice && (
            <div
              role="status"
              className="mt-5 rounded-2xl border border-beige bg-beige/20 p-5"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-forest"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <h2 className="font-heading text-base font-bold text-charcoal">
                    Image Validated — AI Classification Model Not Available Yet
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-charcoal/85">
                    Your uploaded clothing{" "}
                    {damagePhotos.length > 0
                      ? `photos (1 full-size + ${damagePhotos.length} damage close-up${damagePhotos.length > 1 ? "s" : ""})`
                      : "photo"}{" "}
                    passed server validation, and{" "}
                    <strong>ReWear AI accepts your item for assessment</strong>.
                    However, the trained classification model is not connected
                    yet, so no condition label, confidence score, or probability
                    distribution is shown.
                  </p>
                  <p className="mt-2 text-xs text-muted">
                    Server detail: {modelUnavailableNotice}
                  </p>
                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
                    <button
                      type="button"
                      onClick={() => navigate("/result")}
                      className="btn-primary w-full px-5 py-2.5 text-xs sm:w-auto"
                    >
                      View Submission Summary
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleFileRemove}
                      className="btn-secondary w-full px-4 py-2.5 text-xs sm:w-auto"
                    >
                      Upload Another Photo
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Action button */}
          <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-xs text-muted">
              {damagePhotos.length > 0
                ? `Sending 1 full-size photo + ${damagePhotos.length} damage close-up${damagePhotos.length > 1 ? "s" : ""} for combined AI assessment.`
                : "Your full-size photo is sent directly to the FastAPI backend for validation and model inference."}
            </p>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!imageFile || isAnalyzing}
              className="btn-primary w-full sm:w-auto sm:min-w-[190px]"
            >
              {isAnalyzing ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {damagePhotos.length > 0
                    ? `Analyze (${1 + damagePhotos.length} Photos)`
                    : "Analyze Clothing"}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

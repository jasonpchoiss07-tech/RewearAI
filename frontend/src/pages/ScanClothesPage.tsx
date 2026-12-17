import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FolderOpen,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import BatchSummaryView from "../components/BatchSummaryView";
import CameraCaptureInput from "../components/CameraCaptureInput";
import CategoryBadge from "../components/CategoryBadge";
import DamageDetailPhotosInput, {
  MAX_DAMAGE_DETAIL_PHOTOS,
  type DamagePhotoItem,
} from "../components/DamageDetailPhotosInput";
import { useAuth } from "../context/AuthContext";
import { analyzeImage, ApiRequestError, getModelInfo } from "../services/api";
import {
  addScannedItemToSession,
  createScanSession,
  getOrCreateOpenScanSession,
  listUserScanSessions,
  loadScanSessionWithItems,
  removeScannedItem,
  replaceScannedItem,
  updateScanSessionStatus,
} from "../services/scanSessionService";
import type {
  AnalysisResult,
  ModelInfo,
  ModelReadinessState,
} from "../types/analysis";
import type { ScannedClothingItem, ScanSessionRecord } from "../types/scan";
import type { PreparedScanImage } from "../utils/imageInput";

const READINESS_LABELS: Record<ModelReadinessState, string> = {
  ready: "AI model loaded and ready",
  dataset_not_ready: "AI model not trained yet (dataset pending)",
  model_not_trained: "AI model not trained yet",
  model_file_missing: "Trained model file missing",
  model_load_error: "Trained model failed to load",
};

export default function ScanClothesPage() {
  const { sessionId: routeSessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Model status
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);

  // Session & items state
  const [sessions, setSessions] = useState<ScanSessionRecord[]>([]);
  const [activeSession, setActiveSession] = useState<ScanSessionRecord | null>(
    null,
  );
  const [items, setItems] = useState<ScannedClothingItem[]>([]);
  const [loadingSession, setLoadingSession] = useState(true);
  const [viewMode, setViewMode] = useState<"scan" | "summary">("scan");

  // Current capture / rescan state
  const [preparedImage, setPreparedImage] = useState<PreparedScanImage | null>(
    null,
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [damagePhotos, setDamagePhotos] = useState<DamagePhotoItem[]>([]);
  const damagePhotosRef = useRef<DamagePhotoItem[]>([]);
  damagePhotosRef.current = damagePhotos;

  const [rescanTarget, setRescanTarget] = useState<ScannedClothingItem | null>(
    null,
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastScannedItem, setLastScannedItem] =
    useState<ScannedClothingItem | null>(null);
  const [pendingManualReviewNotice, setPendingManualReviewNotice] = useState<
    string | null
  >(null);

  const clearDamagePhotos = useCallback(() => {
    setDamagePhotos((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
  }, []);

  const clearCurrentCapture = useCallback(() => {
    setPreparedImage(null);
    setPendingManualReviewNotice(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    clearDamagePhotos();
  }, [clearDamagePhotos]);

  const handleAddDamagePhotos = useCallback(
    (preparedList: PreparedScanImage[]) => {
      if (preparedList.length === 0) return;
      setErrorMessage(null);
      setPendingManualReviewNotice(null);
      setDamagePhotos((prev) => {
        const remaining = MAX_DAMAGE_DETAIL_PHOTOS - prev.length;
        if (remaining <= 0) return prev;
        const existingHashes = new Set(prev.map((p) => p.sha256));
        const nextItems: DamagePhotoItem[] = [];
        for (const prepared of preparedList) {
          if (nextItems.length >= remaining) break;
          if (existingHashes.has(prepared.sha256)) continue;
          existingHashes.add(prepared.sha256);
          nextItems.push({
            id: `${prepared.sha256.slice(0, 12)}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            file: prepared.file,
            previewUrl: URL.createObjectURL(prepared.file),
            sha256: prepared.sha256,
            convertedFromHeic: prepared.convertedFromHeic,
          });
        }
        return nextItems.length > 0 ? [...prev, ...nextItems] : prev;
      });
    },
    [],
  );

  const handleRemoveDamagePhoto = useCallback((id: string) => {
    setPendingManualReviewNotice(null);
    setDamagePhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      for (const item of damagePhotosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  // Fetch AI model readiness once on mount (reuses existing GET /api/model-info)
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

  const refreshSessionsList = useCallback(async (userId: string) => {
    const all = await listUserScanSessions(userId);
    setSessions(all);
    return all;
  }, []);

  // Load requested or active open scan session from Supabase
  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingSession(true);
    setErrorMessage(null);

    (async () => {
      try {
        const sessionToLoad = routeSessionId
          ? (await loadScanSessionWithItems(user.id, routeSessionId)).session
          : await getOrCreateOpenScanSession(user.id);

        const loaded = await loadScanSessionWithItems(user.id, sessionToLoad.id);
        const allSessions = await refreshSessionsList(user.id);
        if (!active) return;

        setActiveSession(loaded.session);
        setItems(loaded.items);
        setSessions(allSessions);
        setViewMode(
          loaded.session.status === "completed" && loaded.items.length > 0
            ? "summary"
            : "scan",
        );
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not initialize scan session.",
        );
      } finally {
        if (active) setLoadingSession(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user, routeSessionId, refreshSessionsList]);

  const handleImageReady = (prepared: PreparedScanImage) => {
    setErrorMessage(null);
    setPendingManualReviewNotice(null);
    setLastScannedItem(null);
    setPreparedImage(prepared);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(prepared.file);
    });
  };

  const persistItem = async (
    analysisResult: AnalysisResult | null,
    unavailableDetail?: string | null,
  ) => {
    if (!user || !activeSession || !preparedImage) return;

    const preparedDamageImages: PreparedScanImage[] = damagePhotos.map((p) => ({
      file: p.file,
      convertedFromHeic: p.convertedFromHeic,
      originalName: p.file.name,
      sha256: p.sha256,
    }));

    let saved: ScannedClothingItem;
    if (rescanTarget) {
      saved = await replaceScannedItem({
        userId: user.id,
        sessionId: activeSession.id,
        itemId: rescanTarget.id,
        previousImagePath: rescanTarget.image_path,
        previousDamageImagePaths: rescanTarget.damage_image_paths,
        file: preparedImage.file,
        sha256: preparedImage.sha256,
        damageImages: preparedDamageImages,
        analysisResult,
        modelUnavailableReason: unavailableDetail,
      });
      setItems((prev) => prev.map((it) => (it.id === saved.id ? saved : it)));
      setRescanTarget(null);
    } else {
      saved = await addScannedItemToSession({
        userId: user.id,
        sessionId: activeSession.id,
        file: preparedImage.file,
        sha256: preparedImage.sha256,
        damageImages: preparedDamageImages,
        analysisResult,
        modelUnavailableReason: unavailableDetail,
      });
      setItems((prev) => [...prev, saved]);
    }

    setLastScannedItem(saved);
    clearCurrentCapture();
    const updatedSessions = await refreshSessionsList(user.id);
    const refreshedActive = updatedSessions.find(
      (s) => s.id === activeSession.id,
    );
    if (refreshedActive) setActiveSession(refreshedActive);
  };

  const handleAnalyzeAndAdd = async () => {
    if (!preparedImage || !user || !activeSession) {
      setErrorMessage(
        "Please take or select the required full-size clothing photo first.",
      );
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setPendingManualReviewNotice(null);
    setLastScannedItem(null);

    try {
      // Reuse POST /api/analyze with required full-size photo + optional damage close-ups
      const result = await analyzeImage(
        preparedImage.file,
        damagePhotos.map((p) => p.file),
      );
      await persistItem(result);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === "model_unavailable" || err.status === 503) {
          // Honest handling: image passed validation, but trained model isn't loaded yet.
          // Offer saving honestly as NEEDS_MANUAL_REVIEW with zero fabricated scores.
          setPendingManualReviewNotice(err.message);
        } else {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not analyze and save this clothing photo.",
        );
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveAsManualReview = async () => {
    if (!preparedImage || !user || !activeSession) return;
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      await persistItem(
        null,
        "Saved for manual review because the trained AI classification model is not yet loaded. No prediction or confidence score was fabricated.",
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not save item to scan session.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveItem = async (item: ScannedClothingItem) => {
    if (!user || !activeSession) return;
    setBusyItemId(item.id);
    setErrorMessage(null);
    try {
      await removeScannedItem(
        user.id,
        activeSession.id,
        item.id,
        item.image_path,
        item.damage_image_paths,
      );
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (lastScannedItem?.id === item.id) setLastScannedItem(null);
      if (rescanTarget?.id === item.id) setRescanTarget(null);
      await refreshSessionsList(user.id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not remove item.",
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleStartRescan = async (item: ScannedClothingItem) => {
    if (!user || !activeSession) return;
    if (activeSession.status === "completed") {
      try {
        const reopened = await updateScanSessionStatus(
          user.id,
          activeSession.id,
          "open",
        );
        setActiveSession(reopened);
      } catch {
        // continue to scan view anyway
      }
    }
    setRescanTarget(item);
    setLastScannedItem(null);
    clearCurrentCapture();
    setViewMode("scan");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleFinishScanning = async () => {
    if (!user || !activeSession) return;
    if (items.length === 0) {
      setErrorMessage("Scan at least one clothing item before viewing the summary.");
      return;
    }
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const completed = await updateScanSessionStatus(
        user.id,
        activeSession.id,
        "completed",
      );
      setActiveSession(completed);
      setRescanTarget(null);
      clearCurrentCapture();
      setViewMode("summary");
      await refreshSessionsList(user.id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not finish scan session.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReturnToScanning = async () => {
    if (!user || !activeSession) return;
    try {
      const reopened = await updateScanSessionStatus(
        user.id,
        activeSession.id,
        "open",
      );
      setActiveSession(reopened);
      await refreshSessionsList(user.id);
    } catch {
      // still allow returning to scan view
    }
    setViewMode("scan");
  };

  const handleStartNewSession = async () => {
    if (!user) return;
    setLoadingSession(true);
    setErrorMessage(null);
    try {
      const fresh = await createScanSession(user.id);
      setActiveSession(fresh);
      setItems([]);
      setRescanTarget(null);
      setLastScannedItem(null);
      clearCurrentCapture();
      setViewMode("scan");
      await refreshSessionsList(user.id);
      navigate(`/scan/${fresh.id}`, { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not start a new session.",
      );
    } finally {
      setLoadingSession(false);
    }
  };

  const handleSwitchSession = (nextId: string) => {
    if (!nextId || nextId === activeSession?.id) return;
    setRescanTarget(null);
    setLastScannedItem(null);
    clearCurrentCapture();
    navigate(`/scan/${nextId}`);
  };

  if (loadingSession) {
    return (
      <section className="section flex min-h-[50vh] items-center justify-center py-16">
        <div className="flex items-center gap-3 text-sm font-medium text-muted">
          <Loader2
            className="h-5 w-5 animate-spin text-forest"
            aria-hidden="true"
          />
          <span>Loading your scan session...</span>
        </div>
      </section>
    );
  }

  return (
    <section className="section py-6 sm:py-10 lg:py-14">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        {/* Session Switcher Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-charcoal/10 bg-white p-4 sm:flex-row sm:items-center sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="scan-session-select"
                className="block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Active Scan Session
              </label>
              <select
                id="scan-session-select"
                value={activeSession?.id ?? ""}
                onChange={(e) => handleSwitchSession(e.target.value)}
                className="mt-1 w-full rounded-lg border border-charcoal/15 bg-offwhite/60 px-2.5 py-1.5 text-base font-semibold text-charcoal focus:border-forest focus:outline-none sm:w-auto sm:max-w-full sm:py-1 sm:text-sm"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title || "Scan Session"} ({s.item_count}{" "}
                    {s.item_count === 1 ? "item" : "items"} &middot; {s.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className={`grid gap-2 sm:flex sm:flex-wrap sm:items-center ${
              items.length > 0 && viewMode === "scan"
                ? "grid-cols-2"
                : "grid-cols-1"
            }`}
          >
            <button
              type="button"
              onClick={handleStartNewSession}
              className="btn-secondary min-h-[40px] px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              New Session
            </button>
            {items.length > 0 && viewMode === "scan" && (
              <button
                type="button"
                onClick={handleFinishScanning}
                disabled={isProcessing}
                className="btn-primary min-h-[40px] px-3.5 py-2 text-xs sm:px-4"
              >
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Finish ({items.length})
              </button>
            )}
          </div>
        </div>

        {/* Summary View OR Active Scanner View */}
        {viewMode === "summary" && activeSession ? (
          <BatchSummaryView
            session={activeSession}
            items={items}
            busyItemId={busyItemId}
            onReturnToScanning={handleReturnToScanning}
            onStartNewSession={handleStartNewSession}
            onRescanItem={handleStartRescan}
            onRemoveItem={handleRemoveItem}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left/Main column: Camera/Gallery Scanner */}
            <div className="space-y-5 lg:col-span-7">
              <div className="card border border-charcoal/10 p-4 sm:p-6 lg:p-7">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
                      Batch Clothing Scanner
                    </p>
                    <h1 className="mt-1 text-xl font-bold text-charcoal sm:text-2xl">
                      {rescanTarget
                        ? "Rescan Clothing Item"
                        : "Scan Your Clothes"}
                    </h1>
                    <p className="mt-1 text-xs text-muted sm:text-sm">
                      Scan items one by one in this session. You can add as many
                      garments as you like before pressing Finish Scanning.
                    </p>
                  </div>
                </div>

                {/* Rescan mode indicator */}
                {rescanTarget && (
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-repair/30 bg-repair/10 px-4 py-3 text-xs text-charcoal">
                    <span>
                      <strong>Rescan Mode:</strong> Replacing an existing item in
                      this session.
                    </span>
                    <button
                      type="button"
                      onClick={() => setRescanTarget(null)}
                      className="font-semibold text-forest hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Honest AI model status pill */}
                <div className="mt-4">
                  {backendOffline ? (
                    <div className="flex items-center gap-2 rounded-xl border border-recycle/30 bg-recycle/10 px-3.5 py-2.5 text-xs text-charcoal">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-recycle"
                        aria-hidden="true"
                      />
                      <span>
                        FastAPI backend is offline. Start the backend server to
                        analyze clothing photos.
                      </span>
                    </div>
                  ) : modelInfo?.model_status === "available" ? (
                    <div className="flex items-center gap-2 rounded-xl border border-donate/25 bg-donate/10 px-3.5 py-2.5 text-xs font-medium text-donate">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        AI model ready ({modelInfo.model_backbone}
                        {modelInfo.model_version
                          ? ` · v${modelInfo.model_version}`
                          : ""}
                        )
                      </span>
                    </div>
                  ) : modelInfo ? (
                    <div className="flex items-start gap-2 rounded-xl border border-beige bg-beige/20 px-3.5 py-2.5 text-xs text-charcoal">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-forest"
                        aria-hidden="true"
                      />
                      <span>
                        <strong>
                          {modelInfo.readiness_state
                            ? READINESS_LABELS[modelInfo.readiness_state]
                            : "AI model unavailable"}
                          :
                        </strong>{" "}
                        Photos are still validated and can be queued honestly as{" "}
                        <strong>NEEDS MANUAL REVIEW</strong> with no fabricated
                        predictions.
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Step 1: Required Full-Size Camera & Gallery Input */}
                <div className="mt-5">
                  <div className="mb-2.5 flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-sm font-bold text-charcoal">
                      1. Full-Size Clothing Photo
                    </h2>
                    <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                      Required &middot; 1 photo
                    </span>
                  </div>
                  <CameraCaptureInput
                    preparedImage={preparedImage}
                    previewUrl={previewUrl}
                    disabled={isProcessing}
                    onImageReady={handleImageReady}
                    onImageClear={clearCurrentCapture}
                    onError={(msg) => setErrorMessage(msg)}
                  />
                </div>

                {/* Step 2: Optional Repeatable Damage Detail Close-Up Photos */}
                <div className="mt-4">
                  <DamageDetailPhotosInput
                    hasFullPhoto={Boolean(preparedImage)}
                    photos={damagePhotos}
                    disabled={isProcessing}
                    onAddPhotos={handleAddDamagePhotos}
                    onRemovePhoto={handleRemoveDamagePhoto}
                    onClearAll={clearDamagePhotos}
                    onError={(msg) => setErrorMessage(msg)}
                  />
                </div>

                {/* Error message */}
                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-xl border border-recycle/30 bg-recycle/10 p-3.5 text-xs text-charcoal"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-recycle"
                      aria-hidden="true"
                    />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* Honest model-unavailable fallback inside batch scan */}
                {pendingManualReviewNotice && preparedImage && (
                  <div
                    role="status"
                    className="mt-4 rounded-2xl border border-beige bg-beige/20 p-4 text-xs text-charcoal"
                  >
                    <p className="font-heading text-sm font-bold text-charcoal">
                      Image Validated — AI Model Not Loaded Yet
                    </p>
                    <p className="mt-1 leading-relaxed text-charcoal/85">
                      Your photo passed backend image validation, and ReWear AI
                      accepts every garment for assessment. Because no trained
                      model checkpoint is loaded yet, no condition or confidence
                      score is invented. You can save this item to your session
                      under <strong>NEEDS MANUAL REVIEW</strong> now.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      <button
                        type="button"
                        onClick={handleSaveAsManualReview}
                        disabled={isProcessing}
                        className="btn-primary w-full px-4 py-2.5 text-xs sm:w-auto"
                      >
                        {isProcessing ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          "Add as Needs Manual Review"
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={clearCurrentCapture}
                        disabled={isProcessing}
                        className="btn-secondary w-full px-4 py-2.5 text-xs sm:w-auto"
                      >
                        Discard Photo
                      </button>
                    </div>
                  </div>
                )}

                {/* Analyze & Add button */}
                <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                    <Info
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest"
                      aria-hidden="true"
                    />
                    AI performs an initial visual assessment only (cannot detect
                    hidden damage, odor, mold, or contamination).
                  </p>
                  <button
                    type="button"
                    onClick={handleAnalyzeAndAdd}
                    disabled={!preparedImage || isProcessing}
                    className="btn-primary w-full shrink-0 text-sm sm:w-auto"
                  >
                    {isProcessing ? (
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
                        {rescanTarget
                          ? damagePhotos.length > 0
                            ? `Analyze & Replace (${1 + damagePhotos.length} Photos)`
                            : "Analyze & Replace Item"
                          : damagePhotos.length > 0
                            ? `Analyze & Add (${1 + damagePhotos.length} Photos)`
                            : "Analyze & Add to Session"}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Newly scanned item confirmation card */}
              {lastScannedItem && (
                <div className="card border border-donate/30 bg-donate/5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-donate">
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      <h2 className="font-heading text-base font-bold text-charcoal">
                        Item Saved to Scan Session
                      </h2>
                    </div>
                    <CategoryBadge
                      category={
                        lastScannedItem.recommended_action ??
                        "NEEDS_MANUAL_REVIEW"
                      }
                    />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-charcoal/85">
                    {lastScannedItem.explanation}
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                    <button
                      type="button"
                      onClick={() => setLastScannedItem(null)}
                      className="btn-secondary w-full px-4 py-2.5 text-xs sm:w-auto"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Scan Another Item
                    </button>
                    <button
                      type="button"
                      onClick={handleFinishScanning}
                      className="btn-primary w-full px-4 py-2.5 text-xs sm:w-auto"
                    >
                      <ClipboardCheck
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      Finish Scanning ({items.length})
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right column: Previously scanned items in current session */}
            <aside className="lg:col-span-5">
              <div className="card border border-charcoal/10 p-4 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-charcoal">
                      Scanned Items ({items.length})
                    </h2>
                    <p className="text-xs text-muted">
                      Saved privately in Supabase Storage &amp; database (status:
                      pending)
                    </p>
                  </div>
                </div>

                {items.length === 0 ? (
                  <div className="mt-5 rounded-xl bg-offwhite/70 p-6 text-center text-sm text-muted">
                    No items scanned in this session yet. Take or upload your
                    first clothing photo to begin.
                  </div>
                ) : (
                  <>
                    <ul className="mt-4 max-h-[480px] space-y-3 overflow-y-auto pr-1">
                      {items.map((item, idx) => {
                        const isBusy = busyItemId === item.id;
                        return (
                          <li
                            key={item.id}
                            className="flex items-center gap-3 rounded-xl border border-charcoal/10 bg-offwhite/40 p-3"
                          >
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-charcoal/5">
                              {item.signed_url ? (
                                <img
                                  src={item.signed_url}
                                  alt={`Item #${idx + 1}`}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full items-center justify-center text-[10px] text-muted">
                                  No preview
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-charcoal">
                                  #{idx + 1}
                                </span>
                                <CategoryBadge
                                  category={
                                    item.recommended_action ??
                                    "NEEDS_MANUAL_REVIEW"
                                  }
                                />
                                {(item.damage_image_paths?.length ?? 0) > 0 && (
                                  <span className="rounded-full bg-repair/15 px-2 py-0.5 text-[10px] font-semibold text-repair">
                                    +{item.damage_image_paths?.length} close-up
                                    {(item.damage_image_paths?.length ?? 0) > 1
                                      ? "s"
                                      : ""}
                                  </span>
                                )}
                              </div>
                              {item.confidence !== null && (
                                <p className="mt-1 text-[11px] font-medium text-forest">
                                  Confidence:{" "}
                                  {(item.confidence * 100).toFixed(0)}%
                                </p>
                              )}
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">
                                {item.explanation || "Pending review"}
                              </p>
                            </div>

                            <div className="flex shrink-0 flex-col gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartRescan(item)}
                                disabled={isBusy}
                                title="Rescan item"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-charcoal/10 bg-white text-muted hover:border-forest/30 hover:text-forest"
                                aria-label={`Rescan item ${idx + 1}`}
                              >
                                <RefreshCw className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(item)}
                                disabled={isBusy}
                                title="Remove item"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-charcoal/10 bg-white text-muted hover:border-recycle/30 hover:bg-recycle/10 hover:text-recycle"
                                aria-label={`Remove item ${idx + 1}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <button
                      type="button"
                      onClick={handleFinishScanning}
                      disabled={isProcessing}
                      className="btn-primary mt-5 w-full text-sm"
                    >
                      <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                      Finish Scanning &amp; View Summary
                    </button>
                  </>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}

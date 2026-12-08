import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { AnalysisResult } from "../types/analysis";
import {
  emptyPickupInformation,
  type PickupInformation,
} from "../types/pickup";

const PICKUP_STORAGE_KEY = "rewear_ai_pickup_info_v1";

interface SubmissionContextValue {
  pickupInfo: PickupInformation;
  setPickupInfo: (info: PickupInformation) => void;
  hasPickupInfo: boolean;
  imageFile: File | null;
  imagePreviewUrl: string | null;
  setImageFile: (file: File | null) => void;
  analysisResult: AnalysisResult | null;
  setAnalysisResult: (result: AnalysisResult | null) => void;
  /**
   * True when the user attempted analysis while the real AI model checkpoint
   * was unavailable. Allows rendering an honest summary on /result with zero
   * fabricated predictions.
   */
  modelUnavailableNotice: string | null;
  setModelUnavailableNotice: (notice: string | null) => void;
  clearImage: () => void;
  resetSubmission: () => void;
}

const SubmissionContext = createContext<SubmissionContextValue | undefined>(
  undefined,
);

function loadStoredPickupInfo(): PickupInformation {
  try {
    const raw = sessionStorage.getItem(PICKUP_STORAGE_KEY);
    if (!raw) return emptyPickupInformation;
    const parsed = JSON.parse(raw) as Partial<PickupInformation>;
    return {
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
      whatsapp: typeof parsed.whatsapp === "string" ? parsed.whatsapp : "",
      address: typeof parsed.address === "string" ? parsed.address : "",
    };
  } catch {
    return emptyPickupInformation;
  }
}

export function SubmissionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [pickupInfo, setPickupInfoState] = useState<PickupInformation>(
    loadStoredPickupInfo,
  );
  const [imageFile, setImageFileState] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(
    null,
  );
  const [modelUnavailableNotice, setModelUnavailableNotice] = useState<
    string | null
  >(null);

  const setPickupInfo = useCallback((info: PickupInformation) => {
    setPickupInfoState(info);
    try {
      sessionStorage.setItem(PICKUP_STORAGE_KEY, JSON.stringify(info));
    } catch {
      // Ignore storage errors (e.g., private browsing quota)
    }
  }, []);

  const setImageFile = useCallback((file: File | null) => {
    setImageFileState(file);
    setAnalysisResult(null);
    setModelUnavailableNotice(null);
    setImagePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
  }, []);

  const clearImage = useCallback(() => {
    setImageFile(null);
  }, [setImageFile]);

  const resetSubmission = useCallback(() => {
    setImageFile(null);
    setAnalysisResult(null);
    setModelUnavailableNotice(null);
  }, [setImageFile]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const hasPickupInfo = useMemo(() => {
    return (
      pickupInfo.fullName.trim().length > 0 &&
      pickupInfo.email.trim().length > 0 &&
      pickupInfo.whatsapp.trim().length > 0 &&
      pickupInfo.address.trim().length > 0
    );
  }, [pickupInfo]);

  const value = useMemo<SubmissionContextValue>(
    () => ({
      pickupInfo,
      setPickupInfo,
      hasPickupInfo,
      imageFile,
      imagePreviewUrl,
      setImageFile,
      analysisResult,
      setAnalysisResult,
      modelUnavailableNotice,
      setModelUnavailableNotice,
      clearImage,
      resetSubmission,
    }),
    [
      pickupInfo,
      setPickupInfo,
      hasPickupInfo,
      imageFile,
      imagePreviewUrl,
      setImageFile,
      analysisResult,
      modelUnavailableNotice,
      clearImage,
      resetSubmission,
    ],
  );

  return (
    <SubmissionContext.Provider value={value}>
      {children}
    </SubmissionContext.Provider>
  );
}

export function useSubmission(): SubmissionContextValue {
  const ctx = useContext(SubmissionContext);
  if (!ctx) {
    throw new Error("useSubmission must be used inside a SubmissionProvider");
  }
  return ctx;
}

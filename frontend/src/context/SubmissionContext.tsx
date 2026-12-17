import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  MAX_DAMAGE_DETAIL_PHOTOS,
  type DamagePhotoItem,
} from "../components/DamageDetailPhotosInput";
import type { AnalysisResult } from "../types/analysis";
import {
  emptyPickupInformation,
  type PickupInformation,
} from "../types/pickup";
import type { PreparedScanImage } from "../utils/imageInput";

const PICKUP_STORAGE_KEY = "rewear_ai_pickup_info_v1";

interface SubmissionContextValue {
  pickupInfo: PickupInformation;
  setPickupInfo: (info: PickupInformation) => void;
  hasPickupInfo: boolean;
  imageFile: File | null;
  imagePreviewUrl: string | null;
  setImageFile: (file: File | null) => void;
  damagePhotos: DamagePhotoItem[];
  addDamagePhotos: (preparedList: PreparedScanImage[]) => void;
  removeDamagePhoto: (id: string) => void;
  clearDamagePhotos: () => void;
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
  const [damagePhotos, setDamagePhotos] = useState<DamagePhotoItem[]>([]);
  const damagePhotosRef = useRef<DamagePhotoItem[]>([]);
  damagePhotosRef.current = damagePhotos;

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

  const addDamagePhotos = useCallback((preparedList: PreparedScanImage[]) => {
    if (preparedList.length === 0) return;
    setAnalysisResult(null);
    setModelUnavailableNotice(null);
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
  }, []);

  const removeDamagePhoto = useCallback((id: string) => {
    setAnalysisResult(null);
    setModelUnavailableNotice(null);
    setDamagePhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }, []);

  const clearDamagePhotos = useCallback(() => {
    setAnalysisResult(null);
    setModelUnavailableNotice(null);
    setDamagePhotos((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
  }, []);

  const clearImage = useCallback(() => {
    setImageFile(null);
  }, [setImageFile]);

  const resetSubmission = useCallback(() => {
    setImageFile(null);
    clearDamagePhotos();
    setAnalysisResult(null);
    setModelUnavailableNotice(null);
  }, [setImageFile, clearDamagePhotos]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    return () => {
      for (const item of damagePhotosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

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
      damagePhotos,
      addDamagePhotos,
      removeDamagePhoto,
      clearDamagePhotos,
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
      damagePhotos,
      addDamagePhotos,
      removeDamagePhoto,
      clearDamagePhotos,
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

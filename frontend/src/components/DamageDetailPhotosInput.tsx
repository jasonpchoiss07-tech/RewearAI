import React, { useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  prepareScanImageFile,
  SCAN_ACCEPTED_EXTENSIONS,
  type PreparedScanImage,
} from "../utils/imageInput";
import { formatFileSize } from "../utils/validation";

export const MAX_DAMAGE_DETAIL_PHOTOS = 10;

export interface DamagePhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  sha256: string;
  convertedFromHeic: boolean;
}

interface DamageDetailPhotosInputProps {
  hasFullPhoto: boolean;
  photos: DamagePhotoItem[];
  maxPhotos?: number;
  disabled?: boolean;
  onAddPhotos: (prepared: PreparedScanImage[]) => void;
  onRemovePhoto: (id: string) => void;
  onClearAll: () => void;
  onError: (message: string) => void;
}

export default function DamageDetailPhotosInput({
  hasFullPhoto,
  photos,
  maxPhotos = MAX_DAMAGE_DETAIL_PHOTOS,
  disabled = false,
  onAddPhotos,
  onRemovePhoto,
  onClearAll,
  onError,
}: DamageDetailPhotosInputProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);

  const remainingSlots = Math.max(0, maxPhotos - photos.length);
  const isLocked = !hasFullPhoto;
  const isBusy = disabled || isPreparing || isLocked;

  const processFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0 || isBusy) return;
    if (remainingSlots <= 0) {
      onError(
        `Maximum of ${maxPhotos} damage close-up photos reached for this clothing item.`,
      );
      return;
    }

    const candidates = Array.from(fileList);
    const toProcess = candidates.slice(0, remainingSlots);
    const truncated = candidates.length > remainingSlots;

    setIsPreparing(true);
    const ready: PreparedScanImage[] = [];
    const errors: string[] = [];
    const existingHashes = new Set(photos.map((p) => p.sha256));

    try {
      for (const candidate of toProcess) {
        try {
          const prepared = await prepareScanImageFile(candidate);
          if (existingHashes.has(prepared.sha256)) {
            errors.push(
              `"${candidate.name}" was skipped because the same close-up photo is already added.`,
            );
            continue;
          }
          existingHashes.add(prepared.sha256);
          ready.push(prepared);
        } catch (err) {
          errors.push(
            `${candidate.name}: ${
              err instanceof Error
                ? err.message
                : "Could not read the selected image."
            }`,
          );
        }
      }

      if (ready.length > 0) {
        onAddPhotos(ready);
      }

      if (truncated) {
        errors.push(
          `Only the first ${remainingSlots} photo(s) were added (max ${maxPhotos} damage close-ups per item).`,
        );
      }

      if (errors.length > 0) {
        onError(errors.join(" "));
      }
    } finally {
      setIsPreparing(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    void processFiles(selected);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    void processFiles(e.dataTransfer.files);
  };

  return (
    <div className="rounded-2xl border border-charcoal/10 bg-offwhite/45 p-4 sm:p-5">
      {/* Hidden camera & gallery inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Take close-up damage photo with camera"
        disabled={isBusy || remainingSlots === 0}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept={SCAN_ACCEPTED_EXTENSIONS}
        multiple
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose close-up damage photos from gallery"
        disabled={isBusy || remainingSlots === 0}
      />

      {/* Section header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-repair/15 text-repair">
            <Search className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-sm font-bold text-charcoal sm:text-base">
                2. Damage / Defect Close-Up Photos
              </h2>
              <span className="rounded-full bg-charcoal/10 px-2.5 py-0.5 text-[11px] font-semibold text-charcoal/80">
                Optional &middot; {photos.length}/{maxPhotos}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Have holes, tears, stains, scuffs, or loose seams? Add one or more
              close-up photos for a more detailed and accurate AI assessment.
            </p>
          </div>
        </div>

        {photos.length > 1 && (
          <button
            type="button"
            onClick={onClearAll}
            disabled={disabled || isPreparing}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-recycle hover:bg-recycle/10"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear All
          </button>
        )}
      </div>

      {/* Locked state before the required full-size photo is provided */}
      {isLocked ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-charcoal/20 bg-white/70 px-4 py-3.5 text-xs text-muted">
          <Lock
            className="h-4 w-4 shrink-0 text-charcoal/50"
            aria-hidden="true"
          />
          <span>
            Upload the required <strong>1 full-size clothing photo</strong>{" "}
            above first to add optional close-up damage photos (holes, stains,
            tears, or scuffs).
          </span>
        </div>
      ) : (
        <>
          {/* Added close-up thumbnails grid */}
          {photos.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {photos.map((photo, index) => (
                <div
                  key={photo.id}
                  className="group relative overflow-hidden rounded-xl border border-charcoal/15 bg-white"
                >
                  <div className="relative aspect-square bg-charcoal/5">
                    <img
                      src={photo.previewUrl}
                      alt={`Damage detail close-up #${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-charcoal/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Detail #{index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemovePhoto(photo.id)}
                      disabled={disabled || isPreparing}
                      aria-label={`Remove damage close-up photo ${index + 1}`}
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-recycle shadow hover:bg-recycle hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="px-2.5 py-1.5">
                    <p className="truncate text-[11px] font-medium text-charcoal">
                      {photo.file.name}
                    </p>
                    <p className="text-[10px] text-muted">
                      {formatFileSize(photo.file.size)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Repeatable add bar / dropzone */}
          {remainingSlots > 0 ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isBusy) setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={handleDrop}
              className={`mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-4 text-center transition-colors sm:flex-row sm:text-left ${
                isDragging
                  ? "border-forest bg-forest/5"
                  : "border-charcoal/20 bg-white/80 hover:border-forest/50"
              }`}
            >
              {isPreparing ? (
                <div className="flex w-full items-center justify-center gap-2.5 py-1 text-xs font-semibold text-charcoal">
                  <Loader2
                    className="h-4 w-4 animate-spin text-forest"
                    aria-hidden="true"
                  />
                  <span>Preparing close-up photo(s)...</span>
                </div>
              ) : (
                <>
                  <div className="text-xs text-muted">
                    <p className="font-semibold text-charcoal">
                      {photos.length === 0
                        ? "Add close-up photos of damaged areas (optional)"
                        : "Have another hole, stain, or tear? Add more close-ups"}
                    </p>
                    <p className="mt-0.5 text-[11px]">
                      Add one by one or select multiple photos at once &middot;
                      Up to {maxPhotos} close-ups ({remainingSlots} left)
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isBusy}
                      className="btn-secondary min-h-[38px] w-full px-3.5 py-2 text-xs sm:w-auto"
                    >
                      <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Take Close-Up
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      disabled={isBusy}
                      className="btn-secondary min-h-[38px] w-full px-3.5 py-2 text-xs sm:w-auto"
                    >
                      {photos.length === 0 ? (
                        <ImagePlus
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Plus
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      {photos.length === 0
                        ? "Add Damage Photo(s)"
                        : "Add Another Photo"}
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <p className="mt-3 text-xs font-medium text-muted">
              Maximum of {maxPhotos} damage close-up photos reached for this
              clothing item.
            </p>
          )}
        </>
      )}
    </div>
  );
}

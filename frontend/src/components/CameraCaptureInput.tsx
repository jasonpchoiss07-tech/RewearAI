import React, { useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  prepareScanImageFile,
  SCAN_ACCEPTED_EXTENSIONS,
  type PreparedScanImage,
} from "../utils/imageInput";
import { formatFileSize } from "../utils/validation";

interface CameraCaptureInputProps {
  preparedImage: PreparedScanImage | null;
  previewUrl: string | null;
  disabled?: boolean;
  onImageReady: (prepared: PreparedScanImage) => void;
  onImageClear: () => void;
  onError: (message: string) => void;
}

export default function CameraCaptureInput({
  preparedImage,
  previewUrl,
  disabled = false,
  onImageReady,
  onImageClear,
  onError,
}: CameraCaptureInputProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);

  const handleRawFile = async (candidate: File | undefined) => {
    if (!candidate || disabled) return;
    setIsPreparing(true);
    try {
      const prepared = await prepareScanImageFile(candidate);
      onImageReady(prepared);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : "Could not read the selected clothing image.",
      );
    } finally {
      setIsPreparing(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    void handleRawFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || isPreparing) return;
    const file = e.dataTransfer.files?.[0];
    void handleRawFile(file);
  };

  const isBusy = disabled || isPreparing;

  return (
    <div>
      {/* Direct smartphone camera capture input */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Take clothing photo with camera"
        disabled={isBusy}
      />

      {/* Gallery / file picker input supporting JPG, JPEG, PNG, WEBP, HEIC, HEIF */}
      <input
        ref={galleryInputRef}
        type="file"
        accept={SCAN_ACCEPTED_EXTENSIONS}
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose clothing photo from gallery"
        disabled={isBusy}
      />

      {!preparedImage || !previewUrl ? (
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
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors sm:px-5 sm:py-10 ${
            isDragging
              ? "border-forest bg-forest/5"
              : "border-charcoal/20 bg-offwhite/50"
          }`}
        >
          {isPreparing ? (
            <div className="flex flex-col items-center py-4">
              <Loader2
                className="h-9 w-9 animate-spin text-forest"
                aria-hidden="true"
              />
              <p className="mt-3 font-heading text-sm font-semibold text-charcoal">
                Preparing image (converting HEIC/HEIF if needed)...
              </p>
            </div>
          ) : (
            <>
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-forest/10 text-forest">
                <Camera className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="mt-4 font-heading text-base font-bold text-charcoal">
                Capture or Choose 1 Full-Size Clothing Photo
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted sm:text-sm">
                Show the <strong>entire clothing item</strong> clearly first.
                Supports JPG, JPEG, PNG, WEBP, HEIC, and HEIF (auto-converted to
                JPEG, max 5 MB).
              </p>

              <div className="mt-5 flex w-full flex-col justify-center gap-2.5 sm:mt-6 sm:w-auto sm:flex-row sm:gap-3">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isBusy}
                  className="btn-primary min-h-[46px] w-full text-sm sm:w-auto"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Take Photo
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={isBusy}
                  className="btn-secondary min-h-[46px] w-full text-sm sm:w-auto"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  Choose from Gallery
                </button>
              </div>
              <p className="mt-3 hidden text-xs text-muted sm:block">
                Or drag and drop an image file anywhere in this box
              </p>
            </>
          )}
        </div>
      ) : (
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
          className={`overflow-hidden rounded-2xl border bg-offwhite/40 transition-colors ${
            isDragging ? "border-forest bg-forest/5" : "border-charcoal/15"
          }`}
        >
          <div className="relative flex items-center justify-center bg-charcoal/5 p-3 sm:p-4">
            <img
              src={previewUrl}
              alt="Selected clothing item preview"
              className="max-h-64 w-auto max-w-full rounded-xl object-contain sm:max-h-80"
            />
            {isPreparing && (
              <div className="absolute inset-0 flex items-center justify-center bg-offwhite/80">
                <Loader2 className="h-7 w-7 animate-spin text-forest" />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-charcoal/10 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-charcoal">
                {preparedImage.file.name}
              </p>
              <p className="text-xs text-muted">
                {formatFileSize(preparedImage.file.size)} &middot;{" "}
                {preparedImage.file.type.replace("image/", "").toUpperCase()}
                {preparedImage.convertedFromHeic
                  ? " (converted from HEIC/HEIF)"
                  : ""}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={isBusy}
                className="btn-secondary min-h-[40px] px-2.5 py-2 text-xs sm:px-3.5"
              >
                <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Retake
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                disabled={isBusy}
                className="btn-secondary min-h-[40px] px-2.5 py-2 text-xs sm:px-3.5"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Replace
              </button>
              <button
                type="button"
                onClick={onImageClear}
                disabled={isBusy}
                className="btn-ghost min-h-[40px] px-2.5 py-2 text-xs text-recycle hover:bg-recycle/10 sm:px-3.5"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

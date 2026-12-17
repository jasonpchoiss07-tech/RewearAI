import React, { useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  ACCEPTED_EXTENSIONS,
  formatFileSize,
  validateImageFile,
} from "../utils/validation";

interface UploadDropzoneProps {
  file: File | null;
  previewUrl: string | null;
  disabled?: boolean;
  onFileSelect: (file: File) => void;
  onFileRemove: () => void;
  onValidationError: (message: string) => void;
}

export default function UploadDropzone({
  file,
  previewUrl,
  disabled = false,
  onFileSelect,
  onFileRemove,
  onValidationError,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleCandidateFile = (candidate: File | undefined) => {
    if (!candidate) return;
    const validation = validateImageFile(candidate);
    if (!validation.valid) {
      onValidationError(
        validation.error || "Please choose a valid clothing image.",
      );
      return;
    }
    onFileSelect(candidate);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const candidate = e.target.files?.[0];
    handleCandidateFile(candidate);
    // Reset value so selecting the same file again triggers onChange.
    e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const candidate = e.dataTransfer.files?.[0];
    handleCandidateFile(candidate);
  };

  const openFilePicker = () => {
    if (!disabled) {
      inputRef.current?.click();
    }
  };

  const openCameraPicker = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!disabled) {
      cameraInputRef.current?.click();
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Upload clothing image"
        disabled={disabled}
      />

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Take clothing photo with camera"
        disabled={disabled}
      />

      {!file || !previewUrl ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={openFilePicker}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openFilePicker();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors sm:px-6 sm:py-12 ${
            isDragging
              ? "border-forest bg-forest/5"
              : "border-charcoal/20 bg-offwhite/50 hover:border-forest/60 hover:bg-offwhite"
          } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest sm:h-14 sm:w-14">
            <Upload className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
          </span>
          <p className="mt-4 font-heading text-base font-semibold text-charcoal">
            Upload or take a full-size photo of your clothing item
          </p>
          <p className="mt-1.5 text-xs text-muted sm:text-sm">
            Show the whole garment clearly &middot; JPG, JPEG, PNG, or WEBP
            &middot; Max 5 MB
          </p>
          <div className="mt-5 flex w-full flex-col justify-center gap-2.5 sm:w-auto sm:flex-row sm:gap-3">
            <button
              type="button"
              onClick={openCameraPicker}
              disabled={disabled}
              className="btn-primary w-full px-5 py-2.5 text-sm sm:hidden"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Take Photo
            </button>
            <span className="btn-secondary w-full px-5 py-2.5 text-sm sm:w-auto">
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              Select Image
            </span>
          </div>
          <p className="mt-3 hidden text-xs text-muted sm:block">
            Or drag and drop a photo anywhere in this box
          </p>
        </div>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`overflow-hidden rounded-2xl border bg-offwhite/40 transition-colors ${
            isDragging ? "border-forest bg-forest/5" : "border-charcoal/15"
          }`}
        >
          <div className="flex items-center justify-center bg-charcoal/5 p-3 sm:p-4">
            <img
              src={previewUrl}
              alt="Uploaded clothing preview"
              className="max-h-64 w-auto max-w-full rounded-xl object-contain sm:max-h-80"
            />
          </div>
          <div className="flex flex-col gap-3 border-t border-charcoal/10 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-charcoal">
                {file.name}
              </p>
              <p className="text-xs text-muted">
                {formatFileSize(file.size)} &middot;{" "}
                {file.type.replace("image/", "").toUpperCase()}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={openFilePicker}
                disabled={disabled}
                className="btn-secondary min-h-[40px] px-4 py-2 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Replace
              </button>
              <button
                type="button"
                onClick={onFileRemove}
                disabled={disabled}
                className="btn-ghost min-h-[40px] px-4 py-2 text-xs text-recycle hover:bg-recycle/10"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

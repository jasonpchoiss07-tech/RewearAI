import { MAX_FILE_SIZE } from "./validation";

export const SCAN_ACCEPTED_EXTENSIONS =
  ".jpg,.jpeg,.png,.webp,.heic,.heif";

export const SCAN_ACCEPTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
]);

// Allow slightly larger raw HEIC/HEIF uploads before converting to compressed JPEG.
export const MAX_RAW_HEIC_SIZE = 12 * 1024 * 1024; // 12 MB

export interface PreparedScanImage {
  file: File;
  convertedFromHeic: boolean;
  originalName: string;
  sha256: string;
}

export function isHeicOrHeifFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return (
    name.endsWith(".heic") ||
    name.endsWith(".heif") ||
    type === "image/heic" ||
    type === "image/heif" ||
    type === "image/heic-sequence" ||
    type === "image/heif-sequence"
  );
}

export function isSupportedScanImage(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  if (SCAN_ACCEPTED_MIME_TYPES.has(type)) return true;
  return (
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg") ||
    name.endsWith(".png") ||
    name.endsWith(".webp") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

export async function computeFileSha256(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic fingerprint if crypto.subtle is unavailable (non-HTTPS LAN)
  const bytes = new Uint8Array(buffer);
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 2048))) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return `${bytes.length.toString(16)}_${(h >>> 0).toString(16)}`;
}

/**
 * Validate a camera/gallery image file, convert HEIC/HEIF to JPEG in-browser
 * before backend inference and Supabase Storage upload, enforce 5 MB final size,
 * and return a SHA-256 hash to prevent duplicate storage uploads.
 */
export async function prepareScanImageFile(
  inputFile: File,
): Promise<PreparedScanImage> {
  if (!inputFile || inputFile.size === 0) {
    throw new Error("The selected image file is empty.");
  }

  if (!isSupportedScanImage(inputFile)) {
    throw new Error(
      "Unsupported file format. Please use JPG, JPEG, PNG, WEBP, HEIC, or HEIF.",
    );
  }

  const isHeic = isHeicOrHeifFile(inputFile);
  if (isHeic) {
    if (inputFile.size > MAX_RAW_HEIC_SIZE) {
      throw new Error(
        "HEIC/HEIF image is too large. Maximum raw size is 12 MB.",
      );
    }
    const { default: heic2any } = await import("heic2any");
    let converted: Blob | Blob[];
    try {
      converted = await heic2any({
        blob: inputFile,
        toType: "image/jpeg",
        quality: 0.88,
      });
    } catch {
      throw new Error(
        "Could not convert this HEIC/HEIF image. Please try another photo or convert it to JPG.",
      );
    }

    const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
    const baseName = inputFile.name.replace(/\.(heic|heif)$/i, "") || "clothing_photo";
    const jpegFile = new File([jpegBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });

    if (jpegFile.size > MAX_FILE_SIZE) {
      throw new Error(
        "Converted image exceeds the 5 MB limit. Please capture a smaller photo.",
      );
    }

    const sha256 = await computeFileSha256(jpegFile);
    return {
      file: jpegFile,
      convertedFromHeic: true,
      originalName: inputFile.name,
      sha256,
    };
  }

  if (inputFile.size > MAX_FILE_SIZE) {
    throw new Error("Image is too large. Maximum size is 5 MB.");
  }

  // Normalize missing MIME type (some mobile browsers omit file.type)
  let normalizedFile = inputFile;
  if (!inputFile.type) {
    const ext = inputFile.name.toLowerCase();
    const inferred = ext.endsWith(".png")
      ? "image/png"
      : ext.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
    normalizedFile = new File([inputFile], inputFile.name, {
      type: inferred,
      lastModified: inputFile.lastModified,
    });
  }

  const sha256 = await computeFileSha256(normalizedFile);
  return {
    file: normalizedFile,
    convertedFromHeic: false,
    originalName: inputFile.name,
    sha256,
  };
}

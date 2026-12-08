import type { PickupErrors, PickupInformation } from "../types/pickup";

export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
export const ACCEPTED_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
];
export const ACCEPTED_EXTENSIONS = ".jpg,.jpeg,.png,.webp";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Indonesian numbers: 08xxxxxxxxxx or +628xxxxxxxxxx (kept permissive).
const PHONE_RE = /^(?:\+?62|0)8[1-9][0-9]{6,11}$/;

export function validatePickup(info: PickupInformation): PickupErrors {
  const errors: PickupErrors = {};

  const name = info.fullName.trim();
  if (!name) errors.fullName = "Full name is required.";
  else if (name.length < 2) errors.fullName = "Full name is too short.";
  else if (name.length > 120) errors.fullName = "Full name is too long.";

  const email = info.email.trim();
  if (!email) errors.email = "Email is required.";
  else if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";

  const phone = info.whatsapp.replace(/[\s\-()]/g, "");
  if (!phone) errors.whatsapp = "WhatsApp number is required.";
  else if (!PHONE_RE.test(phone))
    errors.whatsapp = "Enter a valid Indonesian WhatsApp number.";

  const address = info.address.trim();
  if (!address) errors.address = "Home address is required.";
  else if (address.length < 10)
    errors.address = "Please enter your complete address.";
  else if (address.length > 500) errors.address = "Address is too long.";

  return errors;
}

export function hasErrors(errors: PickupErrors): boolean {
  return Object.keys(errors).length > 0;
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

export function validateImageFile(file: File): FileValidationResult {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: "Unsupported file type. Please upload a JPG, PNG, or WEBP image.",
    };
  }
  if (file.size > MAX_FILE_SIZE) {
    return {
      valid: false,
      error: "Image is too large. Maximum size is 5 MB.",
    };
  }
  if (file.size === 0) {
    return { valid: false, error: "The selected file is empty." };
  }
  return { valid: true };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

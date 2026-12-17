import type { Category, Condition, Probabilities } from "./analysis";
import type { VerificationStatus } from "./profile";

export type ScanSessionStatus = "open" | "completed" | "cancelled";

export interface ScanSessionRecord {
  id: string;
  user_id: string;
  title: string | null;
  status: ScanSessionStatus;
  item_count: number;
  created_at: string;
  updated_at: string;
}

export interface ScannedClothingItem {
  id: string;
  user_id: string;
  scan_session_id: string;
  submission_id: string | null;
  image_path: string;
  image_url: string | null;
  /** Signed temporary URL resolved from private `clothing-images` bucket. */
  signed_url: string | null;
  /** Optional storage paths for close-up damage photos (holes, tears, stains). */
  damage_image_paths?: string[];
  /** Signed temporary URLs for optional close-up damage photos. */
  damage_signed_urls?: string[];
  predicted_condition: Condition | null;
  recommended_action: Category | null;
  confidence: number | null;
  probabilities: Probabilities | null;
  model_version: string | null;
  explanation: string | null;
  verification_status: VerificationStatus;
  created_at: string;
  updated_at: string;
}

export interface BatchGroupedItems {
  DONATE: ScannedClothingItem[];
  REPAIR: ScannedClothingItem[];
  RECYCLE: ScannedClothingItem[];
  NEEDS_MANUAL_REVIEW: ScannedClothingItem[];
}

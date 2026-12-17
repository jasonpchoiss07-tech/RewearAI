import type { Category, Condition } from "./analysis";

export type ClothingLifecycleStatus =
  | "pending"
  | "scanned"
  | "submitted"
  | "verified"
  | "processed"
  | "rejected"
  | "needs_manual_review";

export interface VerificationAuditEntry {
  id: string;
  clothing_item_id: string;
  previous_status: string;
  new_status: string;
  verified_condition: Condition | null;
  verified_action: Category | null;
  notes: string | null;
  created_at: string;
}

export interface SubmissionClothingItem {
  id: string;
  user_id: string;
  scan_session_id: string | null;
  submission_id: string | null;
  image_path: string;
  signed_url: string | null;
  damage_image_paths?: string[];
  damage_signed_urls?: string[];
  predicted_condition: Condition | null;
  recommended_action: Category | null;
  confidence: number | null;
  explanation: string | null;
  verification_status: ClothingLifecycleStatus;
  submitted_at: string | null;
  verified_at: string | null;
  processed_at: string | null;
  processing_notes: string | null;
  created_at: string;
  audit_records: VerificationAuditEntry[];
}

export interface SubmissionRecord {
  id: string;
  user_id: string;
  scan_session_id: string | null;
  pickup_full_name: string;
  pickup_email: string;
  pickup_whatsapp: string;
  pickup_address: string;
  status: "submitted" | "in_review" | "verified" | "collected" | "cancelled";
  notes: string | null;
  created_at: string;
  updated_at: string;
  contributor_username: string | null;
  contributor_country: string | null;
  items: SubmissionClothingItem[];
}

export interface CreateSubmissionPayload {
  scan_session_id?: string | null;
  item_ids: string[];
  pickup_full_name: string;
  pickup_email: string;
  pickup_whatsapp: string;
  pickup_address: string;
  notes?: string;
}

export interface StaffStatus {
  is_staff: boolean;
  role: string;
}

export type StaffDecision = "verified" | "rejected" | "processed" | "reversed";

export interface StaffVerifyPayload {
  decision: StaffDecision;
  verified_condition?: Condition | null;
  verified_action?: Category | null;
  notes?: string;
}

export interface StaffVerifyResponse {
  item_id: string;
  previous_status: string;
  new_status: string;
  verified_at: string | null;
  processed_at: string | null;
  verification_record_id: string;
  points_delta: number;
  already_rewarded: boolean;
}

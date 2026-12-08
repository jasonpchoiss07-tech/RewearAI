import type { Category, Condition } from "./analysis";

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  avatar_url: string | null;
  country: string;
  total_points: number;
  created_at: string;
  updated_at: string;
}

export interface PointTransaction {
  id: string;
  user_id: string;
  clothing_item_id: string | null;
  submission_id: string | null;
  verification_record_id: string | null;
  points: number;
  reason: string;
  category: "DONATE" | "REPAIR" | "RECYCLE" | "BONUS" | "ADJUSTMENT" | null;
  created_at: string;
}

export type VerificationStatus =
  | "pending"
  | "scanned"
  | "submitted"
  | "verified"
  | "processed"
  | "rejected"
  | "needs_manual_review";

export interface ClothingContribution {
  id: string;
  user_id: string;
  image_path: string;
  image_url: string | null;
  predicted_condition: Condition | null;
  recommended_action: Category | null;
  confidence: number | null;
  verification_status: VerificationStatus;
  created_at: string;
}

export interface PersonalStats {
  totalPoints: number;
  totalContributions: number;
  verifiedItems: number;
  pendingItems: number;
  donateCount: number;
  repairCount: number;
  recycleCount: number;
}

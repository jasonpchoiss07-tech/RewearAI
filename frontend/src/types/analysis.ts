export type Condition = "GOOD" | "MINOR_DAMAGE" | "SEVERE_DAMAGE" | "UNCERTAIN";

export type Category =
  | "DONATE"
  | "REPAIR"
  | "RECYCLE"
  | "NEEDS_MANUAL_REVIEW";

export type ModelStatus = "available" | "unavailable";

export type ModelReadinessState =
  | "ready"
  | "dataset_not_ready"
  | "model_not_trained"
  | "model_file_missing"
  | "model_load_error";

export interface Probabilities {
  GOOD: number;
  MINOR_DAMAGE: number;
  SEVERE_DAMAGE: number;
}

export interface PhotoAssessment {
  role: "full" | "damage_detail";
  index: number;
  filename: string | null;
  condition: Condition;
  confidence: number;
  probabilities: Probabilities;
}

/** Structured response from POST /api/analyze — mirrors the backend schema. */
export interface AnalysisResult {
  condition: Condition;
  recommendation: Category;
  confidence: number | null;
  probabilities: Probabilities | null;
  model_status: ModelStatus;
  model_version: string | null;
  explanation: string;
  title: string;
  description: string;
  acceptance_message: string;
  is_uncertain: boolean;
  photos_analyzed?: number;
  damage_photos_count?: number;
  photo_assessments?: PhotoAssessment[];
}

export interface ModelInfo {
  model_status: ModelStatus;
  readiness_state?: ModelReadinessState;
  dataset_ready?: boolean;
  model_backbone: string;
  model_version: string | null;
  model_path: string;
  confidence_threshold: number;
  classes: string[];
  detail: string;
}

/** Normalized API error shape used across the app. */
export interface ApiError {
  code: string;
  message: string;
}

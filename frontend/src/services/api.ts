import type { AnalysisResult, ModelInfo } from "../types/analysis";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "")
  .trim()
  .replace(/\/$/, "");

/** Error thrown by API calls, carrying a safe, user-facing message. */
export class ApiRequestError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    code = "error",
    status = 0,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function parseError(res: Response): Promise<ApiRequestError> {
  let message = "Something went wrong. Please try again.";
  let code = "error";
  let details: Record<string, unknown> | undefined;
  try {
    const data = await res.json();
    if (data?.error?.message) {
      message = data.error.message;
      code = data.error.code ?? code;
      if (data.error.details && typeof data.error.details === "object") {
        details = data.error.details as Record<string, unknown>;
      }
    } else if (data?.detail) {
      message =
        typeof data.detail === "string"
          ? data.detail
          : "Request could not be processed.";
    }
  } catch {
    // keep default message
  }
  return new ApiRequestError(message, code, res.status, details);
}

/** Analyze a clothing item (1 required full-size photo + optional repeatable damage close-ups).
 * Never returns fabricated data — errors surface cleanly.
 */
export async function analyzeImage(
  file: File,
  damageFiles: File[] = [],
): Promise<AnalysisResult> {
  const form = new FormData();
  form.append("file", file);
  for (const detailFile of damageFiles) {
    form.append("damage_files", detailFile);
  }

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api/analyze`, {
      method: "POST",
      body: form,
    });
  } catch {
    throw new ApiRequestError(
      "Could not reach the analysis service. Make sure the backend is running.",
      "network_error",
    );
  }

  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AnalysisResult;
}

/** Query whether a real trained model is currently available. */
export async function getModelInfo(): Promise<ModelInfo> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api/model-info`);
  } catch {
    throw new ApiRequestError(
      "Could not reach the analysis service.",
      "network_error",
    );
  }
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as ModelInfo;
}

export { BASE_URL };

import { supabase } from "../lib/supabase";
import { ApiRequestError, BASE_URL } from "./api";
import type {
  CreateSubmissionPayload,
  StaffStatus,
  StaffVerifyPayload,
  StaffVerifyResponse,
  SubmissionRecord,
} from "../types/submission";

async function getAccessToken(): Promise<string> {
  if (!supabase) {
    throw new ApiRequestError("Supabase is not configured.", "not_configured", 503);
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ApiRequestError("Please log in to continue.", "unauthorized", 401);
  }
  return token;
}

async function apiJson<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const token = await getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiRequestError(
      "Could not reach the backend server. Make sure FastAPI is running.",
      "network_error",
    );
  }

  if (!res.ok) {
    let message = "Request could not be completed.";
    let code = "error";
    try {
      const payload = await res.json();
      if (payload?.error?.message) {
        message = payload.error.message;
        code = payload.error.code ?? code;
      } else if (typeof payload?.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload?.detail) && payload.detail[0]?.msg) {
        message = String(payload.detail[0].msg);
      }
    } catch {
      // keep default
    }
    throw new ApiRequestError(message, code, res.status);
  }

  return (await res.json()) as T;
}

export function createClothingSubmission(
  payload: CreateSubmissionPayload,
): Promise<SubmissionRecord> {
  return apiJson<SubmissionRecord>("/api/submissions", {
    method: "POST",
    body: payload,
  });
}

export function fetchMySubmissions(): Promise<SubmissionRecord[]> {
  return apiJson<SubmissionRecord[]>("/api/submissions/me");
}

export function fetchStaffStatus(): Promise<StaffStatus> {
  return apiJson<StaffStatus>("/api/staff/status");
}

export function fetchStaffSubmissions(
  status = "all",
): Promise<SubmissionRecord[]> {
  const query = encodeURIComponent(status);
  return apiJson<SubmissionRecord[]>(`/api/staff/submissions?status=${query}`);
}

export function submitStaffItemVerification(
  itemId: string,
  payload: StaffVerifyPayload,
): Promise<StaffVerifyResponse> {
  return apiJson<StaffVerifyResponse>(
    `/api/staff/items/${encodeURIComponent(itemId)}/verify`,
    {
      method: "POST",
      body: payload,
    },
  );
}

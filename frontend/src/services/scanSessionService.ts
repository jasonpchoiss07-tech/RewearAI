import { supabase } from "../lib/supabase";
import type { AnalysisResult, Category, Condition } from "../types/analysis";
import type {
  BatchGroupedItems,
  ScannedClothingItem,
  ScanSessionRecord,
  ScanSessionStatus,
} from "../types/scan";

export const CLOTHING_BUCKET = "clothing-images";

function requireClient() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
    );
  }
  return supabase;
}

function getFileExtension(file: File): string {
  const type = (file.type || "").toLowerCase();
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return "jpg";
}

/** Resolve short-lived signed URLs for private clothing-images storage paths. */
async function attachSignedUrls(
  items: Omit<ScannedClothingItem, "signed_url">[],
): Promise<ScannedClothingItem[]> {
  if (items.length === 0) return [];
  const client = requireClient();

  const paths = items.map((i) => i.image_path).filter(Boolean);
  const urlByPath = new Map<string, string>();

  if (paths.length > 0) {
    const { data } = await client.storage
      .from(CLOTHING_BUCKET)
      .createSignedUrls(paths, 60 * 60); // 1 hour

    if (data) {
      for (const entry of data) {
        if (entry.path && entry.signedUrl) {
          urlByPath.set(entry.path, entry.signedUrl);
        }
      }
    }
  }

  return items.map((item) => ({
    ...item,
    signed_url: urlByPath.get(item.image_path) ?? item.image_url ?? null,
  }));
}

async function syncSessionItemCount(
  userId: string,
  sessionId: string,
): Promise<number> {
  const client = requireClient();
  const { count } = await client
    .from("clothing_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("scan_session_id", sessionId);

  const nextCount = count ?? 0;
  await client
    .from("scan_sessions")
    .update({ item_count: nextCount })
    .eq("id", sessionId)
    .eq("user_id", userId);
  return nextCount;
}

export async function listUserScanSessions(
  userId: string,
): Promise<ScanSessionRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from("scan_sessions")
    .select("*")
    .eq("user_id", userId)
    .neq("status", "cancelled")
    .order("updated_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(error.message || "Could not load your scan sessions.");
  }
  return (data ?? []) as ScanSessionRecord[];
}

export async function createScanSession(
  userId: string,
  title?: string,
): Promise<ScanSessionRecord> {
  const client = requireClient();
  const defaultTitle =
    title?.trim() ||
    `Clothing Scan — ${new Date().toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })}`;

  const { data, error } = await client
    .from("scan_sessions")
    .insert({
      user_id: userId,
      title: defaultTitle,
      status: "open",
      item_count: 0,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not create a new scan session.");
  }
  return data as ScanSessionRecord;
}

export async function getOrCreateOpenScanSession(
  userId: string,
): Promise<ScanSessionRecord> {
  const client = requireClient();
  const { data, error } = await client
    .from("scan_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "open")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Could not look up active scan session.");
  }
  if (data) return data as ScanSessionRecord;
  return createScanSession(userId);
}

export async function loadScanSessionWithItems(
  userId: string,
  sessionId: string,
): Promise<{
  session: ScanSessionRecord;
  items: ScannedClothingItem[];
}> {
  const client = requireClient();

  const [sessionRes, itemsRes] = await Promise.all([
    client
      .from("scan_sessions")
      .select("*")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .single(),
    client
      .from("clothing_items")
      .select("*")
      .eq("scan_session_id", sessionId)
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  if (sessionRes.error || !sessionRes.data) {
    throw new Error(
      sessionRes.error?.message || "Scan session was not found.",
    );
  }
  if (itemsRes.error) {
    throw new Error(
      itemsRes.error.message || "Could not load items in this scan session.",
    );
  }

  const items = await attachSignedUrls(
    (itemsRes.data ?? []) as Omit<ScannedClothingItem, "signed_url">[],
  );

  return {
    session: sessionRes.data as ScanSessionRecord,
    items,
  };
}

/**
 * Upload a clothing image to private Supabase Storage using a content-hash path
 * (`{userId}/{sessionId}/{sha256_16}.{ext}`) so identical images are never duplicated.
 */
export async function uploadClothingImage(
  userId: string,
  sessionId: string,
  file: File,
  sha256: string,
): Promise<string> {
  const client = requireClient();
  const ext = getFileExtension(file);
  const hashKey = sha256.slice(0, 16);
  const objectPath = `${userId}/${sessionId}/${hashKey}.${ext}`;

  const { error } = await client.storage
    .from(CLOTHING_BUCKET)
    .upload(objectPath, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type || "image/jpeg",
    });

  if (error) {
    throw new Error(
      error.message || "Failed to upload clothing photo to Supabase Storage.",
    );
  }
  return objectPath;
}

export interface SaveScannedItemParams {
  userId: string;
  sessionId: string;
  file: File;
  sha256: string;
  analysisResult: AnalysisResult | null;
  modelUnavailableReason?: string | null;
}

/**
 * Persist a scanned clothing item into `public.clothing_items` with status='pending'.
 * Never awards points and never marks the item verified.
 */
export async function addScannedItemToSession(
  params: SaveScannedItemParams,
): Promise<ScannedClothingItem> {
  const { userId, sessionId, file, sha256, analysisResult, modelUnavailableReason } =
    params;
  const client = requireClient();

  const imagePath = await uploadClothingImage(userId, sessionId, file, sha256);

  // Prevent storing duplicate entries for the exact same image inside the same session
  const { data: existing } = await client
    .from("clothing_items")
    .select("id")
    .eq("user_id", userId)
    .eq("scan_session_id", sessionId)
    .eq("image_path", imagePath)
    .maybeSingle();

  if (existing) {
    throw new Error(
      "This exact photo is already in the current scan session. Please scan a different clothing item.",
    );
  }

  const predictedCondition: Condition | null = analysisResult
    ? analysisResult.condition
    : null;
  const recommendedAction: Category = analysisResult
    ? analysisResult.recommendation
    : "NEEDS_MANUAL_REVIEW";
  const confidence = analysisResult ? analysisResult.confidence : null;
  const probabilities = analysisResult ? analysisResult.probabilities : null;
  const modelVersion = analysisResult ? analysisResult.model_version : null;
  const explanation = analysisResult
    ? analysisResult.explanation
    : modelUnavailableReason ||
      "The trained AI classification model is not available yet. Item saved honestly for manual review with no fabricated prediction.";

  const { data, error } = await client
    .from("clothing_items")
    .insert({
      user_id: userId,
      scan_session_id: sessionId,
      image_path: imagePath,
      image_url: null,
      predicted_condition: predictedCondition,
      recommended_action: recommendedAction,
      confidence,
      probabilities,
      model_version: modelVersion,
      explanation,
      verification_status: "pending",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      error?.message || "Could not save scanned clothing item to database.",
    );
  }

  await syncSessionItemCount(userId, sessionId);
  const [enriched] = await attachSignedUrls([
    data as Omit<ScannedClothingItem, "signed_url">,
  ]);
  return enriched;
}

/**
 * Rescan / replace an existing pending clothing item inside a scan session.
 * Cleans up the previous storage object if it changed and is no longer referenced.
 */
export async function replaceScannedItem(params: {
  userId: string;
  sessionId: string;
  itemId: string;
  previousImagePath: string;
  file: File;
  sha256: string;
  analysisResult: AnalysisResult | null;
  modelUnavailableReason?: string | null;
}): Promise<ScannedClothingItem> {
  const {
    userId,
    sessionId,
    itemId,
    previousImagePath,
    file,
    sha256,
    analysisResult,
    modelUnavailableReason,
  } = params;
  const client = requireClient();

  const newImagePath = await uploadClothingImage(userId, sessionId, file, sha256);

  const predictedCondition: Condition | null = analysisResult
    ? analysisResult.condition
    : null;
  const recommendedAction: Category = analysisResult
    ? analysisResult.recommendation
    : "NEEDS_MANUAL_REVIEW";
  const confidence = analysisResult ? analysisResult.confidence : null;
  const probabilities = analysisResult ? analysisResult.probabilities : null;
  const modelVersion = analysisResult ? analysisResult.model_version : null;
  const explanation = analysisResult
    ? analysisResult.explanation
    : modelUnavailableReason ||
      "The trained AI classification model is not available yet. Item saved honestly for manual review with no fabricated prediction.";

  const { data, error } = await client
    .from("clothing_items")
    .update({
      image_path: newImagePath,
      predicted_condition: predictedCondition,
      recommended_action: recommendedAction,
      confidence,
      probabilities,
      model_version: modelVersion,
      explanation,
    })
    .eq("id", itemId)
    .eq("user_id", userId)
    .eq("scan_session_id", sessionId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      error?.message || "Could not update the rescanned clothing item.",
    );
  }

  if (previousImagePath && previousImagePath !== newImagePath) {
    await removeUnusedStorageFile(userId, previousImagePath);
  }

  const [enriched] = await attachSignedUrls([
    data as Omit<ScannedClothingItem, "signed_url">,
  ]);
  return enriched;
}

async function removeUnusedStorageFile(
  userId: string,
  imagePath: string,
): Promise<void> {
  const client = requireClient();
  const { count } = await client
    .from("clothing_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("image_path", imagePath);

  if ((count ?? 0) === 0) {
    await client.storage.from(CLOTHING_BUCKET).remove([imagePath]);
  }
}

export async function removeScannedItem(
  userId: string,
  sessionId: string,
  itemId: string,
  imagePath: string,
): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from("clothing_items")
    .delete()
    .eq("id", itemId)
    .eq("user_id", userId)
    .eq("scan_session_id", sessionId);

  if (error) {
    throw new Error(error.message || "Could not remove clothing item.");
  }

  if (imagePath) {
    await removeUnusedStorageFile(userId, imagePath);
  }
  await syncSessionItemCount(userId, sessionId);
}

export async function updateScanSessionStatus(
  userId: string,
  sessionId: string,
  status: ScanSessionStatus,
): Promise<ScanSessionRecord> {
  const client = requireClient();
  const { data, error } = await client
    .from("scan_sessions")
    .update({ status })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update scan session status.");
  }
  return data as ScanSessionRecord;
}

export function groupScannedItemsByCategory(
  items: ScannedClothingItem[],
): BatchGroupedItems {
  const groups: BatchGroupedItems = {
    DONATE: [],
    REPAIR: [],
    RECYCLE: [],
    NEEDS_MANUAL_REVIEW: [],
  };

  for (const item of items) {
    const action = item.recommended_action ?? "NEEDS_MANUAL_REVIEW";
    if (action === "DONATE") groups.DONATE.push(item);
    else if (action === "REPAIR") groups.REPAIR.push(item);
    else if (action === "RECYCLE") groups.RECYCLE.push(item);
    else groups.NEEDS_MANUAL_REVIEW.push(item);
  }

  return groups;
}

import { supabase } from "../lib/supabase";
import type {
  ClothingContribution,
  PersonalStats,
  PointTransaction,
  UserProfile,
} from "../types/profile";

export const AVATAR_BUCKET = "avatars";
export const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2 MB
export const ACCEPTED_AVATAR_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,30}$/;

export function validateUsername(username: string): string | null {
  const trimmed = username.trim();
  if (!trimmed) return "Username is required.";
  if (trimmed.length < 3 || trimmed.length > 30) {
    return "Username must be between 3 and 30 characters.";
  }
  if (!USERNAME_RE.test(trimmed)) {
    return "Use only letters, numbers, underscores, dots, or hyphens.";
  }
  return null;
}

export function validateAvatarFile(file: File): string | null {
  if (!ACCEPTED_AVATAR_TYPES.includes(file.type)) {
    return "Profile picture must be a JPG, PNG, or WEBP image.";
  }
  if (file.size === 0) {
    return "Selected image file is empty.";
  }
  if (file.size > MAX_AVATAR_SIZE) {
    return "Profile picture must be 2 MB or smaller.";
  }
  return null;
}

function requireClient() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
    );
  }
  return supabase;
}

export async function getMyProfile(userId: string): Promise<UserProfile | null> {
  const client = requireClient();
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Could not load your profile.");
  }
  return data as UserProfile | null;
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const client = requireClient();
  const { data, error } = await client.rpc("is_username_available", {
    candidate: username.trim(),
  });
  if (error) {
    // Fallback gracefully; the unique index still enforces uniqueness on save.
    return true;
  }
  return Boolean(data);
}

export async function updateMyProfile(
  userId: string,
  updates: {
    username?: string;
    country?: string;
    avatar_url?: string | null;
  },
): Promise<UserProfile> {
  const client = requireClient();
  const payload: Record<string, string | null> = {};
  if (updates.username !== undefined) {
    const err = validateUsername(updates.username);
    if (err) throw new Error(err);
    payload.username = updates.username.trim();
  }
  if (updates.country !== undefined) {
    payload.country = updates.country.trim();
  }
  if (updates.avatar_url !== undefined) {
    payload.avatar_url = updates.avatar_url;
  }

  const { data, error } = await client
    .from("profiles")
    .update(payload)
    .eq("id", userId)
    .select("*")
    .single();

  if (error) {
    const msg = (error.message || "").toLowerCase();
    if (error.code === "23505" || msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("That username is already taken. Please choose another.");
    }
    throw new Error(error.message || "Could not update profile.");
  }
  return data as UserProfile;
}

export async function uploadProfileAvatar(
  userId: string,
  file: File,
): Promise<UserProfile> {
  const validationError = validateAvatarFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const client = requireClient();
  const ext =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : "jpg";
  const objectPath = `${userId}/avatar.${ext}`;

  const { error: uploadError } = await client.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type,
    });

  if (uploadError) {
    throw new Error(
      uploadError.message || "Failed to upload profile picture to storage.",
    );
  }

  const { data: urlData } = client.storage
    .from(AVATAR_BUCKET)
    .getPublicUrl(objectPath);

  // Append cache-busting timestamp so updated avatars render immediately.
  const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;
  return updateMyProfile(userId, { avatar_url: publicUrl });
}

export async function getPersonalDashboardData(
  userId: string,
  totalPoints: number,
): Promise<{
  stats: PersonalStats;
  pointHistory: PointTransaction[];
  clothingHistory: ClothingContribution[];
}> {
  const client = requireClient();

  const [itemsRes, pointsRes] = await Promise.all([
    client
      .from("clothing_items")
      .select(
        "id,user_id,image_path,image_url,predicted_condition,recommended_action,confidence,verification_status,created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    client
      .from("point_transactions")
      .select(
        "id,user_id,clothing_item_id,submission_id,verification_record_id,points,reason,category,created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (itemsRes.error) {
    throw new Error(itemsRes.error.message || "Could not load contribution history.");
  }
  if (pointsRes.error) {
    throw new Error(pointsRes.error.message || "Could not load point history.");
  }

  const clothingHistory = (itemsRes.data ?? []) as ClothingContribution[];
  const pointHistory = (pointsRes.data ?? []) as PointTransaction[];

  const stats: PersonalStats = {
    totalPoints,
    totalContributions: clothingHistory.length,
    verifiedItems: clothingHistory.filter(
      (i) => i.verification_status === "verified",
    ).length,
    pendingItems: clothingHistory.filter(
      (i) => i.verification_status === "pending",
    ).length,
    donateCount: clothingHistory.filter((i) => i.recommended_action === "DONATE")
      .length,
    repairCount: clothingHistory.filter((i) => i.recommended_action === "REPAIR")
      .length,
    recycleCount: clothingHistory.filter((i) => i.recommended_action === "RECYCLE")
      .length,
  };

  return { stats, pointHistory, clothingHistory };
}

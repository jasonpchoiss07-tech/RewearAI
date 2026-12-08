import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Globe,
  HeartHandshake,
  Loader2,
  LogOut,
  Mail,
  Recycle,
  Save,
  ShieldCheck,
  Shirt,
  User,
  Wrench,
} from "lucide-react";
import CategoryBadge from "../components/CategoryBadge";
import ItemStatusBadge from "../components/ItemStatusBadge";
import { useAuth } from "../context/AuthContext";
import { COUNTRIES } from "../data/countries";
import {
  getPersonalDashboardData,
  updateMyProfile,
  uploadProfileAvatar,
  validateUsername,
} from "../services/profileService";
import { fetchStaffStatus } from "../services/submissionService";
import type {
  ClothingContribution,
  PersonalStats,
  PointTransaction,
} from "../types/profile";

const emptyStats: PersonalStats = {
  totalPoints: 0,
  totalContributions: 0,
  verifiedItems: 0,
  pendingItems: 0,
  donateCount: 0,
  repairCount: 0,
  recycleCount: 0,
};

function formatDate(iso: string | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { user, profile, setProfile, refreshProfile, signOut } = useAuth();

  const [username, setUsername] = useState(profile?.username ?? "");
  const [country, setCountry] = useState(profile?.country ?? "Indonesia");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [stats, setStats] = useState<PersonalStats>(emptyStats);
  const [pointHistory, setPointHistory] = useState<PointTransaction[]>([]);
  const [clothingHistory, setClothingHistory] = useState<ClothingContribution[]>([]);
  const [isStaff, setIsStaff] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchStaffStatus()
      .then((res) => {
        if (active) setIsStaff(res.is_staff);
      })
      .catch(() => {
        if (active) setIsStaff(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setCountry(profile.country || "Indonesia");
    }
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingHistory(true);
    setHistoryError(null);

    getPersonalDashboardData(user.id, profile?.total_points ?? 0)
      .then((data) => {
        if (!active) return;
        setStats(data.stats);
        setPointHistory(data.pointHistory);
        setClothingHistory(data.clothingHistory);
      })
      .catch((err) => {
        if (!active) return;
        setHistoryError(
          err instanceof Error ? err.message : "Could not load account activity.",
        );
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [user, profile?.total_points]);

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    setSaveError(null);
    setSaveMessage(null);

    const err = validateUsername(username);
    if (err) {
      setSaveError(err);
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateMyProfile(user.id, { username, country });
      setProfile(updated);
      setSaveMessage("Profile updated successfully.");
    } catch (updateErr) {
      setSaveError(
        updateErr instanceof Error ? updateErr.message : "Could not update profile.",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;

    setSaveError(null);
    setSaveMessage(null);
    setUploadingAvatar(true);

    try {
      const updated = await uploadProfileAvatar(user.id, file);
      setProfile(updated);
      setSaveMessage("Profile picture updated.");
    } catch (uploadErr) {
      setSaveError(
        uploadErr instanceof Error
          ? uploadErr.message
          : "Could not upload profile picture.",
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/", { replace: true });
  };

  const displayName = profile?.username || user?.email?.split("@")[0] || "Member";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <section className="section py-6 sm:py-10 lg:py-14">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        {/* Profile Header Card */}
        <div className="card border border-charcoal/10 p-4 sm:p-6 lg:p-8">
          <div className="flex flex-col gap-5 sm:gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5 sm:items-center sm:gap-4">
              {/* Avatar with upload button */}
              <div className="relative shrink-0">
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={`${displayName} profile avatar`}
                    className="h-16 w-16 rounded-2xl border border-charcoal/10 object-cover sm:h-20 sm:w-20"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-forest font-heading text-xl font-bold text-offwhite sm:h-20 sm:w-20 sm:text-2xl">
                    {initial}
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={handleAvatarChange}
                  className="sr-only"
                  aria-label="Upload profile picture"
                  disabled={uploadingAvatar}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  title="Change profile picture"
                  className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-offwhite bg-forest text-offwhite shadow-soft transition hover:bg-forest-dark disabled:opacity-50 sm:-bottom-2 sm:-right-2"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="min-w-0 flex-1">
                <p className="font-heading text-[11px] font-semibold uppercase tracking-wider text-forest sm:text-xs">
                  ReWear AI Member
                </p>
                <h1 className="mt-0.5 truncate text-xl font-bold text-charcoal sm:text-3xl">
                  @{displayName}
                </h1>
                <div className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted sm:mt-2 sm:gap-x-4">
                  <span className="inline-flex min-w-0 items-center gap-1 break-all">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-forest" aria-hidden="true" />
                    {profile?.email || user?.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-forest" aria-hidden="true" />
                    {profile?.country || "Indonesia"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-forest" aria-hidden="true" />
                    Joined {formatDate(profile?.created_at || user?.created_at)}
                  </span>
                </div>
                <p className="mt-1.5 break-all font-mono text-[10px] text-muted sm:text-[11px]">
                  User ID: {user?.id}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-2.5">
              <Link to="/scan" className="btn-primary col-span-2 px-4 py-2.5 text-xs sm:col-span-1 sm:px-5">
                Scan Clothes
              </Link>
              <Link to="/submissions" className="btn-secondary px-3.5 py-2.5 text-xs sm:px-4">
                Submissions
              </Link>
              <Link to="/statistics" className="btn-secondary px-3.5 py-2.5 text-xs sm:px-4">
                Stats &amp; Points
              </Link>
              {isStaff && (
                <Link
                  to="/staff/verify"
                  className="btn-secondary border-forest bg-forest/10 px-3.5 py-2.5 text-xs font-bold text-forest sm:px-4"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Staff Verify
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="btn-secondary px-3.5 py-2.5 text-xs sm:px-4"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Log Out
              </button>
            </div>
          </div>

          {!profile && (
            <div
              role="status"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-beige bg-beige/20 p-4 text-xs text-charcoal"
            >
              <span>
                Your profile row was not found yet. Make sure the Supabase SQL
                migrations in <code>supabase/migrations/</code> have been applied.
              </span>
              <button
                type="button"
                onClick={() => void refreshProfile()}
                className="font-semibold text-forest hover:underline"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Personal Statistics */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center gap-2 text-forest">
              <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider sm:text-xs">
                Points
              </span>
            </div>
            <p className="mt-2 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {stats.totalPoints}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Verified total</p>
          </div>

          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center gap-2 text-forest">
              <Shirt className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider sm:text-xs">
                Items
              </span>
            </div>
            <p className="mt-2 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {stats.totalContributions}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {stats.verifiedItems} verified
            </p>
          </div>

          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center gap-2 text-donate">
              <HeartHandshake className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider sm:text-xs">
                Donate
              </span>
            </div>
            <p className="mt-2 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {stats.donateCount}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Good condition</p>
          </div>

          <div className="card border border-charcoal/10 p-3.5 sm:p-5">
            <div className="flex items-center gap-2 text-repair">
              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider sm:text-xs">
                Repair
              </span>
            </div>
            <p className="mt-2 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {stats.repairCount}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Minor damage</p>
          </div>

          <div className="card col-span-2 border border-charcoal/10 p-3.5 sm:p-5 lg:col-span-1">
            <div className="flex items-center gap-2 text-recycle">
              <Recycle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider sm:text-xs">
                Recycle
              </span>
            </div>
            <p className="mt-2 font-heading text-xl font-extrabold text-charcoal sm:text-2xl">
              {stats.recycleCount}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Severe damage</p>
          </div>
        </div>

        {/* Main 2-column content: Edit Profile + Activity */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Edit Profile Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleSaveProfile}
              className="card border border-charcoal/10 p-4 sm:p-6"
            >
              <h2 className="font-heading text-lg font-bold text-charcoal">
                Edit Profile
              </h2>
              <p className="mt-1 text-xs text-muted">
                Update your unique username, country, or profile photo (JPG, PNG,
                WEBP up to 2 MB).
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="profile-username"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
                  >
                    <User className="h-4 w-4 text-forest" aria-hidden="true" />
                    Username
                  </label>
                  <input
                    id="profile-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={savingProfile || !profile}
                    className="input-field"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-country"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
                  >
                    <Globe className="h-4 w-4 text-forest" aria-hidden="true" />
                    Country
                  </label>
                  <select
                    id="profile-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    disabled={savingProfile || !profile}
                    className="input-field"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal">
                    <Mail className="h-4 w-4 text-forest" aria-hidden="true" />
                    Email
                  </label>
                  <input
                    type="email"
                    value={profile?.email || user?.email || ""}
                    disabled
                    className="input-field cursor-not-allowed bg-offwhite/70 text-muted"
                  />
                </div>
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-recycle/30 bg-recycle/10 p-3 text-xs text-charcoal"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-recycle"
                    aria-hidden="true"
                  />
                  <span>{saveError}</span>
                </div>
              )}

              {saveMessage && (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-donate/25 bg-donate/10 p-3 text-xs text-donate"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{saveMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={savingProfile || !profile}
                className="btn-primary mt-5 w-full text-sm"
              >
                {savingProfile ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save Changes
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Points & Contribution History */}
          <div className="space-y-6 lg:col-span-7">
            {historyError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-recycle/30 bg-recycle/10 p-4 text-xs text-charcoal"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-recycle"
                  aria-hidden="true"
                />
                <span>{historyError}</span>
              </div>
            )}

            {/* Point History */}
            <div className="card border border-charcoal/10 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-base font-bold text-charcoal sm:text-lg">
                  Point History
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-forest/10 px-3 py-1 text-xs font-semibold text-forest">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Server-Verified
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Points are granted securely on the server after clothing
                verification and cannot be self-assigned.
              </p>

              {loadingHistory ? (
                <div className="mt-6 flex items-center gap-2 text-xs text-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-forest" aria-hidden="true" />
                  Loading point history...
                </div>
              ) : pointHistory.length === 0 ? (
                <div className="mt-5 rounded-xl bg-offwhite/70 p-5 text-center text-sm text-muted">
                  No point transactions yet. Points will appear here once your
                  clothing contributions are verified.
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-charcoal/10">
                  {pointHistory.map((tx) => (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-4 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-charcoal">
                          {tx.reason}
                        </p>
                        <p className="text-xs text-muted">
                          {formatDate(tx.created_at)}
                          {tx.category ? ` · ${tx.category}` : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-heading font-bold ${
                          tx.points >= 0 ? "text-donate" : "text-recycle"
                        }`}
                      >
                        {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Clothing Contribution History */}
            <div className="card border border-charcoal/10 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-base font-bold text-charcoal sm:text-lg">
                  Clothing Contribution History
                </h2>
                <Link
                  to="/analyze"
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  + New Assessment
                </Link>
              </div>

              {loadingHistory ? (
                <div className="mt-6 flex items-center gap-2 text-xs text-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-forest" aria-hidden="true" />
                  Loading contribution history...
                </div>
              ) : clothingHistory.length === 0 ? (
                <div className="mt-5 rounded-xl bg-offwhite/70 p-5 text-center text-sm text-muted">
                  No saved clothing contributions yet. Your submitted items will
                  be tracked here as you contribute.
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {clothingHistory.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-charcoal/10 bg-offwhite/40 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.recommended_action && (
                            <CategoryBadge category={item.recommended_action} />
                          )}
                          <ItemStatusBadge status={item.verification_status} />
                        </div>
                        <p className="mt-1.5 text-xs text-muted">
                          Submitted {formatDate(item.created_at)}
                          {item.confidence !== null
                            ? ` · Confidence ${(item.confidence * 100).toFixed(0)}%`
                            : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

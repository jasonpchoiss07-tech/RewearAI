import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { BASE_URL } from "../services/api";
import {
  checkUsernameAvailable,
  getMyProfile,
  validateUsername,
} from "../services/profileService";
import type { UserProfile } from "../types/profile";

export interface SignUpInput {
  email: string;
  password: string;
  username: string;
  country: string;
}

export interface SignUpResult {
  needsEmailConfirmation: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isConfigured: boolean;
  signUp: (input: SignUpInput) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Invalid email or password. Please check your credentials and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please confirm your email address via the verification link we sent before logging in.";
  }
  if (lower.includes("user already registered")) {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (lower.includes("password should be at least")) {
    return "Password must be at least 6 characters long.";
  }
  return message;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const loadProfileForUser = useCallback(async (u: User | null) => {
    if (!u || !supabase) {
      setProfile(null);
      return;
    }
    try {
      const row = await getMyProfile(u.id);
      setProfile(row);
    } catch {
      // Keep session active even if profile fetch temporarily fails (e.g. migration not run yet)
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        setSession(data.session ?? null);
        await loadProfileForUser(data.session?.user ?? null);
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      void loadProfileForUser(nextSession?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadProfileForUser]);

  const signUp = useCallback(
    async ({ email, password, username, country }: SignUpInput): Promise<SignUpResult> => {
      if (!supabase) {
        throw new Error(
          "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
        );
      }

      const usernameErr = validateUsername(username);
      if (usernameErr) throw new Error(usernameErr);

      const available = await checkUsernameAvailable(username);
      if (!available) {
        throw new Error("That username is already taken. Please choose another.");
      }

      // Use backend instant registration (email pre-confirmed) so users can sign in
      // with email + password immediately without an email verification step.
      let registeredViaBackend = false;
      try {
        const res = await fetch(`${BASE_URL}/api/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            password,
            username: username.trim(),
            country: country.trim() || "Indonesia",
          }),
        });
        if (res.ok) {
          registeredViaBackend = true;
        } else if (res.status !== 503 && res.status !== 404) {
          let errMsg = "Could not create account.";
          try {
            const payload = await res.json();
            if (payload?.error?.message) errMsg = payload.error.message;
          } catch {
            // keep default
          }
          throw new Error(mapAuthError(errMsg));
        }
      } catch (err) {
        if (err instanceof Error && !(err instanceof TypeError)) {
          throw err;
        }
        // Network error / backend offline -> fall back to direct Supabase signUp
      }

      if (registeredViaBackend) {
        const { data: loginData, error: loginError } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
        if (loginError) {
          throw new Error(mapAuthError(loginError.message));
        }
        if (loginData.user) {
          await loadProfileForUser(loginData.user);
        }
        return { needsEmailConfirmation: false };
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/profile`,
          data: {
            username: username.trim(),
            country: country.trim() || "Indonesia",
          },
        },
      });

      if (error) {
        throw new Error(mapAuthError(error.message));
      }

      const needsEmailConfirmation = Boolean(data.user && !data.session);
      if (data.session?.user) {
        await loadProfileForUser(data.session.user);
      }
      return { needsEmailConfirmation };
    },
    [loadProfileForUser],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<void> => {
      if (!supabase) {
        throw new Error(
          "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
        );
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        throw new Error(mapAuthError(error.message));
      }
      if (data.user) {
        await loadProfileForUser(data.user);
      }
    },
    [loadProfileForUser],
  );

  const signOut = useCallback(async (): Promise<void> => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(mapAuthError(error.message));
    }
    setSession(null);
    setProfile(null);
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<void> => {
    if (!supabase) {
      throw new Error(
        "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
      );
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      throw new Error(mapAuthError(error.message));
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<void> => {
    if (!supabase) {
      throw new Error(
        "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.",
      );
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(mapAuthError(error.message));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfileForUser(session?.user ?? null);
  }, [loadProfileForUser, session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      isConfigured: isSupabaseConfigured,
      signUp,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
      setProfile,
    }),
    [
      session,
      profile,
      loading,
      signUp,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}

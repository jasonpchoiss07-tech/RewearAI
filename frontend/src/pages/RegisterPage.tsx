import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Lock,
  Mail,
  User,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { COUNTRIES } from "../data/countries";
import { validateUsername } from "../services/profileService";

export default function RegisterPage() {
  const navigate = useNavigate();
  const { signUp, isConfigured } = useAuth();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("Indonesia");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const usernameError = validateUsername(username);
    if (usernameError) {
      setError(usernameError);
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp({
        email,
        password,
        username,
        country,
      });
      if (result.needsEmailConfirmation) {
        setConfirmationEmail(email.trim());
      } else {
        navigate("/profile", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmationEmail) {
    return (
      <section className="section py-16">
        <div className="card mx-auto max-w-md border border-charcoal/10 p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-donate/10 text-donate">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-bold text-charcoal">
            Check Your Email
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            We sent a confirmation link to{" "}
            <strong className="text-charcoal">{confirmationEmail}</strong>. Open
            the link to activate your ReWear AI account, then sign in.
          </p>
          <div className="mt-6 flex justify-center">
            <Link to="/login" className="btn-primary text-sm">
              Go to Login
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section py-8 sm:py-16">
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
            Join ReWear AI
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-charcoal sm:mt-2 sm:text-3xl">
            Create Your Account
          </h1>
          <p className="mt-2 text-sm text-muted">
            Save your profile, track clothing contributions, and view earned points.
          </p>
        </div>

        {!isConfigured && (
          <div
            role="status"
            className="mt-6 flex gap-3 rounded-2xl border border-beige bg-beige/20 p-4 text-xs leading-relaxed text-charcoal"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
            <p>
              <strong>Supabase not configured yet:</strong> Add{" "}
              <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{" "}
              <code>frontend/.env</code> to enable account registration.
            </p>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          noValidate
          className="card mt-5 border border-charcoal/10 p-5 sm:mt-6 sm:p-8"
        >
          <div className="space-y-4">
            <div>
              <label
                htmlFor="reg-username"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <User className="h-4 w-4 text-forest" aria-hidden="true" />
                Username
              </label>
              <input
                id="reg-username"
                type="text"
                autoComplete="username"
                placeholder="e.g., nadia_rewear"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={submitting}
                className="input-field"
              />
              <p className="mt-1 text-xs text-muted">
                3–30 characters (letters, numbers, _, ., -). Must be unique.
              </p>
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Mail className="h-4 w-4 text-forest" aria-hidden="true" />
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="reg-country"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Globe className="h-4 w-4 text-forest" aria-hidden="true" />
                Country
              </label>
              <select
                id="reg-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                disabled={submitting}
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
              <label
                htmlFor="reg-password"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Lock className="h-4 w-4 text-forest" aria-hidden="true" />
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="reg-confirm"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Lock className="h-4 w-4 text-forest" aria-hidden="true" />
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={submitting}
                className="input-field"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-recycle/30 bg-recycle/10 p-3.5 text-xs text-charcoal"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-recycle"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isConfigured}
            className="btn-primary mt-6 w-full"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Creating Account...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Create Account
              </>
            )}
          </button>

          <p className="mt-5 text-center text-sm text-muted">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-forest hover:underline">
              Log in
            </Link>
          </p>
        </form>
      </div>
    </section>
  );
}

import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, Loader2, Lock, LogIn, Mail } from "lucide-react";
import { useAuth } from "../context/AuthContext";

interface LocationState {
  from?: string;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, user, isConfigured } = useAuth();

  const from = (location.state as LocationState | null)?.from || "/profile";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) {
    return (
      <section className="section py-10 sm:py-16">
        <div className="card mx-auto max-w-md border border-charcoal/10 p-6 text-center sm:p-8">
          <h1 className="text-xl font-bold text-charcoal sm:text-2xl">Already Signed In</h1>
          <p className="mt-2 break-all text-sm text-muted">
            You are signed in as <strong className="text-charcoal">{user.email}</strong>.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/profile" className="btn-primary w-full text-sm sm:w-auto">
              Go to Profile
            </Link>
            <Link to="/analyze" className="btn-secondary w-full text-sm sm:w-auto">
              Analyze Clothing
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="section py-8 sm:py-16">
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
            ReWear AI Account
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-charcoal sm:mt-2 sm:text-3xl">Welcome Back</h1>
          <p className="mt-2 text-sm text-muted">
            Sign in to view your profile, points, and clothing contribution history.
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
              <code>frontend/.env</code> to enable login.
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
                htmlFor="login-email"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
              >
                <Mail className="h-4 w-4 text-forest" aria-hidden="true" />
                Email Address
              </label>
              <input
                id="login-email"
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
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="flex items-center gap-1.5 text-sm font-semibold text-charcoal"
                >
                  <Lock className="h-4 w-4 text-forest" aria-hidden="true" />
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
                Signing In...
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Log In
              </>
            )}
          </button>

          <p className="mt-5 text-center text-sm text-muted">
            Don&apos;t have an account?{" "}
            <Link to="/register" className="font-semibold text-forest hover:underline">
              Create one
            </Link>
          </p>
        </form>
      </div>
    </section>
  );
}

import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Loader2, Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const { updatePassword, session, isConfigured } = useAuth();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("New password must be at least 6 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      setDone(true);
      setTimeout(() => navigate("/profile", { replace: true }), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="section py-8 sm:py-16">
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
            Account Security
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-charcoal sm:mt-2 sm:text-3xl">
            Choose a New Password
          </h1>
        </div>

        <div className="card mt-5 border border-charcoal/10 p-5 sm:mt-6 sm:p-8">
          {done ? (
            <div className="text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-donate/10 text-donate">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-lg font-bold text-charcoal">
                Password Updated
              </h2>
              <p className="mt-2 text-sm text-muted">
                Redirecting you to your profile...
              </p>
            </div>
          ) : !session ? (
            <div className="text-center">
              <p className="text-sm text-muted">
                Open this page using the password recovery link from your email to
                set a new password.
              </p>
              <Link to="/forgot-password" className="btn-primary mt-5 inline-flex text-sm">
                Request Reset Link
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
                >
                  <Lock className="h-4 w-4 text-forest" aria-hidden="true" />
                  New Password
                </label>
                <input
                  id="new-password"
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
                  htmlFor="confirm-new-password"
                  className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
                >
                  <Lock className="h-4 w-4 text-forest" aria-hidden="true" />
                  Confirm New Password
                </label>
                <input
                  id="confirm-new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  disabled={submitting}
                  className="input-field"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-recycle/30 bg-recycle/10 p-3.5 text-xs text-charcoal"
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
                className="btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Updating...
                  </>
                ) : (
                  "Update Password"
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

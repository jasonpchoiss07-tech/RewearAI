import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function ForgotPasswordPage() {
  const { requestPasswordReset, isConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset email.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="section py-8 sm:py-16">
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <p className="font-heading text-xs font-semibold uppercase tracking-wider text-forest">
            Password Recovery
          </p>
          <h1 className="mt-1.5 text-2xl font-bold text-charcoal sm:mt-2 sm:text-3xl">
            Reset Your Password
          </h1>
          <p className="mt-2 text-sm text-muted">
            Enter the email address linked to your account and we&apos;ll send a
            password reset link.
          </p>
        </div>

        <div className="card mt-5 border border-charcoal/10 p-5 sm:mt-6 sm:p-8">
          {sent ? (
            <div className="text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-donate/10 text-donate">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-lg font-bold text-charcoal">
                Reset Link Sent
              </h2>
              <p className="mt-2 text-sm text-muted">
                If an account exists for{" "}
                <strong className="text-charcoal">{email.trim()}</strong>, you
                will receive a reset link shortly.
              </p>
              <Link to="/login" className="btn-primary mt-6 inline-flex text-sm">
                Return to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <div>
                <label
                  htmlFor="forgot-email"
                  className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-charcoal"
                >
                  <Mail className="h-4 w-4 text-forest" aria-hidden="true" />
                  Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  className="input-field"
                />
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
                    Sending...
                  </>
                ) : (
                  "Send Reset Link"
                )}
              </button>

              <div className="mt-5 text-center">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back to Login
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

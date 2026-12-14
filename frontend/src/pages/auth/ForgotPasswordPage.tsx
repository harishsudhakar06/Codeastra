import React, { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { PublicNavbar } from "../../components/PublicNavbar";
import type { ForgotPasswordResponse } from "../../types";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ForgotPasswordResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);
    setSubmitting(true);
    try {
      const res = await api.forgotPassword(email);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate reset token.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <PublicNavbar />
      <div className="auth-body">
        <div className="auth-card">
          <h1 style={{ margin: "0 0 6px", fontSize: "1.45rem", fontWeight: 700 }}>
            Reset your password
          </h1>
          <p style={{ margin: "0 0 20px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            Enter your account email to generate a time-limited password reset token.
          </p>

          {error && <div className="alert alert-error">{error}</div>}
          {result && (
            <div
              className={`alert ${result.email_delivery_configured || result.dev_reset_token ? "alert-success" : "alert-error"}`}
              style={{ flexDirection: "column" }}
            >
              <div>{result.message}</div>
              {!result.email_delivery_configured && !result.dev_reset_token && (
                <div style={{ marginTop: 8 }}>
                  <Link to="/reset-password" className="btn btn-secondary btn-sm">
                    Already have a reset token? Enter it here
                  </Link>
                </div>
              )}
              {result.dev_reset_token && (
                <div style={{ marginTop: 8, width: "100%" }}>
                  <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 4 }}>
                    DEV MODE RESET TOKEN:
                  </div>
                  <code
                    className="mono"
                    style={{
                      display: "block",
                      padding: 8,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--success)",
                      borderRadius: 6,
                      fontSize: "0.75rem",
                      wordBreak: "break-all",
                    }}
                  >
                    {result.dev_reset_token}
                  </code>
                  <Link
                    to={`/reset-password?token=${encodeURIComponent(result.dev_reset_token)}`}
                    className="btn btn-primary btn-sm"
                    style={{ marginTop: 10 }}
                  >
                    Continue to Reset Password
                  </Link>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="forgot-email">Account Email</label>
              <input
                id="forgot-email"
                className="input"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={submitting}
            >
              {submitting ? "Generating token..." : "Send Reset Instructions"}
            </button>
          </form>

          <p
            style={{
              margin: "18px 0 0",
              textAlign: "center",
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
            }}
          >
            Remembered your password?{" "}
            <Link to="/login" style={{ color: "var(--accent)", fontWeight: 600 }}>
              Back to Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

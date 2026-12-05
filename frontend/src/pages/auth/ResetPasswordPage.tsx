import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import { PublicNavbar } from "../../components/PublicNavbar";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get("token") || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.resetPassword({ token, new_password: newPassword });
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password.");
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
            Set a new password
          </h1>
          <p style={{ margin: "0 0 20px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            Enter your reset token and choose a new password. All existing sessions will be
            revoked.
          </p>

          {error && <div className="alert alert-error">{error}</div>}
          {success && (
            <div className="alert alert-success" style={{ flexDirection: "column" }}>
              <div>{success}</div>
              <Link to="/login" className="btn btn-primary btn-sm" style={{ marginTop: 8 }}>
                Go to Sign In
              </Link>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="reset-token">Reset Token</label>
              <input
                id="reset-token"
                className="input mono"
                type="text"
                required
                placeholder="Paste reset token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reset-pass">New Password</label>
              <input
                id="reset-pass"
                className="input"
                type="password"
                required
                minLength={8}
                placeholder="At least 8 characters with letters & numbers"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reset-confirm">Confirm New Password</label>
              <input
                id="reset-confirm"
                className="input"
                type="password"
                required
                minLength={8}
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={submitting}
            >
              {submitting ? "Updating password..." : "Reset Password"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

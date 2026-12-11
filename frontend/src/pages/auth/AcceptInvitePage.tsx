import { CheckCircle2, ShieldAlert, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { PublicNavbar } from "../../components/PublicNavbar";
import { useAuth } from "../../context/AuthContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { InvitePreview } from "../../types";

export function AcceptInvitePage() {
  const { token = "" } = useParams();
  const { user, loading: authLoading } = useAuth();
  const { refreshWorkspace, setActiveProjectId } = useProjectWorkspace();
  const navigate = useNavigate();
  const location = useLocation();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!token) {
      setError("Invalid invite link.");
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    api
      .previewInvite(token)
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Invite link is invalid or expired.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!token || accepting) return;
    setAccepting(true);
    setError("");
    try {
      const res = await api.acceptInvite(token);
      setSuccess(res.message);
      setActiveProjectId(res.project_id);
      await refreshWorkspace();
      navigate(`/app/projects/${res.project_id}/analysis`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invite.");
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="auth-shell">
      <PublicNavbar />
      <div className="auth-body">
        <div className="auth-card" style={{ maxWidth: 480 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: "1.45rem", fontWeight: 700 }}>
            Project Collaboration Invite
          </h1>

          {loading || authLoading ? (
            <p style={{ color: "var(--text-secondary)" }}>Checking invite link...</p>
          ) : error ? (
            <div>
              <div className="alert alert-error" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <ShieldAlert size={16} />
                <span>{error}</span>
              </div>
              <Link to={user ? "/app/client-dashboard" : "/"} className="btn btn-secondary">
                Return Home
              </Link>
            </div>
          ) : preview ? (
            <div style={{ display: "grid", gap: 14 }}>
              <p style={{ margin: 0, color: "var(--text-secondary)" }}>
                <strong>{preview.invited_by_name}</strong> invited you to collaborate as{" "}
                <strong>{preview.role}</strong> on:
              </p>
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-page)",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>{preview.project_title}</div>
                <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: 4 }}>
                  Domain: {preview.domain} · Expires: {new Date(preview.expires_at).toLocaleString()}
                </div>
              </div>

              {success && (
                <div className="alert alert-success">
                  <CheckCircle2 size={16} />
                  <span>{success}</span>
                </div>
              )}

              {user ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={accepting}
                  onClick={() => void handleAccept()}
                >
                  <UserCheck size={16} />
                  <span>{accepting ? "Joining project..." : "Accept Invite & Open Project"}</span>
                </button>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <Link
                    to="/login"
                    state={{ from: location.pathname }}
                    className="btn btn-primary"
                    style={{ textAlign: "center" }}
                  >
                    Sign In to Accept Invite
                  </Link>
                  <Link
                    to="/register"
                    state={{ from: location.pathname }}
                    className="btn btn-secondary"
                    style={{ textAlign: "center" }}
                  >
                    Create New Account to Accept
                  </Link>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

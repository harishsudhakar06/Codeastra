import { Check, Copy, Link2, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectDetail, ProjectInvite, ProjectMember } from "../../types";

export function ProjectMembersPage() {
  const { projectId: routeId } = useParams();
  const { user } = useAuth();
  const { t } = useI18n();
  const { activeProjectId, projects } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [expiresHours, setExpiresHours] = useState(72);
  const [createdUrl, setCreatedUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadData = useCallback(async () => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const detail = await api.getProjectDetail(projectId);
      setProject(detail);
      const mems = await api.listMembers(projectId);
      setMembers(mems);
      if ((detail.my_role || (detail.owner_id === user?.id ? "owner" : "developer")) === "owner") {
        const invs = await api.listInvites(projectId);
        setInvites(invs);
      } else {
        setInvites([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project members.");
    } finally {
      setLoading(false);
    }
  }, [projectId, user?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!projectId) {
    return (
      <EmptyState
        icon={Users}
        title="No project selected"
        description="Select or create a project to invite developers or view project access."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading && !project) return <div className="card">Loading members &amp; invites...</div>;
  if (error && !project) return <div className="alert alert-error">{error}</div>;
  if (!project) return null;

  const isOwner = (project.my_role || (project.owner_id === user?.id ? "owner" : "developer")) === "owner";

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    setCopied(false);
    try {
      const created = await api.createInvite(project.id, expiresHours);
      const fullUrl =
        created.invite_url ||
        (created.invite_token ? `${window.location.origin}/invite/${created.invite_token}` : "");
      setCreatedUrl(fullUrl);
      setInvites((prev) => [created, ...prev]);
      setMessage("Single-use expiring developer invite link created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate invite link.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!createdUrl) return;
    try {
      await navigator.clipboard.writeText(createdUrl);
      setCopied(true);
    } catch {
      setError("Copy blocked by browser; please select and copy the link manually.");
    }
  };

  const handleRemoveMember = async (member: ProjectMember) => {
    if (!isOwner || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.removeMember(project.id, member.user_id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setMessage(`Removed ${member.full_name} from '${project.title}'.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!isOwner || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.revokeInvite(project.id, inviteId);
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      setMessage("Invite link revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke invite.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("membersPageTitle")}</h1>
          <p className="page-subtitle">
            Only invited members can open <strong>{project.title}</strong>. Owners approve scope;
            invited developers collaborate on technical details without global access to other projects.
          </p>
        </div>
        <Link to={`/app/projects/${project.id}/analysis`} className="btn btn-secondary">
          Back to Project
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <section className="card">
          <div className="card-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={18} />
              <h2 className="card-title">Project Members ({members.length})</h2>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {members.map((m) => (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>
                    {m.full_name} {m.user_id === user?.id ? "(You)" : ""}
                  </div>
                  <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{m.email}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`badge ${m.role === "owner" ? "badge-confirmed" : "badge-client_selected"}`}>
                    {m.role === "owner" ? "Owner (Customer)" : "Developer"}
                  </span>
                  {isOwner && m.role !== "owner" && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => void handleRemoveMember(m)}
                      title="Remove member"
                      aria-label={`Remove ${m.full_name}`}
                    >
                      <UserMinus size={14} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {isOwner && (
          <section className="card">
            <div className="card-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <UserPlus size={18} />
                <h2 className="card-title">Invite a Developer</h2>
              </div>
            </div>

            <form onSubmit={handleCreateInvite} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div className="field" style={{ flex: 1, minWidth: 160, marginBottom: 0 }}>
                <label htmlFor="invite-expiry">Link Expiry</label>
                <select
                  id="invite-expiry"
                  className="select"
                  value={expiresHours}
                  onChange={(e) => setExpiresHours(Number(e.target.value))}
                >
                  <option value={24}>24 hours</option>
                  <option value={72}>3 days (default)</option>
                  <option value={168}>7 days</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Link2 size={15} />
                <span>Create Invite Link</span>
              </button>
            </form>

            {createdUrl && (
              <div
                style={{
                  marginTop: 14,
                  padding: 12,
                  borderRadius: 8,
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.82rem", fontWeight: 700, marginBottom: 6 }}>
                  Share this single-use invite link:
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    className="input mono"
                    readOnly
                    value={createdUrl}
                    aria-label="Generated invite link"
                    style={{ flex: 1, fontSize: "0.82rem" }}
                  />
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleCopy()}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? "Copied" : "Copy Link"}</span>
                  </button>
                </div>
              </div>
            )}

            {invites.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div style={{ fontSize: "0.85rem", fontWeight: 700, marginBottom: 8 }}>
                  Invite Link History
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {invites.map((inv) => {
                    const used = Boolean(inv.used_at);
                    const expired = new Date(inv.expires_at).getTime() < Date.now();
                    return (
                      <div
                        key={inv.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          padding: "8px 10px",
                          border: "1px solid var(--border-subtle)",
                          borderRadius: 6,
                          fontSize: "0.85rem",
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 600 }}>Developer Invite</span> ·{" "}
                          <span style={{ color: "var(--text-secondary)" }}>
                            {used
                              ? "Accepted"
                              : expired
                              ? "Expired"
                              : `Expires ${new Date(inv.expires_at).toLocaleString()}`}
                          </span>
                        </div>
                        {!used && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busy}
                            onClick={() => void handleRevokeInvite(inv.id)}
                          >
                            <Trash2 size={13} />
                            <span>Revoke</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

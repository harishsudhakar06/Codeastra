import React, { useEffect, useState } from "react";
import { Bell, CheckCheck, Save, SlidersHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { NotificationItem } from "../../types";

const DEFAULT_NOTIFICATION_PREFS: Record<string, boolean> = {
  email_clarifications: true,
  email_brief_updates: true,
  in_app_alerts: true,
};

export function NotificationCentrePage() {
  const { user, refreshUser } = useAuth();
  const { t } = useI18n();
  const { refreshWorkspace } = useProjectWorkspace();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(user?.notification_preferences || {}),
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState("");
  const [prefsErr, setPrefsErr] = useState("");

  useEffect(() => {
    if (user?.notification_preferences) {
      setPrefs({
        ...DEFAULT_NOTIFICATION_PREFS,
        ...user.notification_preferences,
      });
    }
  }, [user?.notification_preferences]);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const list = await api.listNotifications();
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, []);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefsMsg("");
    setPrefsErr("");
    setSavingPrefs(true);
    try {
      await api.updateProfile({ notification_preferences: prefs });
      await refreshUser();
      setPrefsMsg("Notification preferences saved.");
    } catch (err) {
      setPrefsErr(err instanceof Error ? err.message : "Failed to save notification preferences.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    setError("");
    try {
      await api.markNotificationRead(id);
      await loadNotifications();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark notification as read.");
    }
  };

  const handleMarkAllRead = async () => {
    setError("");
    setMarkingAll(true);
    try {
      await api.markAllNotificationsRead();
      await loadNotifications();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("notifPageTitle")}</h1>
          <p className="page-subtitle">
            Customize your notification preferences and review {unreadCount} unread alert
            {unreadCount === 1 ? "" : "s"} across your projects.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={markingAll}
            onClick={() => void handleMarkAllRead()}
          >
            <CheckCheck size={15} />
            <span>{markingAll ? "Marking Read..." : "Mark All Read"}</span>
          </button>
        )}
      </div>

      {/* Dedicated Notification Preferences Customization Section */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <SlidersHorizontal size={18} color="var(--accent)" />
          <h2 className="card-title" style={{ margin: 0 }}>
            Notification Preferences
          </h2>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
          Control which project alerts and workflow reminders appear in your workspace.
        </p>

        {prefsErr && <div className="alert alert-error">{prefsErr}</div>}
        {prefsMsg && <div className="alert alert-success">{prefsMsg}</div>}

        <form onSubmit={handleSavePrefs}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: "0.9rem", marginBottom: 16 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(prefs.email_clarifications)}
                onChange={(e) =>
                  setPrefs((p) => ({ ...p, email_clarifications: e.target.checked }))
                }
              />
              <span>Alert when new clarification questions are generated</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(prefs.email_brief_updates)}
                onChange={(e) =>
                  setPrefs((p) => ({ ...p, email_brief_updates: e.target.checked }))
                }
              />
              <span>Notify when Project Briefs are updated or exported</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(prefs.in_app_alerts)}
                onChange={(e) =>
                  setPrefs((p) => ({ ...p, in_app_alerts: e.target.checked }))
                }
              />
              <span>Show unread badge alerts in workspace sidebar</span>
            </label>
          </div>

          <button type="submit" className="btn btn-primary btn-sm" disabled={savingPrefs}>
            <Save size={14} />
            <span>{savingPrefs ? "Saving Preferences..." : "Save Notification Preferences"}</span>
          </button>
        </form>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <h2 style={{ fontSize: "1.02rem", fontWeight: 700, marginBottom: 10 }}>
        Project Alerts &amp; Activity ({items.length})
      </h2>

      {loading ? (
        <div className="card">Loading notifications...</div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications"
          description="Nothing to show here right now."
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {items.map((n) => (
            <div
              key={n.id}
              className="card card-compact"
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                background: n.is_read ? "var(--bg-surface)" : "var(--accent-soft)",
                borderColor: n.is_read ? "var(--border-subtle)" : "var(--accent)",
              }}
            >
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                  <span
                    className={`badge ${
                      n.level === "action_required"
                        ? "badge-missing"
                        : n.level === "success"
                        ? "badge-confirmed"
                        : "badge-client_selected"
                    }`}
                  >
                    {n.level.replace("_", " ")}
                  </span>
                  <strong style={{ fontSize: "0.95rem" }}>{n.title}</strong>
                  {!n.is_read && (
                    <span className="badge badge-conflicting" style={{ fontSize: "0.68rem" }}>
                      Unread
                    </span>
                  )}
                </div>
                <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                  {n.message}
                </p>
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>
                  {new Date(n.created_at).toLocaleString()}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Link to={n.link_path} className="btn btn-secondary btn-sm">
                  Open
                </Link>
                {!n.is_read && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleMarkRead(n.id)}
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

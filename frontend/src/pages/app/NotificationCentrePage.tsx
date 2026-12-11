import { Bell, CheckCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { NotificationItem } from "../../types";

export function NotificationCentrePage() {
  const { t } = useI18n();
  const { refreshWorkspace } = useProjectWorkspace();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  const handleMarkRead = async (id: string) => {
    await api.markNotificationRead(id);
    await loadNotifications();
    await refreshWorkspace();
  };

  const handleMarkAllRead = async () => {
    await api.markAllNotificationsRead();
    await loadNotifications();
    await refreshWorkspace();
  };

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("notifPageTitle")}</h1>
          <p className="page-subtitle">
            {unreadCount} unread alert{unreadCount === 1 ? "" : "s"} across your projects
          </p>
        </div>

        {unreadCount > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleMarkAllRead}>
            <CheckCheck size={15} />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card">Loading notifications...</div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="You're all caught up"
          description="Notifications appear when analyses complete, clarifications are answered, or briefs are updated."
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
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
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

              <div style={{ display: "flex", gap: 8 }}>
                <Link to={n.link_path} className="btn btn-secondary btn-sm">
                  Open
                </Link>
                {!n.is_read && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleMarkRead(n.id)}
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

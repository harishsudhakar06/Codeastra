import {
  ArrowRight,
  Bot,
  MessageCircle,
  Phone,
  RotateCcw,
  Send,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type {
  AssistantActionLink,
  ExpertProfileOut,
  ProjectSummary,
  TeamRecommendationOut,
} from "../types";

interface ChatMessageItem {
  id: string;
  sender: "user" | "assistant";
  text: string;
  detectedDomain?: string;
  teamRecommendation?: TeamRecommendationOut | null;
  expertMatches?: ExpertProfileOut[];
  noExpertNote?: string;
  actions?: AssistantActionLink[];
}

function renderFormattedText(text: string): React.ReactNode {
  return text.split("\n").map((line, idx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={idx} style={{ minHeight: line.trim() ? undefined : 6 }}>
        {parts.map((part, pIdx) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
      </div>
    );
  });
}

export function HelpAssistantWidget({
  activeProject,
  technicalView = false,
}: {
  activeProject?: ProjectSummary;
  technicalView?: boolean;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const storageKey = useMemo(
    () => `clarityflow_assistant_${user?.id || "anon"}`,
    [user?.id]
  );

  const welcomeMessage: ChatMessageItem = useMemo(
    () => ({
      id: "welcome",
      sender: "assistant",
      text: activeProject
        ? `Hi! Welcome to ClarityFlow. I can help with **${activeProject.title}** (${activeProject.domain}) or answer general domain, team sizing, and security questions.`
        : "Hi! Welcome to ClarityFlow. How can I help you today? Ask about any industry idea, requirements, team roles, or technical concepts.",
    }),
    [activeProject]
  );

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([welcomeMessage]);
  const [contextState, setContextState] = useState<Record<string, unknown>>({});
  const [suggestions, setSuggestions] = useState<string[]>([
    "What can you do?",
    "I want to develop a hospital management system.",
    "How many developers do I need?",
    "What is an API?",
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Remove any previously persisted session chat on mount/account switch so reopening starts clean
  useEffect(() => {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore storage restrictions
    }
    setOpen(false);
    setMessages([welcomeMessage]);
    setContextState({});
    setInput("");
    setError("");
  }, [storageKey]);

  // Refresh the fresh welcome message if user hasn't sent any messages yet
  useEffect(() => {
    setMessages((prev) =>
      prev.length <= 1 && prev[0]?.id === "welcome" ? [welcomeMessage] : prev
    );
  }, [welcomeMessage]);

  useEffect(() => {
    if (!open) return;
    api
      .assistantSuggestions(activeProject?.id, activeProject?.workflow_stage)
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setSuggestions(list);
        }
      })
      .catch(() => {
        // Keep starter suggestions cleanly
      });
  }, [open, activeProject?.id, activeProject?.workflow_stage]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;
    setError("");

    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await api.assistantChat({
        message: trimmed,
        project_id: activeProject?.id || null,
        stage: activeProject?.workflow_stage,
        technical_view: technicalView,
        context_state: contextState,
      });
      setContextState(res.updated_context || {});
      if (res.suggested_questions && res.suggested_questions.length > 0) {
        setSuggestions(res.suggested_questions);
      }
      const botMsg: ChatMessageItem = {
        id: `a-${Date.now()}`,
        sender: "assistant",
        text: res.reply,
        detectedDomain: res.detected_domain,
        teamRecommendation: res.team_recommendation,
        expertMatches: res.expert_matches,
        noExpertNote: res.no_expert_note,
        actions: res.suggested_actions,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant could not reply right now.");
    } finally {
      setSending(false);
    }
  };

  const clearTemporaryChat = () => {
    setContextState({});
    setMessages([welcomeMessage]);
    setInput("");
    setError("");
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const handleClose = () => {
    clearTemporaryChat();
    setOpen(false);
  };

  const handleReset = () => {
    clearTemporaryChat();
  };

  return (
    <>
      {open && (
        <section
          className="assistant-panel cf-modal-card"
          role="dialog"
          aria-label="ClarityFlow Universal Domain Help Assistant"
        >
          <header className="assistant-header">
            <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9999,
                  background: "rgba(255,255,255,0.16)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Bot size={17} color="#ffffff" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: "0.94rem", color: "#ffffff", lineHeight: 1.2 }}>
                  ClarityFlow Assistant
                </div>
                <div style={{ fontSize: "0.72rem", color: "#bbf7d0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  Local Domain Knowledge{activeProject ? ` · ${activeProject.domain}` : ""}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: "#e2e8f0", minHeight: 32, padding: "4px 8px", fontSize: "0.72rem", display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={handleReset}
                title="Start New Conversation"
                aria-label="New conversation"
              >
                <RotateCcw size={13} />
                <span>New</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: "#ffffff", minHeight: 32, padding: "4px 8px" }}
                onClick={handleClose}
                aria-label="Close Help Assistant"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div ref={scrollRef} className="assistant-messages">
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: m.sender === "user" ? "flex-end" : "flex-start",
                  gap: 6,
                }}
              >
                <div
                  className={
                    m.sender === "user" ? "assistant-bubble-user" : "assistant-bubble-bot"
                  }
                >
                  {renderFormattedText(m.text)}

                  {m.teamRecommendation && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        fontSize: "0.78rem",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700, color: "var(--accent)", marginBottom: 4 }}>
                        <Users size={13} />
                        <span>{m.teamRecommendation.tier_label}</span>
                      </div>
                      <div style={{ display: "grid", gap: 3 }}>
                        {m.teamRecommendation.roles.map((r) => (
                          <div key={r.role}>
                            <strong>{r.count} {r.role}</strong> — {r.why}
                          </div>
                        ))}
                      </div>
                      {m.teamRecommendation.tech_stack.length > 0 && (
                        <div style={{ marginTop: 6, color: "var(--text-muted)" }}>
                          <strong>Stack:</strong> {m.teamRecommendation.tech_stack.join(" · ")}
                        </div>
                      )}
                      <div style={{ marginTop: 4, fontSize: "0.72rem", fontStyle: "italic", color: "var(--text-muted)" }}>
                        {m.teamRecommendation.indicative_note}
                      </div>
                    </div>
                  )}

                  {m.expertMatches && m.expertMatches.length > 0 && (
                    <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                      {m.expertMatches.map((exp) => (
                        <div
                          key={exp.id}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: "var(--accent-soft)",
                            border: "1px solid var(--border-strong)",
                            fontSize: "0.78rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <strong>{exp.full_name}</strong>
                            <span className="badge badge-confirmed" style={{ fontSize: "0.68rem" }}>
                              <ShieldCheck size={11} /> Verified
                            </span>
                          </div>
                          <div style={{ color: "var(--text-secondary)" }}>
                            {exp.specialization || exp.domain} · {exp.experience_years} yrs exp
                          </div>
                          <div style={{ color: "var(--text-muted)", fontSize: "0.73rem" }}>
                            {exp.location ? `${exp.location} · ` : ""}{exp.availability}
                          </div>
                          <a
                            href={`tel:${exp.phone_number}`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              marginTop: 4,
                              color: "var(--accent)",
                              fontWeight: 700,
                            }}
                          >
                            <Phone size={12} />
                            <span>{exp.phone_number}</span>
                          </a>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.actions && m.actions.length > 0 && (
                    <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {m.actions.map((act) => (
                        <button
                          key={act.to + act.label}
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minHeight: 28, padding: "4px 8px", fontSize: "0.75rem" }}
                          onClick={() => {
                            navigate(act.to);
                          }}
                        >
                          <span>{act.label}</span>
                          <ArrowRight size={12} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="assistant-bubble-bot" style={{ color: "var(--text-muted)", fontStyle: "italic" }}>
                Thinking locally...
              </div>
            )}

            {error && (
              <div className="alert alert-error" style={{ margin: 0, fontSize: "0.8rem", padding: "8px 10px" }}>
                {error}
              </div>
            )}
          </div>

          {suggestions.length > 0 && (
            <div className="assistant-chips">
              {suggestions.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  className="assistant-chip-btn"
                  disabled={sending}
                  onClick={() => void sendMessage(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form
            className="assistant-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
          >
            <input
              type="text"
              className="input"
              style={{ flex: 1, minHeight: 38, padding: "6px 10px", fontSize: "0.86rem" }}
              placeholder="Ask about your project, domain, team size..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Message ClarityFlow Help Assistant"
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ minHeight: 38, padding: "6px 12px" }}
              disabled={sending || !input.trim()}
              aria-label="Send message"
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="assistant-fab"
        onClick={() => {
          if (open) {
            handleClose();
          } else {
            clearTemporaryChat();
            setOpen(true);
          }
        }}
        aria-label={open ? "Close ClarityFlow Help Assistant" : "Open ClarityFlow Help Assistant"}
        aria-expanded={open}
        title="ClarityFlow Help Assistant"
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
        <span className="assistant-fab-label">{open ? "Close" : "Help"}</span>
      </button>
    </>
  );
}

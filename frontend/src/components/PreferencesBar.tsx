import { Languages, Moon, Sun } from "lucide-react";
import { useI18n } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "../i18n/translations";

export function PreferencesBar({ compact = false }: { compact?: boolean }) {
  const { lang, setLang, t } = useI18n();
  const { theme, toggleTheme } = useTheme();

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
        <Languages size={15} aria-hidden="true" style={{ color: "var(--text-secondary)" }} />
        <select
          aria-label={t("languageLabel")}
          className="select"
          value={lang}
          onChange={(e) => setLang(e.target.value as SupportedLanguage)}
          style={{
            width: "auto",
            minWidth: compact ? 92 : 112,
            padding: compact ? "5px 8px" : "6px 10px",
            fontSize: "0.8125rem",
            minHeight: 34,
          }}
        >
          {SUPPORTED_LANGUAGES.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.nativeLabel}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        className="btn btn-secondary btn-sm"
        aria-label={theme === "light" ? t("themeSwitchToDark") : t("themeSwitchToLight")}
        title={theme === "light" ? t("themeSwitchToDark") : t("themeSwitchToLight")}
        style={{ minHeight: 34, padding: compact ? "5px 9px" : "6px 11px" }}
      >
        {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
        <span>{theme === "light" ? t("themeDark") : t("themeLight")}</span>
      </button>
    </div>
  );
}

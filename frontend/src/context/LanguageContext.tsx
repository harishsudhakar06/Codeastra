import React, { createContext, useContext, useEffect, useState } from "react";
import {
  DOMAIN_TRANSLATIONS,
  DYNAMIC_PREFIX_MAP,
  type SupportedLanguage,
  type TranslationKey,
  TRANSLATIONS,
} from "../i18n/translations";
import type { ProjectStatus, RequirementCategory, RequirementPriority, RequirementStatus } from "../types";

const LANG_STORAGE_KEY = "clarityflow_lang";

interface LanguageContextValue {
  lang: SupportedLanguage;
  setLang: (next: SupportedLanguage) => void;
  t: (key: TranslationKey) => string;
  translateStatusLabel: (status: RequirementStatus | string) => string;
  translateProjectStatus: (status: ProjectStatus | string) => string;
  translatePriority: (priority: RequirementPriority | string) => string;
  translateCategory: (category: RequirementCategory | string) => string;
  translateDomain: (domain: string) => string;
  translateSystemText: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function getInitialLanguage(): SupportedLanguage {
  if (typeof window === "undefined") return "en";
  const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
  if (saved === "ta" || saved === "hi" || saved === "es" || saved === "en") {
    return saved;
  }
  return "en";
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<SupportedLanguage>(getInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  }, [lang]);

  const setLang = (next: SupportedLanguage) => setLangState(next);

  const t = (key: TranslationKey): string => {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
    return dict[key] ?? TRANSLATIONS.en[key];
  };

  const translateStatusLabel = (status: RequirementStatus | string): string => {
    switch (status) {
      case "confirmed":
      case "client_selected":
        return t("statusConfirmed");
      case "inferred":
        return t("statusInferred");
      case "missing":
      case "ambiguous":
        return t("statusNeedsClarification");
      case "conflicting":
        return t("statusConflict");
      case "suggested":
        return t("statusSuggested");
      case "unresolved":
        return t("statusPending");
      default:
        return status.replace(/_/g, " ");
    }
  };

  const translateProjectStatus = (status: ProjectStatus | string): string => {
    switch (status) {
      case "draft":
        return t("projStatusDraft");
      case "needs_clarification":
        return t("projStatusNeedsClarification");
      case "in_clarification":
        return t("projStatusInClarification");
      case "scoped":
        return t("projStatusScoped");
      case "approved":
        return t("projStatusApproved");
      default:
        return status.replace(/_/g, " ");
    }
  };

  const translatePriority = (priority: RequirementPriority | string): string => {
    switch (priority.toLowerCase()) {
      case "critical":
        return t("prioCritical");
      case "high":
        return t("prioHigh");
      case "medium":
        return t("prioMedium");
      case "low":
        return t("prioLow");
      default:
        return priority;
    }
  };

  const translateCategory = (category: RequirementCategory | string): string => {
    switch (category) {
      case "functional":
        return t("catFunctional");
      case "non_functional":
        return t("catNonFunctional");
      case "security_compliance":
        return t("catSecurityCompliance");
      case "integration":
        return t("catIntegration");
      case "constraint":
        return t("catConstraint");
      case "user_role":
        return t("catUserRole");
      default:
        return category.replace(/_/g, " ");
    }
  };

  const translateDomain = (domain: string): string => {
    if (!domain) return domain;
    if (lang === "en") return domain;
    const map = DOMAIN_TRANSLATIONS[lang] || {};
    if (map[domain]) return map[domain];
    // Handle multi-domain "A + B"
    if (domain.includes(" + ")) {
      return domain
        .split(" + ")
        .map((part) => map[part.trim()] || part.trim())
        .join(" + ");
    }
    return domain;
  };

  const translateSystemText = (text: string): string => {
    if (!text || lang === "en") return text;
    let out = text;
    for (const [src, dest] of DYNAMIC_PREFIX_MAP[lang] || []) {
      if (out.includes(src)) {
        out = out.replace(src, dest);
      }
    }
    return out;
  };

  return (
    <LanguageContext.Provider
      value={{
        lang,
        setLang,
        t,
        translateStatusLabel,
        translateProjectStatus,
        translatePriority,
        translateCategory,
        translateDomain,
        translateSystemText,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useI18n(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside LanguageProvider");
  }
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "../api/client";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  demoLogin: () => Promise<User>;
  register: (payload: {
    email: string;
    full_name: string;
    password: string;
    organization?: string;
    job_title?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.getMe();
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const clearWorkspaceStorage = () => {
    try {
      localStorage.removeItem("clarityflow_active_project");
      localStorage.removeItem("clarityflow_technical_view");
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith("clarityflow_qpos_") || k.startsWith("clarityflow_qdraft_")) {
          localStorage.removeItem(k);
        }
      }
      sessionStorage.clear();
    } catch {
      // Ignore storage errors
    }
  };

  const login = useCallback(async (email: string, password: string) => {
    clearWorkspaceStorage();
    const res = await api.login({ email, password });
    try {
      sessionStorage.setItem("clarityflow_play_intro", "1");
    } catch {
      // Ignore storage errors
    }
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const demoLogin = useCallback(async () => {
    clearWorkspaceStorage();
    const res = await api.demoLogin();
    try {
      sessionStorage.setItem("clarityflow_play_intro", "1");
    } catch {
      // Ignore storage errors
    }
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: {
      email: string;
      full_name: string;
      password: string;
      organization?: string;
      job_title?: string;
    }) => {
      clearWorkspaceStorage();
      const res = await api.register(payload);
      try {
        sessionStorage.setItem("clarityflow_play_intro", "1");
      } catch {
        // Ignore storage errors
      }
      setStoredToken(res.access_token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await api.logout();
      }
    } catch {
      // Ignore network/revoked errors on logout
    } finally {
      clearWorkspaceStorage();
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, demoLogin, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "../api/client";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  demoLogin: () => Promise<User>;
  demoDeveloperLogin: () => Promise<User>;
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

  const login = useCallback(async (email: string, password: string) => {
    localStorage.removeItem("clarityflow_active_project");
    const res = await api.login({ email, password });
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const demoLogin = useCallback(async () => {
    localStorage.removeItem("clarityflow_active_project");
    localStorage.removeItem("clarityflow_technical_view");
    const res = await api.demoLogin();
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const demoDeveloperLogin = useCallback(async () => {
    localStorage.removeItem("clarityflow_active_project");
    const res = await api.demoDeveloperLogin();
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
      localStorage.removeItem("clarityflow_active_project");
      const res = await api.register(payload);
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
      localStorage.removeItem("clarityflow_active_project");
      localStorage.removeItem("clarityflow_technical_view");
      try {
        sessionStorage.clear();
      } catch {
        // Ignore storage errors
      }
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, demoLogin, demoDeveloperLogin, register, logout, refreshUser }}>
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

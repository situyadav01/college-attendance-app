import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { onAuthFailure, setAccessToken } from "../api/axios";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function normalizeRole(role) {
  if (role === "admin") return "college_admin";
  return role;
}

export function roleHome(role) {
  const r = normalizeRole(role);
  switch (r) {
    case "college_admin":
      return "/college-admin";
    case "hod":
      return "/hod";
    case "teacher":
      return "/teacher";
    case "student":
      return "/student";
    default:
      return "/login";
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    onAuthFailure(clearSession);
    return () => onAuthFailure(null);
  }, [clearSession]);

  // Restore session silently via httpOnly refresh cookie on page load (no localStorage tokens)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const refreshRes = await api.post("/auth/v2/refresh");
        const token = refreshRes.data?.accessToken || refreshRes.data?.token;
        if (!token) throw new Error("No token");
        setAccessToken(token);
        const meRes = await api.get("/auth/v2/me");
        if (active) setUser(meRes.data.user);
      } catch {
        if (active) clearSession();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const applyAuth = (data) => {
    const token = data.accessToken || data.token;
    setAccessToken(token);
    const normalized = data.user ? { ...data.user, role: normalizeRole(data.user.role) } : null;
    setUser(normalized);
    return normalized;
  };

  const login = async (email, password, totpCode) => {
    const payload = totpCode ? { email, password, totpCode } : { email, password };
    const { data } = await api.post("/auth/v2/login", payload);
    return applyAuth(data);
  };

  const register = async (payload) => {
    const { data } = await api.post("/auth/v2/register", payload);
    return data;
  };

  const changePassword = async (currentPassword, newPassword) => {
    const { data } = await api.put("/auth/v2/change-password", { currentPassword, newPassword });
    if (data.accessToken || data.token) {
      setAccessToken(data.accessToken || data.token);
    }
    if (data.user) {
      setUser({ ...data.user, role: normalizeRole(data.user.role) });
    }
    return data;
  };

  const switchView = async (targetRole) => {
    const { data } = await api.post("/auth/v2/switch-view", { targetRole });
    return applyAuth(data);
  };

  const logout = async () => {
    try {
      await api.post("/auth/v2/logout");
    } finally {
      clearSession();
    }
  };

  return (
    <Ctx.Provider value={{ user, loading, login, register, changePassword, switchView, logout, roleHome }}>
      {children}
    </Ctx.Provider>
  );
}

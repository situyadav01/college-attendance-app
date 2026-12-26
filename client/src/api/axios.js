import axios from "axios";

// Access token lives strictly in memory (never localStorage) to mitigate XSS token theft.
let accessToken = null;
let refreshPromise = null;
let authFailureHandler = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

export function onAuthFailure(fn) {
  authFailureHandler = fn;
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api/v1",
  withCredentials: true,
});

const AUTH_SKIP_REFRESH = [
  "/auth/v2/login",
  "/auth/v2/refresh",
  "/auth/v2/logout",
  "/auth/v2/register",
  "/auth/v2/claim",
  "/auth/v2/verify-otp",
  "/auth/v2/resend-otp",
  "/auth/v2/forgot-password",
  "/auth/v2/reset-password",
  "/auth/v2/accept-invite",
];

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    const status = error?.response?.status;
    const url = String(original?.url || "");

    const shouldSkip =
      !original ||
      original._retry ||
      status !== 401 ||
      AUTH_SKIP_REFRESH.some((path) => url.includes(path));

    if (shouldSkip) {
      return Promise.reject(error);
    }

    original._retry = true;

    try {
      // Single-flight refresh so parallel 401 requests wait on one cookie rotation call
      if (!refreshPromise) {
        refreshPromise = api
          .post("/auth/v2/refresh")
          .then((res) => {
            const nextToken = res.data?.accessToken || res.data?.token || null;
            setAccessToken(nextToken);
            return nextToken;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const nextToken = await refreshPromise;
      if (!nextToken) throw new Error("No access token returned");
      original.headers = original.headers || {};
      original.headers.Authorization = `Bearer ${nextToken}`;
      return api(original);
    } catch (refreshErr) {
      setAccessToken(null);
      if (authFailureHandler) authFailureHandler();
      return Promise.reject(refreshErr);
    }
  }
);

export default api;

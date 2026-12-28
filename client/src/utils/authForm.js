import { checkStrongPassword } from "@attendance/shared";

const SECRET_KEYS = new Set(["password", "newPassword", "confirm", "otp", "activationCode", "totpCode", "currentPassword"]);

export function saveDraft(key, data) {
  try {
    const clean = {};
    for (const [k, v] of Object.entries(data || {})) {
      if (!SECRET_KEYS.has(k)) clean[k] = v;
    }
    sessionStorage.setItem(key, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
}

export function loadDraft(key, defaults = {}) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaults;
    const safe = { ...defaults };
    for (const [k, v] of Object.entries(parsed)) {
      if (!SECRET_KEYS.has(k) && v !== undefined) safe[k] = v;
    }
    return safe;
  } catch {
    return defaults;
  }
}

export function clearDraft(key) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/**
 * Evaluates password strength and enforces shared security rules
 * (min 8 chars, no common passwords, no name/rollNo/email).
 */
export function evaluatePassword(password, context = {}) {
  if (!password) {
    return { score: 0, label: "", error: null };
  }
  const error = checkStrongPassword(password, context);
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  if (error) score = Math.min(score, 1);

  const labels = ["Too weak", "Weak", "Fair", "Good", "Strong"];
  return { score, label: labels[Math.min(4, score)], error };
}

/**
 * Maps server Zod/validation `details` array to `{ [field]: message }`.
 */
export function extractFieldErrors(err) {
  const details = err?.response?.data?.details;
  if (!Array.isArray(details)) return {};
  const map = {};
  for (const d of details) {
    if (d?.field && d?.message && !map[d.field]) {
      map[d.field] = d.message;
    }
  }
  return map;
}

/**
 * Focuses the first invalid input element listed in `fieldOrder`.
 */
export function focusFirstInvalid(fieldOrder, fieldErrors, refsMap) {
  for (const field of fieldOrder) {
    if (fieldErrors[field]) {
      const el = refsMap[field]?.current;
      if (el && typeof el.focus === "function") {
        el.focus();
        return;
      }
    }
  }
}

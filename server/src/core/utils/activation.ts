import crypto from "crypto";

// Unambiguous uppercase alphanumeric alphabet (excludes 0, O, 1, I, L)
const ACTIVATION_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const TEMP_PW_LOWER = "abcdefghijkmnpqrstuvwxyz";
const TEMP_PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const TEMP_PW_DIGIT = "23456789";
const TEMP_PW_ALL = TEMP_PW_LOWER + TEMP_PW_UPPER + TEMP_PW_DIGIT;

/**
 * Generates an 8-character random one-time activation code formatted as XXXX-XXXX.
 */
export function generateActivationCode(): string {
  const chars: string[] = [];
  for (let i = 0; i < 8; i++) {
    chars.push(ACTIVATION_ALPHABET[crypto.randomInt(0, ACTIVATION_ALPHABET.length)]);
  }
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

export function normalizeActivationCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]/g, "");
}

/**
 * Generates a cryptographically random 12-character temporary password
 * containing uppercase, lowercase, and numeric characters (never predictable).
 */
export function generateTempPassword(length = 12): string {
  const len = Math.max(10, length);
  const chars = [
    TEMP_PW_UPPER[crypto.randomInt(0, TEMP_PW_UPPER.length)],
    TEMP_PW_LOWER[crypto.randomInt(0, TEMP_PW_LOWER.length)],
    TEMP_PW_DIGIT[crypto.randomInt(0, TEMP_PW_DIGIT.length)],
  ];
  while (chars.length < len) {
    chars.push(TEMP_PW_ALL[crypto.randomInt(0, TEMP_PW_ALL.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

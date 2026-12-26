import { DEFAULT_COLLEGE_SETTINGS } from "../constants/roles";

export function calcAttendancePct(attended: number, held: number): number {
  if (held <= 0) return 0;
  return Math.round((attended / held) * 10000) / 100;
}

export interface AttendanceAdvice {
  status: "no_classes" | "safe" | "borderline" | "low";
  classesCanMiss: number;
  classesMustAttend: number;
  message: string;
}

/**
 * Exact integer math for staying at or above `minPct` (default 75%).
 * Given threshold ratio t = minPct / 100:
 * - If safe: max misses x where a / (h + x) >= t  => floor((a - t*h) / t)
 * - If low:  min attends x where (a + x) / (h + x) >= t => ceil((t*h - a) / (1 - t))
 */
export function calcAttendanceAdvice(
  attended: number,
  held: number,
  minPct: number = DEFAULT_COLLEGE_SETTINGS.minAttendancePct
): AttendanceAdvice {
  if (held <= 0) {
    return { status: "no_classes", classesCanMiss: 0, classesMustAttend: 0, message: "No classes yet" };
  }

  const pct = calcAttendancePct(attended, held);
  const t = minPct / 100;

  if (pct >= minPct) {
    // Use small epsilon to avoid floating point floor drift (e.g. 2.9999999999999996 -> 2)
    const raw = (attended - t * held) / t;
    const canMiss = Math.max(0, Math.floor(raw + 1e-9));
    return {
      status: canMiss > 0 ? "safe" : "borderline",
      classesCanMiss: canMiss,
      classesMustAttend: 0,
      message:
        canMiss > 0
          ? `You can miss ${canMiss} more class${canMiss > 1 ? "es" : ""}`
          : "Do not miss the next class",
    };
  }

  const mustAttend = Math.max(1, Math.ceil((t * held - attended) / (1 - t) - 1e-9));
  return {
    status: "low",
    classesCanMiss: 0,
    classesMustAttend: mustAttend,
    message: `Attend next ${mustAttend} class${mustAttend > 1 ? "es" : ""} in a row to reach ${minPct}%`,
  };
}

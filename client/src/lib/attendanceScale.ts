export type AttendanceTier = "good" | "caution" | "risk";

export interface AttendanceTierMeta {
  tier: AttendanceTier;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  colorVar: string;
  softVar: string;
  borderVar: string;
}

/**
 * Shared 3-tier attendance scale used across the entire ERP:
 *   >= 85%      -> good
 *   75% to 84%  -> caution
 *   < 75%       -> risk
 */
export function getAttendanceTier(percentage: number): AttendanceTierMeta {
  if (percentage >= 85) {
    return {
      tier: "good",
      label: "Good",
      shortLabel: "Good",
      rangeLabel: "85% and above",
      colorVar: "var(--att-good)",
      softVar: "var(--att-good-soft)",
      borderVar: "var(--att-good-border)",
    };
  }
  if (percentage >= 75) {
    return {
      tier: "caution",
      label: "Caution",
      shortLabel: "Caution",
      rangeLabel: "75% – 84%",
      colorVar: "var(--att-caution)",
      softVar: "var(--att-caution-soft)",
      borderVar: "var(--att-caution-border)",
    };
  }
  return {
    tier: "risk",
    label: "At risk",
    shortLabel: "Risk",
    rangeLabel: "Below 75%",
    colorVar: "var(--att-risk)",
    softVar: "var(--att-risk-soft)",
    borderVar: "var(--att-risk-border)",
  };
}

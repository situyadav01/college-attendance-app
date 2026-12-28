const HEX_RE = /^#([0-9a-fA-F]{6})$/;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function darken([r, g, b]: [number, number, number], factor: number): string {
  return rgbToHex(r * (1 - factor), g * (1 - factor), b * (1 - factor));
}

function lighten([r, g, b]: [number, number, number], factor: number): string {
  return rgbToHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

const BRAND_KEYS = [
  "--primary",
  "--primary-2",
  "--primary-hover",
  "--primary-active",
  "--primary-soft",
  "--primary-border",
  "--primary-fg",
  "--primary-ring",
  "--hero-bg",
];

/**
 * Applies a college brand hex color across CSS custom properties.
 * Computes WCAG-safe foreground contrast and soft/hover shades automatically.
 * Passing null/empty resets to the default deep-blue palette from tokens.css.
 */
export function applyBrandColor(hex?: string | null): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;

  if (!hex || !HEX_RE.test(hex.trim())) {
    BRAND_KEYS.forEach((k) => root.style.removeProperty(k));
    return false;
  }

  const normalized = hex.trim().toLowerCase();
  const rgb = hexToRgb(normalized);
  const lum = relativeLuminance(rgb);
  const isDark = root.dataset.theme === "dark";

  root.style.setProperty("--primary", normalized);
  root.style.setProperty("--primary-2", darken(rgb, 0.14));
  root.style.setProperty("--primary-hover", isDark ? lighten(rgb, 0.16) : darken(rgb, 0.16));
  root.style.setProperty("--primary-active", darken(rgb, 0.26));
  root.style.setProperty(
    "--primary-soft",
    isDark ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.16)` : lighten(rgb, 0.9)
  );
  root.style.setProperty(
    "--primary-border",
    isDark ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.36)` : lighten(rgb, 0.7)
  );
  root.style.setProperty("--primary-fg", lum > 0.45 ? "#0f172a" : "#ffffff");
  root.style.setProperty("--primary-ring", `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.28)`);
  root.style.setProperty("--hero-bg", darken(rgb, 0.52));

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", normalized);
  return true;
}

export const BRAND_PRESETS = [
  { name: "Campus Blue (Default)", hex: "#1d4ed8" },
  { name: "Slate Teal", hex: "#0f766e" },
  { name: "Academic Navy", hex: "#1e3a5f" },
  { name: "Forest Green", hex: "#15803d" },
  { name: "Burgundy Crest", hex: "#9f1239" },
] as const;

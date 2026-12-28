# Design System Guide

The College Attendance ERP uses a calm, trustworthy, institutional design system built on CSS custom properties, Tailwind CSS utilities, Radix UI accessible primitives, `lucide-react` icons, and a single self-hosted variable font (`Inter Variable`).

Interactive preview: **`/style-guide`**

## 1. Design Tokens (`client/src/styles/tokens.css`)

- **Light & Dark Mode:** Controlled by `document.documentElement.dataset.theme` (`"light"` | `"dark"`), restored before first paint in `client/index.html` to prevent flash or layout shift.
- **Brand Colour:** Default deep-blue palette (`--primary: #1d4ed8` light / `#60a5fa` dark). Runtime helper `client/src/lib/brandTheme.ts` (`applyBrandColor(hex)`) computes WCAG-aware foreground, hover, active, soft, and border shades automatically.
  - Note: The backend `College` schema currently persists `name`, `code`, `city`, and `logoUrl` (not `primaryColor`). `CollegeContext` reads `primaryColor` if present later and falls back cleanly to the default deep-blue palette.
- **Typography:** Single self-hosted font (`@fontsource-variable/inter`), `font-variant-numeric: tabular-nums` (`.tabular-nums`) for percentages, counts, roll numbers, and dates.
- **Spacing & Radii:** 4/8px grid (`--space-1` … `--space-16`); radii `--radius-xs` (4px) through `--radius-xl` (16px).
- **Motion:** 150ms–250ms ease-out (`--duration-fast`, `--duration-base`, `--duration-slow`, `--ease-out`). Automatically respects `prefers-reduced-motion: reduce`.

## 2. 3-Tier Attendance Scale (`client/src/lib/attendanceScale.ts`)

Always pair colour with an icon and a text label (`AttendanceBadge`, `ProgressRing`) — never rely on colour alone.

| Range | Tier | Label | Token |
|---|---|---|---|
| `≥ 85%` | `good` | Good | `--att-good` |
| `75% – 84%` | `caution` | Caution | `--att-caution` |
| `< 75%` | `risk` | At risk | `--att-risk` |

## 3. App Shell (`client/src/components/Layout.jsx`)

- **Desktop (`≥ 921px`):** Collapsible left sidebar (`248px` / `68px`, persisted in `localStorage`), sticky topbar with Command Palette (`Ctrl+K` / `Cmd+K`), Notification popover, Theme toggle, User Menu dropdown (Change password, Logout), and `PageHeader`.
- **Mobile (`≤ 920px`):** Compact single-row topbar (zero wrapping at `360px`) + fixed bottom tab bar (max 5 items, ≥44px tap targets). Roles with more than 5 tabs automatically show 4 primary tabs + a **More** bottom drawer.

## 4. Component Library (`client/src/components/ui/`)

| Component | File | Purpose |
|---|---|---|
| `Button` | `Button.tsx` | CVA variants (`primary`, `secondary`, `outline`, `ghost`, `danger`, `link`), sizes (`sm`, `md`, `lg`, `touch`, `icon`), `loading` spinner |
| `Input`, `Select`, `Textarea`, `FormField` | `Input.tsx` | Accessible labelled fields with password toggle, inline errors, `aria-invalid`, `aria-describedby` |
| `Combobox` | `Combobox.tsx` | Searchable listbox popover |
| `DatePicker` | `DatePicker.tsx` | Popover calendar with `min`/`max` constraints |
| `DataTable` | `DataTable.tsx` | Sorting, search, filters, column visibility, row selection, pagination, sticky header, mobile card layout |
| `StatCard`, `EmptyState`, `Skeleton`, `ThemeToggle`, `StatusBadge`, `ConfirmDialog` | `primitives.tsx` | Core ERP display primitives |
| `AttendanceBadge`, `ProgressRing` | `Attendance.tsx` | 3-tier attendance indicators |
| `Tabs` | `Tabs.tsx` | Radix accessible tabs (`underline` / `pill`) |
| `Modal`, `Drawer`, `Tooltip` | `Overlay.tsx` | Radix Dialog & Tooltip wrappers |
| `ToastProvider`, `useToast` | `Toast.tsx` | Notifications with optional **Undo** action |
| `Stepper` | `Stepper.tsx` | Multi-step workflow progress |
| `Avatar` | `Avatar.tsx` | Initials fallback or image avatar |
| `Alert` | `Alert.tsx` | Status banners (`info`, `success`, `warning`, `danger`) |
| `FileDropzone` | `FileDropzone.tsx` | Drag-and-drop & keyboard file uploader |
| `PageHeader` | `PageHeader.tsx` | Consistent page title, description, meta, primary action |
| `ChartCard`, `ThemedBarChart`, `ThemedLineChart`, `ThemedPieChart` | `Charts.tsx` | Theme-aware Recharts wrappers (lazy-load recommended) |
| `CommandPalette` | `../CommandPalette.tsx` | `Ctrl+K` / `Cmd+K` global navigation & quick actions |

## 5. UX & Accessibility Rules

- One obvious primary action per screen; keep common flows within 3 taps/clicks.
- Every form input has a visible `<label>` linked by `htmlFor`/`id`.
- Visible `:focus-visible` rings, Radix focus traps in modals/drawers, Escape-to-close popovers.
- Prefer **Toast Undo** over confirmation dialogs; reserve `ConfirmDialog` for irreversible destructive actions.
- All key routes are lazy-loaded via `React.lazy` in `client/src/App.jsx` so login and shell bundles stay lean.

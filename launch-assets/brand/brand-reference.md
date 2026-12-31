# DayQuest — Brand Reference Guide

## Application Name
**DayQuest** — Personal & Family Productivity App  
Suggested trailer tagline: *"Organize your day, build habits, and stay motivated together."*

---

## Color Palette

### Brand & Accent Colors
- **Primary Brand Teal:** `#0F766E` (`teal-700`) — primary buttons, progress fills, active navigation, brand gradient start
- **Primary Gradient End:** `#0D9488` (`teal-600`) — icon gradient end, subtle active indicators
- **Primary Hover:** `#115E59` (`teal-800`)
- **Soft Brand Tint (Light):** `#F0FDFA` (`teal-50`) with `#99F6E4` border
- **Secondary Reward Amber:** `#B45309` (`amber-700`) / `#FDE68A` (`amber-200` sun crest) / `#D97706` (`amber-600`) — XP indicators, trophies, streaks, rewards
- **Focus / Entertainment Accent:** `#4F46E5` (`indigo-600`)
- **Destructive / Health Alert:** `#E11D48` (`rose-600`) / `#DC2626` (`red-600`)

### Background & Neutral Surfaces

| Role | Light Mode | Dark Mode |
| --- | --- | --- |
| Page Canvas | `#F7F8FA` | `#0D1117` |
| Card / Surface | `#FFFFFF` | `#161B22` |
| Subtle Control Surface | `#F1F5F9` | `#1E293B` |
| Hairline Border | `#E2E8F0` | `#1E293B` |
| Input / Strong Border | `#CBD5E1` | `#334155` |
| Primary Text | `#0F172A` | `#F1F5F9` |
| Secondary Text | `#475569` | `#CBD5E1` |
| Muted Metadata | `#64748B` | `#94A3B8` |

### Category Colors
- Study `#2563EB` · Quran `#0F766E` · Religion `#0D9488` · Work `#475569` · Family `#DB2777`
- Chores `#B45309` · Groceries `#059669` · Health `#DC2626` · Reading `#7C3AED` · Cooking `#EA580C`
- Entertainment `#4F46E5` · Rest `#0284C7` · Personal `#64748B` · Other `#71717A`

### Badge Rarity Colors
- Common `#475569` · Uncommon `#0F766E` · Rare `#1D4ED8` · Epic `#7E22CE` · Legendary `#B45309`

### Avatar Palette (8 Built-in Colors)
`#0F766E` (Teal) · `#1D4ED8` (Cobalt) · `#B45309` (Amber) · `#BE123C` (Rose) · `#15803D` (Sage) · `#334155` (Slate) · `#7E22CE` (Plum) · `#C2410C` (Clay)

---

## Typography
- **Display / Headings & Wordmark:** `Plus Jakarta Sans` (weights 500, 600, 700, 800; tight tracking on hero titles and wordmark)
- **UI Body & Controls:** `DM Sans` (weights 400, 500, 600, 700)
- **Numeric / Time / XP / Dates:** `JetBrains Mono` (weights 400, 500, 600) with `font-variant-numeric: tabular-nums`

---

## Border Radius & Card Styling
- **Hero, Section & Modal Cards:** `24px` (`rounded-3xl`), `1px` solid border (`#E2E8F0` light / `#1E293B` dark), clean flat elevation on canvas (shadows reserved for modals, popovers, and toasts)
- **Task & List Cards:** `16px` (`rounded-2xl`), `1px` solid hairline border
- **Buttons, Inputs & Tab Segments:** `12px` (`rounded-xl`), comfortable `40–44px` minimum mobile touch target
- **Small Checkboxes & Steppers:** `8px` (`rounded-lg`)
- **Progress Bars & Dots:** `9999px` (`rounded-full`)
- **App Icon Mask:** `112px` corner radius on a `512 × 512` square canvas

---

## Iconography & Built-in Graphics
- **UI Icons:** `lucide-react` clean outline icons (`strokeWidth: 2` default, rounded joins/caps)
- **App Icon Motif:** Rounded emerald-teal gradient square containing a compass progress arc, rising warm-gold sun dot, and crisp white checkmark
- **Built-in Avatars:** 24 vector SVG avatars (animals, nature symbols, character silhouettes, and initials) requiring zero image generation
- **Achievement Emblems:** 19 unlockable rarity badges styled with crisp vector outlines and accent tinting

---

## Light & Dark Mode Appearance
- **Light Mode (Default for launch pack screenshots):** Airy `#F7F8FA` canvas with pure `#FFFFFF` cards, sharp dark slate typography (`#0F172A`), calm emerald-teal accents (`#0F766E`), and restrained warm amber XP highlights (`#B45309`).
- **Dark Mode:** Deep GitHub-inspired `#0D1117` canvas with `#161B22` elevated cards, subtle `#1E293B` borders, crisp off-white text (`#F1F5F9`), and luminous teal-400/amber-400 highlights. Both modes are supported alongside automatic system detection.

---

## Motion Signature
- **Fade-Up Entrance:** `200ms cubic-bezier(0.16, 1, 0.3, 1)` (`translateY(8px) → 0`)
- **Pop Feedback (Toasts & Celebrations):** `240ms cubic-bezier(0.16, 1, 0.3, 1)` (`scale(0.92) → 1.03 → 1`)
- Respects both OS `prefers-reduced-motion` and the in-app *Reduce celebratory animations* toggle.

---

## Exported Brand Files
- `logo.svg` / `logo-mark-transparent.svg` — Vector app icon & transparent mark
- `logo-wordmark-light.svg` / `logo-wordmark-dark.svg` — Horizontal logo lockups on transparent backgrounds
- `logo.png` (also at `../screenshots/logo.png`) — High-resolution transparent PNG app icon mark
- `logo-wordmark-light.png` / `logo-wordmark-dark.png` — High-resolution transparent PNG wordmarks
- `app-icon-512.png`, `app-icon-192.png`, `apple-touch-icon.png` — Exact PWA icons from `/public/`

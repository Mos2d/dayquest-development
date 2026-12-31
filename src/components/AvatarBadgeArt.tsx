import React from 'react';
import {
  Award,
  BookMarked,
  BookOpen,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Coffee,
  Compass,
  Crown,
  Flag,
  Flame,
  Gamepad2,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Layers,
  Library,
  ListChecks,
  MoonStar,
  Mountain,
  Palette,
  Repeat,
  Rocket,
  ShieldCheck,
  ShoppingBasket,
  Sun,
  Tag,
  Target,
  Timer,
  Trees,
  TrendingUp,
  Trophy,
  User,
  Users,
  Utensils,
  Zap,
} from 'lucide-react';
import type { BadgeDefinition } from '../types/dayquest';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Award,
  BookMarked,
  BookOpen,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Coffee,
  Compass,
  Crown,
  Flag,
  Flame,
  Gamepad2,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Layers,
  Library,
  ListChecks,
  MoonStar,
  Mountain,
  Palette,
  Repeat,
  Rocket,
  ShieldCheck,
  ShoppingBasket,
  Sun,
  Tag,
  Target,
  Timer,
  Trees,
  TrendingUp,
  Trophy,
  User,
  Users,
  Utensils,
  Zap,
};

export const CategoryIcon: React.FC<{ name: string; className?: string }> = ({ name, className = 'h-4 w-4' }) => {
  const Icon = ICON_MAP[name] || Tag;
  return <Icon className={className} />;
};

function getInitials(name: string): string {
  const parts = (name || 'DQ').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Built-in illustrated SVG avatar renderer requiring zero paid image storage.
 */
export const UserAvatar: React.FC<{
  avatarId: string;
  color: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ avatarId, color, name, size = 'md', className = '' }) => {
  const sizeClass = {
    xs: 'h-7 w-7 text-[10px]',
    sm: 'h-9 w-9 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-14 w-14 text-lg',
    xl: 'h-20 w-20 text-2xl',
  }[size];

  const renderIllustration = () => {
    switch (avatarId) {
      case 'initials':
        return <span className="font-display font-bold text-white tracking-tight">{getInitials(name)}</span>;
      case 'owl':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <path d="M18 18 L24 26 L40 26 L46 18 L48 44 C48 52 16 52 16 44 Z" fill="#FFFFFF" opacity="0.95" />
            <circle cx="25" cy="34" r="6" fill={color} />
            <circle cx="39" cy="34" r="6" fill={color} />
            <circle cx="25" cy="34" r="2.6" fill="#FFFFFF" />
            <circle cx="39" cy="34" r="2.6" fill="#FFFFFF" />
            <path d="M32 38 L28.5 43 L35.5 43 Z" fill="#F59E0B" />
          </svg>
        );
      case 'fox':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <path d="M14 14 L24 26 L40 26 L50 14 L48 38 L32 52 L16 38 Z" fill="#FFFFFF" opacity="0.95" />
            <path d="M16 38 L32 52 L28 36 Z" fill="#FDE68A" opacity="0.9" />
            <path d="M48 38 L32 52 L36 36 Z" fill="#FDE68A" opacity="0.9" />
            <circle cx="25" cy="35" r="2.5" fill={color} />
            <circle cx="39" cy="35" r="2.5" fill={color} />
            <circle cx="32" cy="44" r="2.8" fill="#1E293B" />
          </svg>
        );
      case 'cat':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <path d="M16 14 L26 26 H38 L48 14 L50 38 C50 48 14 48 14 38 Z" fill="#FFFFFF" opacity="0.95" />
            <circle cx="25" cy="35" r="2.8" fill={color} />
            <circle cx="39" cy="35" r="2.8" fill={color} />
            <path d="M29 41 Q32 44 35 41" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        );
      case 'panda':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <circle cx="20" cy="20" r="7" fill="#1E293B" />
            <circle cx="44" cy="20" r="7" fill="#1E293B" />
            <circle cx="32" cy="35" r="18" fill="#FFFFFF" />
            <ellipse cx="25" cy="34" rx="5" ry="4" fill="#1E293B" transform="rotate(-12 25 34)" />
            <ellipse cx="39" cy="34" rx="5" ry="4" fill="#1E293B" transform="rotate(12 39 34)" />
            <circle cx="25" cy="33.5" r="1.8" fill="#FFFFFF" />
            <circle cx="39" cy="33.5" r="1.8" fill="#FFFFFF" />
            <circle cx="32" cy="40" r="2.5" fill="#1E293B" />
          </svg>
        );
      case 'bear':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <circle cx="20" cy="22" r="7" fill="#FFFFFF" opacity="0.9" />
            <circle cx="44" cy="22" r="7" fill="#FFFFFF" opacity="0.9" />
            <circle cx="32" cy="36" r="17" fill="#FFFFFF" opacity="0.96" />
            <ellipse cx="32" cy="42" rx="7" ry="5.5" fill="#FDE68A" />
            <circle cx="25" cy="33" r="2.5" fill={color} />
            <circle cx="39" cy="33" r="2.5" fill={color} />
            <circle cx="32" cy="40" r="2.6" fill="#1E293B" />
          </svg>
        );
      case 'rabbit':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <ellipse cx="24" cy="20" rx="5" ry="12" fill="#FFFFFF" />
            <ellipse cx="40" cy="20" rx="5" ry="12" fill="#FFFFFF" />
            <circle cx="32" cy="40" r="15" fill="#FFFFFF" />
            <circle cx="26" cy="38" r="2.4" fill={color} />
            <circle cx="38" cy="38" r="2.4" fill={color} />
            <circle cx="32" cy="43" r="2.2" fill="#F472B6" />
          </svg>
        );
      case 'falcon':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <path d="M12 30 Q26 14 52 24 L38 34 L46 46 Q28 48 18 38 Z" fill="#FFFFFF" opacity="0.96" />
            <path d="M40 28 L54 32 L40 37 Z" fill="#FDE68A" />
            <circle cx="36" cy="27" r="2.6" fill={color} />
          </svg>
        );
      case 'dolphin':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <path d="M14 42 Q18 18 46 22 Q54 26 52 34 Q40 36 32 42 L20 50 L22 40 Z" fill="#FFFFFF" />
            <circle cx="42" cy="27" r="2.4" fill={color} />
          </svg>
        );
      case 'deer':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <path d="M22 26 L16 12 M18 18 L12 16 M42 26 L48 12 M46 18 L52 16" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
            <ellipse cx="32" cy="38" rx="14" ry="15" fill="#FFFFFF" />
            <circle cx="27" cy="36" r="2.4" fill={color} />
            <circle cx="37" cy="36" r="2.4" fill={color} />
            <circle cx="32" cy="44" r="2.8" fill="#1E293B" />
          </svg>
        );
      case 'penguin':
        return (
          <svg viewBox="0 0 64 64" className="h-[74%] w-[74%]" aria-hidden="true">
            <ellipse cx="32" cy="36" rx="16" ry="19" fill="#1E293B" />
            <ellipse cx="32" cy="40" rx="11" ry="14" fill="#FFFFFF" />
            <circle cx="26" cy="29" r="2.4" fill="#FFFFFF" />
            <circle cx="38" cy="29" r="2.4" fill="#FFFFFF" />
            <path d="M28 34 L36 34 L32 39 Z" fill="#F59E0B" />
          </svg>
        );
      case 'crescent':
        return <MoonStar className="h-[58%] w-[58%] text-white" />;
      case 'mountain':
        return <Mountain className="h-[58%] w-[58%] text-white" />;
      case 'pine':
        return <Trees className="h-[58%] w-[58%] text-white" />;
      case 'compass':
        return <Compass className="h-[58%] w-[58%] text-white" />;
      case 'sun':
        return <Sun className="h-[58%] w-[58%] text-amber-200" />;
      case 'lotus':
        return (
          <svg viewBox="0 0 64 64" className="h-[70%] w-[70%]" aria-hidden="true">
            <path d="M32 14 Q42 28 32 46 Q22 28 32 14 Z" fill="#FFFFFF" />
            <path d="M32 46 Q16 40 16 26 Q28 28 32 46 Z" fill="#FFFFFF" opacity="0.82" />
            <path d="M32 46 Q48 40 48 26 Q36 28 32 46 Z" fill="#FFFFFF" opacity="0.82" />
          </svg>
        );
      case 'scholar':
        return <GraduationCap className="h-[56%] w-[56%] text-white" />;
      case 'chef':
        return <Utensils className="h-[52%] w-[52%] text-white" />;
      case 'reader':
        return <BookOpen className="h-[54%] w-[54%] text-white" />;
      case 'astronaut':
        return <Rocket className="h-[54%] w-[54%] text-white" />;
      case 'artist':
        return <Palette className="h-[54%] w-[54%] text-white" />;
      case 'runner':
        return <Zap className="h-[54%] w-[54%] text-amber-200" />;
      case 'explorer':
        return <Compass className="h-[56%] w-[56%] text-white" />;
      default:
        return <span className="font-display font-bold text-white tracking-tight">{getInitials(name)}</span>;
    }
  };

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl shadow-xs select-none ${sizeClass} ${className}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {renderIllustration()}
    </div>
  );
};

export const BadgeEmblem: React.FC<{
  badge: BadgeDefinition;
  unlocked: boolean;
  size?: 'sm' | 'md' | 'lg';
}> = ({ badge, unlocked, size = 'md' }) => {
  const Icon = ICON_MAP[badge.icon] || Award;
  const dims = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  const iconDims = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-2xl border transition-transform ${dims} ${
        unlocked
          ? 'border-transparent text-white shadow-sm'
          : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
      }`}
      style={
        unlocked
          ? {
              background: `linear-gradient(135deg, ${badge.accentColor}, ${badge.accentColor}dd)`,
            }
          : undefined
      }
      aria-hidden="true"
    >
      <Icon className={iconDims} />
    </div>
  );
};

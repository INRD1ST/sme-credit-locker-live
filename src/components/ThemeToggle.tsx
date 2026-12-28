import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';
import { cn } from './ui';

export function ThemeToggle({
  surface = 'light',
  showLabel = false,
  className,
}: {
  surface?: 'light' | 'dark';
  showLabel?: boolean;
  className?: string;
}) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to Institutional Light Mode' : 'Switch to Obsidian × BOM Dark Mode'}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border transition focus-visible:outline-none',
        showLabel ? 'h-9 px-3 text-[11px] font-bold' : 'h-10 w-10',
        surface === 'dark'
          ? 'border-white/15 bg-white/[0.07] text-slate-100 hover:border-violet-400/40 hover:bg-white/[0.12]'
          : 'border-slate-200 bg-white text-slate-600 shadow-sm hover:border-violet-300 hover:text-navy-900',
        className,
      )}
    >
      {isDark ? (
        <Sun className="h-[17px] w-[17px] text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-[17px] w-[17px] text-violet-600" aria-hidden="true" />
      )}
      {showLabel && <span>{isDark ? 'Light' : 'Dark'}</span>}
    </button>
  );
}

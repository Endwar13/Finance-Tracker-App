import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTheme } from '../context/ThemeContext.jsx';

export default function ThemeToggle({ showLabel = false, className = '' }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Light Mode' : 'Dark Mode';
  const ariaLabel = isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={ariaLabel}
      aria-pressed={isDark}
      title={ariaLabel}
      data-testid="theme-toggle"
      className={`btn btn-ghost btn-sm border border-base-300 bg-base-100 hover:bg-base-200 text-base-content gap-1.5 whitespace-nowrap shrink-0 ${
        showLabel ? 'px-3' : 'px-2.5'
      } ${className}`}
    >
      <span className="relative w-4 h-4 flex items-center justify-center">
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="sun-icon"
              initial={{ opacity: 0, rotate: -45, scale: 0.75 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 45, scale: 0.75 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center text-amber-400"
            >
              <Sun className="w-4 h-4" />
            </motion.span>
          ) : (
            <motion.span
              key="moon-icon"
              initial={{ opacity: 0, rotate: 45, scale: 0.75 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: -45, scale: 0.75 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center text-slate-600"
            >
              <Moon className="w-4 h-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      {showLabel ? (
        <span className="text-xs font-medium">{label}</span>
      ) : (
        <span className="hidden md:inline text-xs font-medium">{label}</span>
      )}
    </button>
  );
}

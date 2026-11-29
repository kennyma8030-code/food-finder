import { themeLabel, type Theme } from "../lib/theme";

interface Props {
  theme: Theme;
  onFlip: () => void;
}

/** The switch between night and day. It shows what it will turn the page
 *  to, a sun at night and a moon by day, and says so in words for a screen
 *  reader and as a tooltip. Every screen that has one shares the one theme. */
export function ThemeButton({ theme, onFlip }: Props) {
  const label = themeLabel(theme);
  return (
    <button type="button" className="ghost theme-flip" aria-label={label} title={label} onClick={onFlip}>
      <svg
        aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      >
        {theme === "night" ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        )}
      </svg>
    </button>
  );
}

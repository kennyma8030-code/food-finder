import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { applyTheme, browserStore, loadTheme, otherTheme, saveTheme, type Theme } from "../lib/theme";

/** The theme, and a way to flip it. The script in index.html has already put
 *  the kept one on the page before the first paint; this keeps <html>, the
 *  storage and the React tree agreeing after every flip. Applied in a layout
 *  effect, so the map (which reads the tokens off <html> when its theme prop
 *  changes) always reads the new palette. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => loadTheme(browserStore()));
  // Only a flip is kept: a first visit's night is the default, not a choice,
  // and writing it would pin the reader to it if the default ever changed.
  const flipped = useRef(false);
  useLayoutEffect(() => {
    applyTheme(theme);
    if (flipped.current) saveTheme(browserStore(), theme);
  }, [theme]);
  const flip = useCallback(() => {
    flipped.current = true;
    setTheme(otherTheme);
  }, []);
  return [theme, flip];
}

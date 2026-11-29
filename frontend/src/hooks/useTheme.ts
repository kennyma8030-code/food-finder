import { useCallback, useLayoutEffect, useState } from "react";
import { applyTheme, browserStore, loadTheme, otherTheme, saveTheme, type Theme } from "../lib/theme";

/** The theme, and a way to flip it. main.tsx has already put the kept one on
 *  the page before the first paint; this keeps <html>, the storage and the
 *  React tree agreeing after every flip. Applied in a layout effect, so the
 *  map (which reads the tokens off <html> when its theme prop changes)
 *  always reads the new palette. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => loadTheme(browserStore()));
  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);
  const flip = useCallback(() => {
    setTheme((t) => {
      const next = otherTheme(t);
      saveTheme(browserStore(), next);
      return next;
    });
  }, []);
  return [theme, flip];
}

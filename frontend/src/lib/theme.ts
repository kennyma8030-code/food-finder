// Night or day: which palette the whole app, map included, is drawn in.
// The choice is the reader's and outlives a reload, so it is kept in the
// browser's storage; a browser that will not keep it (a private window,
// blocked storage) gets night every time rather than an error. Pure apart
// from the storage it is handed, so it can be tested (frontend/tests).

export type Theme = "night" | "day";

export const THEME_KEY = "theme";
export const DEFAULT_THEME: Theme = "night";

/** The part of Storage this reads and writes, so a test can hand it a Map. */
export interface ThemeStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The theme kept in `store`, or night when there is none, it is not one of
 *  the two, or the store cannot be read at all. */
export function loadTheme(store: ThemeStore | null | undefined): Theme {
  try {
    const kept = store?.getItem(THEME_KEY);
    return kept === "day" || kept === "night" ? kept : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Keeps the choice where it can; where it cannot, it lasts until the page closes. */
export function saveTheme(store: ThemeStore | null | undefined, theme: Theme): void {
  try {
    store?.setItem(THEME_KEY, theme);
  } catch {
    // Storage that refuses a write is not worth an error the reader would see.
  }
}

export const otherTheme = (theme: Theme): Theme => (theme === "night" ? "day" : "night");

/** What the switch says it will do, which is also its accessible name. */
export const themeLabel = (theme: Theme): string =>
  theme === "night" ? "Switch everything to day" : "Switch everything to night";

/** The browser's storage, or null where even asking for it throws. */
export function browserStore(): ThemeStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Puts the theme on <html>, where every token is defined (styles/tokens.css),
 *  and gives the browser's own chrome (the address bar on a phone) the
 *  theme's ground, read back from the tokens as the map's colours are. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const ground = getComputedStyle(root).getPropertyValue("--ground").trim();
  if (ground) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ground);
}

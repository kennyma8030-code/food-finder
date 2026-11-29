import { useEffect, useState, useSyncExternalStore } from "react";
import { signInTrip } from "../api/client";
import { LOADING_CAP_MS, loadingVerdict, type RouteKind, type Sources } from "../lib/loading";

// How long the fade takes; the same number is in index.html's style. If the
// transition never ends (a hidden tab does not run them) the element goes anyway.
const FADE_MS = 300;

// Once down it stays down: nothing below ever puts it back.
let lifted = false;

/** Fades the loading screen out and takes it from the page, so that it cannot
 *  hold focus or catch a click, and gives the app back to assistive tech. */
function lift(): void {
  if (lifted) return;
  lifted = true;
  // Shut from the first paint (index.html) so the app was not read out under the screen.
  document.getElementById("root")?.removeAttribute("inert");
  const el = document.getElementById("loading");
  if (!el) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.remove();
    return;
  }
  el.classList.add("lifting");
  window.setTimeout(() => el.remove(), FADE_MS + 100);
}

/**
 * Owns the loading screen that index.html puts up before any script has
 * run. Returns whether it has lifted, which is when the page behind it may
 * start reading ahead. The rule is in lib/loading.ts; this only supplies its
 * inputs: the clock, the sign-in trip, and which sources have settled.
 */
export function useLoadingScreen(route: RouteKind, settled: Sources): boolean {
  const signingIn = useSyncExternalStore(signInTrip.subscribe, signInTrip.leaving);
  const [elapsed, setElapsed] = useState(() => performance.now());
  const [done, setDone] = useState(lifted);

  // From here the app owns the screen; the fallback in index.html stands down.
  useEffect(() => {
    document.getElementById("loading")?.setAttribute("data-live", "");
  }, []);

  // The cap is a moment on the page's clock, not a delay from now.
  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(
      () => setElapsed(Math.max(performance.now(), LOADING_CAP_MS)),
      Math.max(0, LOADING_CAP_MS - performance.now()),
    );
    return () => window.clearTimeout(t);
  }, [done]);

  const verdict = loadingVerdict({ route, settled, elapsed, signingIn });
  useEffect(() => {
    if (verdict !== "lift") return;
    lift();
    setDone(true);
  }, [verdict]);

  return done;
}

// When the loading screen in index.html comes down. Pure, so the rule can be
// tested without a browser (frontend/tests); hooks/useLoadingScreen.ts feeds
// it and does the lifting.

/** The longest the screen stays up, counted from the start of the page
 *  (performance.now()), so time spent downloading the bundle is spent too.
 *  A source that is slow must not keep a visitor from the page. */
export const LOADING_CAP_MS = 4000;

/** Where the visit opened: the landing page, or anything else (a city, a
 *  restaurant, a search) which draws its own loading states. */
export type RouteKind = "home" | "other";

/** Whether each request behind the landing page's title has settled, one way
 *  or the other: the wall's three reads, the city list, and the map's pins. */
export interface Sources {
  wall: boolean;
  cities: boolean;
  pins: boolean;
}

export interface LoadingInput {
  route: RouteKind;
  settled: Sources;
  /** performance.now(): milliseconds since the page started. */
  elapsed: number;
  /** The API client has left for the sign-in route and its requests wait. */
  signingIn: boolean;
}

/**
 * "show" while the screen should stay up, "lift" when it may go.
 *
 * A trip to sign in outranks everything, the cap included: the page is about
 * to be replaced, and lifting onto an empty one for the moment before it is
 * would only show a flash. If the trip comes back failed `signingIn` goes
 * false and the rest of the rule applies, so the error underneath is seen.
 * Failed sources count as settled; nothing here looks at whether they worked.
 */
export function loadingVerdict(i: LoadingInput): "show" | "lift" {
  if (i.signingIn) return "show";
  if (i.route === "other") return "lift";
  if (i.elapsed >= LOADING_CAP_MS) return "lift";
  return i.settled.wall && i.settled.cities && i.settled.pins ? "lift" : "show";
}

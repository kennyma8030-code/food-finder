/**
 * What the page does when the API says "sign in".
 *
 * The site can be closed to an allow-list (app/auth.py). A page load is
 * then redirected to Google by the server, but a fetch cannot be: it gets
 * 401 with `{error: "sign in", login: "/auth/login"}` instead, when a session
 * runs out under an open tab. The page answers by going to the sign-in
 * route itself, naming where it was so it comes back to the same view.
 *
 * With the gate off, which is local work behind Vite, no response looks
 * like this and nothing here runs.
 */

const LOGIN = "/auth/login";
const MARK = "nyceats.signin";
// If the API still says "sign in" this soon after the page went to sign in,
// the sign-in did not hold (a blocked cookie, say), and going again would
// spin between here and Google for as long as the tab is open.
const QUIET_MS = 30_000;

export const SIGN_IN_STUCK = "You need to sign in, and signing in did not hold. Open /auth/login to try again.";

/** Is this the gate's refusal, and not some route's own 401? */
export function isSignInRefusal(status: number, body: unknown): boolean {
  return status === 401 && typeof body === "object" && body !== null && (body as { error?: unknown }).error === "sign in";
}

/** The sign-in link that returns to `here`. The path the server named is
 *  used only if it is a path on this site. */
export function signInUrl(body: unknown, here: { pathname: string; search: string }): string {
  const named = (body as { login?: unknown } | null)?.login;
  const login = typeof named === "string" && /^\/[^/\\]/.test(named) ? named : LOGIN;
  return `${login}?next=${encodeURIComponent(here.pathname + here.search)}`;
}

export interface SignInEnv {
  now: number;
  here: { pathname: string; search: string };
  /** sessionStorage, or null where there is none; it may throw when blocked. */
  store: Pick<Storage, "getItem" | "setItem"> | null;
  go: (url: string) => void;
}

/** Go and sign in, once. False when the page was just there and is back at
 *  the same refusal, so the caller shows an error instead of looping. */
export function sendToSignIn(body: unknown, env: SignInEnv): boolean {
  let last = 0;
  try {
    last = Number(env.store?.getItem(MARK)) || 0;
  } catch {
    /* storage is blocked: the trip is still made, once per page load */
  }
  if (env.now - last < QUIET_MS) return false;
  try {
    env.store?.setItem(MARK, String(env.now));
  } catch {
    /* as above */
  }
  env.go(signInUrl(body, env.here));
  return true;
}

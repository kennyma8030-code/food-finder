// The API saying "sign in" sends the page to the sign-in route once, and
// not round and round. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSignInRefusal, sendToSignIn, signInUrl, type SignInEnv } from "../src/lib/signin.ts";

const refusal = { error: "sign in", login: "/auth/login" };
const here = { pathname: "/", search: "?subreddit=FoodNYC&place=katzs delicatessen" };

function env(now: number, kept = new Map<string, string>(), store?: SignInEnv["store"]) {
  const went: string[] = [];
  const memory = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  };
  const e: SignInEnv = { now, here, store: store === undefined ? memory : store, go: (url) => void went.push(url) };
  return { went, kept, e };
}

test("only the gate's own 401 counts as a refusal to sign in", () => {
  assert.equal(isSignInRefusal(401, refusal), true);
  assert.equal(isSignInRefusal(401, { detail: "bad or missing X-Admin-Token" }), false);
  assert.equal(isSignInRefusal(401, null), false);
  assert.equal(isSignInRefusal(401, "sign in"), false);
  assert.equal(isSignInRefusal(403, refusal), false);
  assert.equal(isSignInRefusal(200, refusal), false);
});

test("the sign-in link comes back to the view that was open", () => {
  assert.equal(signInUrl(refusal, here), "/auth/login?next=%2F%3Fsubreddit%3DFoodNYC%26place%3Dkatzs%20delicatessen");
  assert.equal(signInUrl(refusal, { pathname: "/", search: "" }), "/auth/login?next=%2F");
});

test("a login path that is not on this site is not followed", () => {
  for (const login of ["//evil.com", "https://evil.com/auth/login", "/\\evil.com", "", 7, undefined]) {
    assert.equal(signInUrl({ error: "sign in", login }, { pathname: "/", search: "" }), "/auth/login?next=%2F");
  }
});

test("the page goes to sign in once, and not again while that is fresh", () => {
  const first = env(1_000_000);
  assert.equal(sendToSignIn(refusal, first.e), true);
  assert.deepEqual(first.went, [signInUrl(refusal, here)]);
  // Back from Google two seconds later and still refused: stop.
  const back = env(1_002_000, first.kept);
  assert.equal(sendToSignIn(refusal, back.e), false);
  assert.deepEqual(back.went, []);
  // A session that runs out later in the same tab signs in again.
  const later = env(1_000_000 + 8 * 86_400_000, first.kept);
  assert.equal(sendToSignIn(refusal, later.e), true);
  assert.equal(later.went.length, 1);
});

test("blocked or missing storage does not stop the first trip", () => {
  const blocked = env(5_000_000, undefined, {
    getItem: () => { throw new Error("denied"); },
    setItem: () => { throw new Error("denied"); },
  });
  assert.equal(sendToSignIn(refusal, blocked.e), true);
  assert.equal(blocked.went.length, 1);
  const none = env(5_000_000, undefined, null);
  assert.equal(sendToSignIn(refusal, none.e), true);
});

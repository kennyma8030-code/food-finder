// When the loading screen comes down, without a browser. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOADING_CAP_MS, loadingVerdict, type LoadingInput } from "../src/lib/loading.ts";

const none = { wall: false, cities: false, pins: false };
const all = { wall: true, cities: true, pins: true };
const at = (o: Partial<LoadingInput>): LoadingInput => ({ route: "home", settled: none, elapsed: 500, signingIn: false, ...o });

test("the landing page holds until every source has settled", () => {
  assert.equal(loadingVerdict(at({})), "show");
  assert.equal(loadingVerdict(at({ settled: { ...all, pins: false } })), "show");
  assert.equal(loadingVerdict(at({ settled: { ...all, wall: false } })), "show");
  assert.equal(loadingVerdict(at({ settled: { ...all, cities: false } })), "show");
  assert.equal(loadingVerdict(at({ settled: all })), "lift");
});

test("the cap lifts it whatever is still out", () => {
  assert.equal(loadingVerdict(at({ elapsed: LOADING_CAP_MS - 1 })), "show");
  assert.equal(loadingVerdict(at({ elapsed: LOADING_CAP_MS })), "lift");
  // A bundle that took longer than the cap to arrive has used it up.
  assert.equal(loadingVerdict(at({ elapsed: LOADING_CAP_MS + 2500 })), "lift");
});

test("any other route lifts as soon as the app is there", () => {
  assert.equal(loadingVerdict(at({ route: "other" })), "lift");
});

test("a trip to sign in keeps it up past the cap, on any route", () => {
  assert.equal(loadingVerdict(at({ elapsed: 60_000, signingIn: true })), "show");
  assert.equal(loadingVerdict(at({ settled: all, signingIn: true })), "show");
  assert.equal(loadingVerdict(at({ route: "other", signingIn: true })), "show");
});

test("a trip that came back failed lets it lift so the error shows", () => {
  const during = at({ elapsed: 25_000, signingIn: true });
  assert.equal(loadingVerdict(during), "show");
  assert.equal(loadingVerdict({ ...during, signingIn: false }), "lift");
});

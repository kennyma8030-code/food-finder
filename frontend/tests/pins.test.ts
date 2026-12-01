// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { openBox, pinBudget, pinRoom, poolToDraw, type Box, type PoolState, type Spot } from "../src/lib/pins.ts";

const WINDOW: Box = { left: 0, top: 0, right: 1000, bottom: 800 };

const AREA = [[1, "b", "B", 40.7, -74]];
const LIST = "FoodNYC|top|365|||";
const HERE = `${LIST}|-74,40.6,-73.9,40.8|0`;
const THERE = `${LIST}|-74.1,40.6,-74,40.8|0`;
const pool = (s: Partial<PoolState<typeof AREA>>) =>
  poolToDraw({ places: AREA, failed: false, loading: false, asked: HERE, rows: HERE, current: HERE, city: "FoodNYC", ...s });

test("a list's places number the pins only against the rows they were asked for beside", () => {
  // The same ask: the area's places, numbered within the area as its rows are.
  assert.deepEqual(pool({}), { pool: AREA, numbered: true });
  // An area's places never number the whole city's rows, nor another area's.
  assert.equal(pool({ rows: `${LIST}||0`, current: `${LIST}||0`, loading: true }).numbered, false);
  assert.equal(pool({ rows: THERE, current: THERE, loading: true }).numbered, false);
});

test("a pan, sort or filter keeps the last places on the map until the next ones land", () => {
  // The rows of the new area came first; its places are on their way: the
  // last area's places stay drawn, unnumbered, instead of a page of pins.
  assert.deepEqual(pool({ rows: THERE, current: THERE, loading: true }), { pool: AREA, numbered: false });
  // The new places came first and the rows are late: drawn, unnumbered.
  assert.deepEqual(pool({ asked: THERE, rows: HERE, current: THERE }), { pool: AREA, numbered: false });
  // Both still the last list's while the next loads: numbered against each other.
  assert.deepEqual(pool({ current: THERE, loading: true }), { pool: AREA, numbered: true });
});

test("a failed ask, another city's places, or places nothing is coming to replace are not drawn", () => {
  assert.equal(pool({ failed: true }).pool, null);
  assert.equal(pool({ places: null }).pool, null);
  assert.equal(pool({ asked: "FoodLosAngeles|top|365|||||0", rows: THERE, current: THERE, loading: true }).pool, null);
  assert.equal(pool({ rows: THERE, current: THERE, loading: false }).pool, null, "the old list's, with no new answer coming");
});
const at = (x: number, y: number): Spot => ({ x, y });

test("the open part of the map is all of it but what a panel covers", () => {
  // A desk: the list on the left, margins on the other three sides.
  assert.deepEqual(openBox(1440, 900, { top: 48, right: 64, bottom: 48, left: 646 }), { left: 630, top: 0, right: 1440, bottom: 900 });
  // A phone: the sheet over the bottom.
  assert.deepEqual(openBox(390, 844, { top: 56, right: 28, bottom: 539, left: 28 }), { left: 0, top: 0, right: 390, bottom: 321 });
});

test("a bigger view has room for more pins, between a floor and a ceiling", () => {
  const small = pinBudget({ left: 0, top: 0, right: 390, bottom: 321 });
  const desk = pinBudget({ left: 630, top: 0, right: 1440, bottom: 900 });
  const wall = pinBudget({ left: 0, top: 0, right: 5000, bottom: 3000 });
  assert.ok(small >= 12 && small < desk && desk < wall);
  assert.equal(pinBudget({ left: 0, top: 0, right: 0, bottom: 0 }), 12);
  assert.equal(wall, pinBudget({ left: 0, top: 0, right: 9000, bottom: 9000 }));
});

test("of two places on one spot the better is the pin and the other is not drawn over it", () => {
  const got = pinRoom([at(500, 400), at(504, 402), at(700, 400)], WINDOW, 60);
  assert.deepEqual(got.whole, [0, 2]);
  // Right under the first pin: not even a small one.
  assert.deepEqual(got.small, []);
});

test("a place beside a pin, clear of its body, is drawn small", () => {
  const got = pinRoom([at(500, 400), at(522, 400)], WINDOW, 60);
  assert.deepEqual(got, { whole: [0], small: [1] });
  // And two of those on one spot are one small pin.
  assert.deepEqual(pinRoom([at(500, 400), at(522, 400), at(523, 402)], WINDOW, 60).small, [1]);
});

test("only what is in view is drawn, and it is the best of it", () => {
  const spots = [at(-200, 400), at(100, 100), at(300, 100), at(500, 100), at(2000, 100)];
  assert.deepEqual(pinRoom(spots, WINDOW, 60), { whole: [1, 2, 3], small: [] });
  // Room for two: the third becomes a small pin, and small ones run out too.
  assert.deepEqual(pinRoom(spots, WINDOW, 2).whole, [1, 2]);
  assert.deepEqual(pinRoom(spots, WINDOW, 2).small, [3]);
});

test("which of two neighbours has the pin does not turn on what is in view", () => {
  // The better one is just off the left edge: its neighbour does not take
  // the pin, or the two would swap as the map is dragged.
  const spots = [at(-5, 400), at(10, 400)];
  assert.deepEqual(pinRoom(spots, WINDOW, 60).whole, []);
  assert.deepEqual(pinRoom(spots.map((s) => at(s.x + 50, s.y)), WINDOW, 60).whole, [0]);
});

test("the open place is drawn whole wherever it is and whatever is beside it", () => {
  const spots = [at(500, 400), at(504, 402), at(-300, 100)];
  assert.deepEqual(pinRoom(spots, WINDOW, 60, 1).whole, [1]);
  assert.deepEqual(pinRoom(spots, WINDOW, 60, 2).whole, [2, 0]);
  // And costs the view none of its room.
  assert.deepEqual(pinRoom([at(100, 100), at(300, 100), at(500, 100)], WINDOW, 2, 2).whole, [2, 0, 1]);
});

test("a list of thousands is thinned to what the view holds", () => {
  // Three thousand places heaped on a few streets, as a city's list is.
  const spots: Spot[] = [];
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 3000; i++) spots.push(at(400 + next() * 200, 300 + next() * 200));
  const got = pinRoom(spots, WINDOW, 60);
  assert.ok(got.whole.length >= 20 && got.whole.length <= 60);
  assert.ok(got.small.length <= 180);
  assert.equal(new Set([...got.whole, ...got.small]).size, got.whole.length + got.small.length);
  for (const a of got.whole) {
    for (const b of got.whole) {
      if (a !== b) assert.ok(Math.abs(spots[a].x - spots[b].x) >= 24 || Math.abs(spots[a].y - spots[b].y) >= 24);
    }
  }
});

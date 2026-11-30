// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchingPool, openBox, pinBudget, pinRoom, type Box, type Spot } from "../src/lib/pins.ts";

const WINDOW: Box = { left: 0, top: 0, right: 1000, bottom: 800 };

test("a list's places number the pins only against the rows they were asked for beside", () => {
  const area = [[1, "b", "B", 40.7, -74]];
  const city = "FoodNYC|top|365|||";
  // The same ask: the area's places, numbered within the area as its rows are.
  assert.equal(matchingPool(area, false, `${city}|-74,40.6,-73.9,40.8|0`, `${city}|-74,40.6,-73.9,40.8|0`), area);
  // The reader panned: the rows answer the new area before its places do, or
  // the other way round. Neither numbers the other; the rows are pinned.
  assert.equal(matchingPool(area, false, `${city}|-74,40.6,-73.9,40.8|0`, `${city}|-74.1,40.6,-74,40.8|0`), null);
  assert.equal(matchingPool(area, false, `${city}|-74,40.6,-73.9,40.8|0`, `${city}||0`), null, "an area's places never number the whole city's rows");
  // No rows, a failed ask, or nothing yet: no places.
  assert.equal(matchingPool(area, false, `${city}||0`, null), null);
  assert.equal(matchingPool(area, true, `${city}||0`, `${city}||0`), null);
  assert.equal(matchingPool(null, false, `${city}||0`, `${city}||0`), null);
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
  assert.deepEqual(pinRoom([at(500, 400), at(522, 400), at(524, 402)], WINDOW, 60).small, [1]);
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
      if (a !== b) assert.ok(Math.abs(spots[a].x - spots[b].x) >= 30 || Math.abs(spots[a].y - spots[b].y) >= 32);
    }
  }
});

// The list kept to the part of the map the reader has zoomed in on: when it
// turns on and off, what area it covers past the panels, and which camera
// moves count. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARD, MARGIN, SHEET, SHEET_PEEK, mapCover } from "../src/lib/layout.ts";
import {
  INPUT_MS, ZONE_SETTLE_MS, ZONE_ZOOM, boxParam, cleanBox, moveWatch, visibleRect, zoneFor, zoneTarget, type Clock, type MapLook,
} from "../src/lib/zone.ts";

const BOX = { west: -74.02, south: 40.7, east: -73.95, north: 40.76 };
const look = (zoom: number, base: number | null = 11.5, box = BOX): MapLook => ({ zoom, base, center: [-73.98, 40.73], box });

test("the list stays the whole city at the default view and out from it", () => {
  assert.equal(zoneFor("FoodNYC", look(11.5)), null);
  assert.equal(zoneFor("FoodNYC", look(10)), null);
  assert.equal(zoneFor("FoodNYC", look(11.5 + ZONE_ZOOM - 0.01)), null, "roughly the default view still counts as it");
});

test("zoomed in past the default view, the list is kept to what the reader sees", () => {
  const z = zoneFor("FoodNYC", look(12.4));
  assert.deepEqual(z, { city: "FoodNYC", box: BOX, center: [-73.98, 40.73], zoom: 12.4 });
  // And it follows them while they stay in: another settled look is another box.
  const moved = zoneFor("FoodNYC", look(13, 11.5, { west: -74, south: 40.71, east: -73.97, north: 40.73 }));
  assert.deepEqual(moved?.box, { west: -74, south: 40.71, east: -73.97, north: 40.73 });
});

test("zooming back out to the default view gives the whole city back", () => {
  assert.ok(zoneFor("FoodNYC", look(12.4)));
  assert.equal(zoneFor("FoodNYC", look(11.6)), null);
});

test("no zone before the map has shown the city's default view, or with nothing visible", () => {
  assert.equal(zoneFor("FoodNYC", look(15, null)), null);
  assert.equal(zoneFor("FoodNYC", { ...look(15), box: null }), null);
});

test("a box is rounded to about a metre and held to one copy of the world", () => {
  assert.deepEqual(cleanBox({ west: -74.0123456, south: 40.7000049, east: -73.9500051, north: 40.76 }),
    { west: -74.01235, south: 40.7, east: -73.95001, north: 40.76 });
  assert.deepEqual(cleanBox({ west: -190, south: -95, east: 190, north: 95 }), { west: -180, south: -90, east: 180, north: 90 });
  assert.equal(cleanBox({ west: 170, south: 40, east: -170, north: 41 }), null, "across the antimeridian is never sent");
  assert.equal(cleanBox({ west: Number.NaN, south: 40, east: -73, north: 41 }), null);
  assert.equal(boxParam(BOX), "-74.02,40.7,-73.95,40.76");
});

test("the area is the map past the list: on a desk the panel's width is left out", () => {
  const cover = mapCover(1440, 900, false);
  assert.deepEqual(cover, { top: 0, right: 0, bottom: 0, left: MARGIN + BOARD });
  assert.deepEqual(visibleRect(1440, 900, cover), { x0: MARGIN + BOARD, y0: 0, x1: 1440, y1: 900 });
});

test("on a phone the sheet over the bottom is left out, folded or not", () => {
  const open = mapCover(390, 844, false);
  assert.deepEqual(open, { top: 0, right: 0, bottom: Math.round(844 * SHEET) + 8, left: 0 });
  assert.equal(mapCover(390, 844, true).bottom, SHEET_PEEK + 8);
  assert.deepEqual(visibleRect(390, 844, open), { x0: 0, y0: 0, x1: 390, y1: 844 - open.bottom });
});

test("no area when the panels leave almost none of the map", () => {
  assert.equal(visibleRect(640, 900, { top: 0, right: 0, bottom: 0, left: 614 }), null);
  assert.equal(visibleRect(390, 100, { top: 0, right: 0, bottom: 80, left: 0 }), null);
});

test("inside a zone the camera is the reader's, named once so the map never refits under them", () => {
  const z = zoneFor("FoodNYC", look(12.4))!;
  assert.deepEqual(zoneTarget("FoodNYC", z, true), { id: "zone|FoodNYC", center: [-73.98, 40.73], zoom: 12.4 });
  const panned = { ...z, center: [-73.9, 40.7] as [number, number] };
  assert.equal(zoneTarget("FoodNYC", panned, true)?.id, zoneTarget("FoodNYC", z, true)?.id);
  // Given up, while the area's rows are still the ones on screen: held, same name, nowhere to go.
  assert.deepEqual(zoneTarget("FoodNYC", null, true), { id: "zone|FoodNYC" });
  // No zone and the city's rows: the list frames the map as it always has.
  assert.equal(zoneTarget("FoodNYC", null, false), null);
  // Another city's zone is not this one's.
  assert.equal(zoneTarget("chicagofood", z, false), null);
});

/** A clock the test runs by hand. */
function fakeClock() {
  let now = 0;
  let next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  const clock: Clock = {
    now: () => now,
    set: (fn, ms) => {
      const id = next++;
      due.set(id, { at: now + ms, fn });
      return id;
    },
    clear: (h) => void due.delete(h as number),
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...due].sort((a, b) => a[1].at - b[1].at)) {
      if (t.at <= now) {
        due.delete(id);
        t.fn();
      }
    }
  };
  return { clock, advance };
}

function watched() {
  const { clock, advance } = fakeClock();
  let looks = 0;
  const w = moveWatch(() => void looks++, ZONE_SETTLE_MS, clock);
  return { w, advance, looks: () => looks };
}

test("the app's own moves never count: flying to a city, a restaurant, a fitted list", () => {
  const { w, advance, looks } = watched();
  w.start(false);
  w.move(false);
  w.end(false);
  advance(5000);
  assert.equal(looks(), 0);
});

test("a reader's move counts once it has settled, not on every frame", () => {
  const { w, advance, looks } = watched();
  w.start(true);
  for (let i = 0; i < 30; i++) w.move(true);
  advance(1000);
  assert.equal(looks(), 0, "nothing while the move is under way");
  w.end(true);
  advance(ZONE_SETTLE_MS - 1);
  assert.equal(looks(), 0);
  advance(1);
  assert.equal(looks(), 1);
});

test("moving again before the map settles waits for the second move to end", () => {
  const { w, advance, looks } = watched();
  w.start(true);
  w.end(true);
  advance(ZONE_SETTLE_MS / 2);
  w.start(true);
  advance(ZONE_SETTLE_MS);
  assert.equal(looks(), 0);
  w.end(true);
  advance(ZONE_SETTLE_MS);
  assert.equal(looks(), 1);
});

test("the app taking the camera before a reader's move settles calls it off", () => {
  const { w, advance, looks } = watched();
  w.start(true);
  w.end(true);
  advance(10);
  w.start(false); // opening a restaurant flies to it
  w.end(false);
  advance(5000);
  assert.equal(looks(), 0);
});

test("a reader who takes over a move the app began has moved the map", () => {
  const { w, advance, looks } = watched();
  w.start(false);
  w.move(false);
  w.move(true); // a drag stops the flight
  w.end(false);
  advance(ZONE_SETTLE_MS);
  assert.equal(looks(), 1);
});

test("a turn of the wheel counts though MapLibre's zoom for it carries no originalEvent", () => {
  const { w, advance, looks } = watched();
  w.input(); // the wheel event on the map
  advance(40); // MapLibre waits to tell a wheel from a trackpad
  w.start(false);
  w.move(false);
  advance(200);
  w.end(false);
  advance(ZONE_SETTLE_MS);
  assert.equal(looks(), 1);
});

test("a hand on the map long before an app move does not make it the reader's", () => {
  const { w, advance, looks } = watched();
  w.input();
  advance(INPUT_MS + 1);
  w.start(false);
  w.move(false);
  w.end(false);
  advance(5000);
  assert.equal(looks(), 0);
});

test("stopping the watch drops a look that has not settled", () => {
  const { w, advance, looks } = watched();
  w.start(true);
  w.end(true);
  w.stop();
  advance(5000);
  assert.equal(looks(), 0);
});

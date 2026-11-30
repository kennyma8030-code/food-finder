// The list kept to the part of the map the reader has zoomed in on: when it
// turns on and off, what it is measured against, what area it covers past
// the panels, where the camera goes, and which camera moves count. Run with
// `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARD, MARGIN, SHEET, SHEET_PEEK, mapCover } from "../src/lib/layout.ts";
import { sharesFirstPage } from "../src/lib/paging.ts";
import {
  DefaultViews, INPUT_MS, ZONE_SETTLE_MS, ZONE_ZOOM, adopt, boxParam, cleanBox, listCamera, moveWatch, reframe, viewZoom,
  visibleRect, zoneFor, type Clock, type Holding, type ListState, type MapLook,
} from "../src/lib/zone.ts";

const BOX = { west: -74.02, south: 40.7, east: -73.95, north: 40.76 };
const look = (zoom: number, box = BOX, reader = true): MapLook => ({ zoom, center: [-73.98, 40.73], box, reader });
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };

test("the list stays the whole city at the default view and out from it", () => {
  assert.equal(zoneFor("FoodNYC", look(11.5), 11.5), null);
  assert.equal(zoneFor("FoodNYC", look(10), 11.5), null);
  assert.equal(zoneFor("FoodNYC", look(11.5 + ZONE_ZOOM - 0.01), 11.5), null, "roughly the default view still counts as it");
});

test("zoomed in past the default view, the list is kept to what the reader sees", () => {
  const z = zoneFor("FoodNYC", look(12.4), 11.5);
  assert.deepEqual(z, { city: "FoodNYC", box: BOX, center: [-73.98, 40.73], zoom: 12.4 });
  // And it follows them while they stay in: another settled look is another box.
  const moved = zoneFor("FoodNYC", look(13, { west: -74, south: 40.71, east: -73.97, north: 40.73 }), 11.5);
  assert.deepEqual(moved?.box, { west: -74, south: 40.71, east: -73.97, north: 40.73 });
});

test("zooming back out to the default view gives the whole city back", () => {
  assert.ok(zoneFor("FoodNYC", look(12.4), 11.5));
  assert.equal(zoneFor("FoodNYC", look(11.6), 11.5), null);
});

test("no zone without a default view to measure against, or with nothing visible", () => {
  assert.equal(zoneFor("FoodNYC", look(15), null), null);
  assert.equal(zoneFor("FoodNYC", { ...look(15), box: null }, 11.5), null);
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

test("folding the sheet or resizing reshapes a zone in force, and never starts or ends one", () => {
  const z = zoneFor("FoodNYC", look(12.4), 11.5)!;
  const wider = { west: -74.05, south: 40.68, east: -73.9, north: 40.78 };
  assert.deepEqual(reframe(z, look(12.4, wider, false))?.box, wider);
  assert.equal(reframe(null, look(15, wider, false)), null);
  assert.equal(reframe(z, { ...look(12.4, wider, false), box: null }), z, "no visible area keeps the last one");
});

// ---- 1. The default view a zone is measured against ----

test("a list's default view has the zoom MapLibre would fit it at, capped as the app caps it", () => {
  // The whole world's width on a 512px map with no padding is zoom 0, and
  // half of it is one zoom in.
  assert.ok(Math.abs(viewZoom({ bounds: [[-180, -1], [180, 1]] }, 512, 4096, NONE)! - 0) < 1e-9);
  assert.ok(Math.abs(viewZoom({ bounds: [[-90, -1], [90, 1]] }, 512, 4096, NONE)! - 1) < 1e-9);
  // Padding takes room off the map: half the width left is one zoom out.
  assert.ok(Math.abs(viewZoom({ bounds: [[-90, -1], [90, 1]] }, 1024, 4096, { ...NONE, left: 512 })! - 1) < 1e-9);
  // A tight cluster is held at the list's cap; a centre and zoom is that zoom.
  assert.equal(viewZoom({ bounds: [[-73.99, 40.73], [-73.98, 40.74]], maxZoom: 13.5 }, 1440, 900, NONE), 13.5);
  assert.equal(viewZoom({ center: [-73.97, 40.74], zoom: 11.4 }, 1440, 900, NONE), 11.4);
  assert.equal(viewZoom({ bounds: [[-74, 40], [-73, 41]] }, 600, 900, { ...NONE, left: 620 }), null, "no room");
});

test("a zone is measured against the list asked for, though the camera never went to its view", () => {
  const views = new DefaultViews();
  const city = { bounds: [[-74.1, 40.6], [-73.8, 40.9]] as [[number, number], [number, number]], maxZoom: 13.5 };
  const pizza = { bounds: [[-73.99, 40.73], [-73.98, 40.735]] as [[number, number], [number, number]], maxZoom: 13.5 };
  views.note("FoodNYC|top", city);
  views.note("FoodNYC|top|Pizza", pizza);
  const at = (list: string) => viewZoom(views.get(list) ?? { zoom: 11.4 }, 1440, 900, { top: 48, right: 64, bottom: 48, left: 646 });
  // The reader zoomed to 13.9 inside the filtered list's 13.5 view...
  assert.equal(at("FoodNYC|top|Pizza"), 13.5);
  assert.ok(zoneFor("FoodNYC", look(13.9), at("FoodNYC|top|Pizza")));
  // ...then cleared the filter. The camera stays, but the base is the whole
  // list's, so zooming out to 13 is still well inside a neighbourhood.
  const whole = at("FoodNYC|top")!;
  assert.ok(whole < 12, `the whole list fits at ${whole}`);
  assert.ok(zoneFor("FoodNYC", look(13), whole), "13 is still zoomed in on the whole city");
  // A list never seen whole falls back to the city's own view.
  assert.equal(at("FoodNYC|gems|Thai"), 11.4);
});

test("only the latest few dozen lists' views are kept, the oldest dropped first", () => {
  const views = new DefaultViews(2);
  views.note("a", { zoom: 1 });
  views.note("b", { zoom: 2 });
  views.note("a", { zoom: 3 }); // seen again: now the newest
  views.note("c", { zoom: 4 });
  assert.deepEqual([views.get("a"), views.get("b"), views.get("c")], [{ zoom: 3 }, undefined, { zoom: 4 }]);
});

// ---- 2, 3, 5. Where the camera goes ----

const state = (s: Partial<ListState> = {}): ListState => ({
  city: "FoodNYC", zone: null, areaRows: false, failed: false, frameId: "list|FoodNYC|a", held: null, ...s,
});

test("inside a zone the camera is the zone's, named once so the map never refits under the reader", () => {
  const z = zoneFor("FoodNYC", look(12.4), 11.5)!;
  assert.deepEqual(listCamera(state({ zone: z, areaRows: true })), { kind: "zone", id: "zone|FoodNYC", center: [-73.98, 40.73], zoom: 12.4 });
  const panned = listCamera(state({ zone: { ...z, center: [-73.9, 40.7] } }));
  assert.equal(panned.kind === "zone" && panned.id, "zone|FoodNYC");
  assert.deepEqual(listCamera(state({ city: "chicagofood", zone: z })), { kind: "frame" }, "another city's zone is not this one's");
});

test("given up, the area's rows still on screen hold the camera under the zone's name, with nowhere to go", () => {
  assert.deepEqual(listCamera(state({ areaRows: true })), { kind: "still", id: "zone|FoodNYC" });
});

test("a list that failed never moves the camera", () => {
  assert.deepEqual(listCamera(state({ failed: true })), { kind: "still", id: "failed|FoodNYC" });
  assert.deepEqual(listCamera(state({ failed: true, held: "list|FoodNYC|a" })).kind, "still");
});

test("a held camera stays wherever it is: there is no remembered camera to fly to", () => {
  const cam = listCamera(state({ held: "list|FoodNYC|a" }));
  assert.deepEqual(cam, { kind: "still", id: "list|FoodNYC|a" });
  assert.deepEqual(listCamera(state({ held: "list|FoodNYC|b" })), { kind: "frame" }, "another list frames its pins");
});

const after = (h: Holding, s: Partial<Parameters<typeof adopt>[1]> = {}) =>
  adopt(h, { city: "FoodNYC", zone: false, areaRows: false, current: true, frameId: "list|FoodNYC|top", placeOpen: false, ...s });

test("out of a zone by hand, the whole city's rows make the reader's camera that list's view", () => {
  const leaving: Holding = { leaving: "FoodNYC", held: null };
  assert.deepEqual(after(leaving, { areaRows: true, current: false }), leaving, "not while the area's rows are on screen");
  assert.deepEqual(after(leaving, { current: false }), leaving, "not while the city's are loading, or have failed");
  assert.deepEqual(after(leaving), { leaving: null, held: "list|FoodNYC|top" });
  assert.deepEqual(after(leaving, { city: "chicagofood" }), leaving, "only in the city it was left in");
});

test("a failed whole-city list keeps waiting, and a retry that answers still holds the camera", () => {
  let h: Holding = { leaving: "FoodNYC", held: null };
  h = after(h, { current: false }); // the request failed: no rows, not current
  assert.equal(listCamera(state({ failed: true, held: h.held })).kind, "still");
  h = after(h); // the retry answered
  assert.deepEqual(listCamera(state({ frameId: "list|FoodNYC|top", held: h.held })), { kind: "still", id: "list|FoodNYC|top" });
});

test("the held camera lasts only while it is that list: another sort, and back, frames each", () => {
  let h: Holding = { leaving: null, held: "list|FoodNYC|top" };
  h = after(h, { frameId: "list|FoodNYC|top", current: false }); // gems loading, top's rows dimmed
  assert.equal(h.held, "list|FoodNYC|top");
  h = after(h, { frameId: "list|FoodNYC|gems" }); // gems arrived
  assert.equal(h.held, null);
  assert.deepEqual(listCamera(state({ frameId: "list|FoodNYC|gems", held: h.held })), { kind: "frame" });
  h = after(h, { frameId: "list|FoodNYC|top" }); // and back to top
  assert.deepEqual(listCamera(state({ frameId: "list|FoodNYC|top", held: h.held })), { kind: "frame" });
});

test("a restaurant opened ends the hold, so closing it frames the list as before there were zones", () => {
  assert.deepEqual(after({ leaving: null, held: "list|FoodNYC|top" }, { placeOpen: true }), { leaving: null, held: null });
  assert.deepEqual(after({ leaving: "FoodNYC", held: null }, { placeOpen: true }), { leaving: null, held: null });
});

// ---- 9. The shared first page ----

test("only the whole city's first page is shared, so a list kept to an area never forgets it", () => {
  assert.equal(sharesFirstPage(0, "", true), true);
  assert.equal(sharesFirstPage(0, "-74,40.7,-73.9,40.8", true), false);
  assert.equal(sharesFirstPage(50, "", true), false);
  assert.equal(sharesFirstPage(0, "", false), false);
});

// ---- 6. Whose move it was ----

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
  w.app();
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
  w.app(); // opening a restaurant flies to it
  w.start(false);
  w.end(false);
  advance(5000);
  assert.equal(looks(), 0);
});

test("a reader who takes over a move the app began has moved the map", () => {
  const { w, advance, looks } = watched();
  w.app();
  w.start(false);
  w.move(false);
  w.move(true); // a drag stops the flight
  w.end(false);
  advance(ZONE_SETTLE_MS);
  assert.equal(looks(), 1);
});

test("a wheel during the app's flight takes it over, though the zoom carries no originalEvent", () => {
  const { w, advance, looks } = watched();
  w.app();
  w.start(false);
  w.input(); // the reader turns the wheel; MapLibre stops the flight
  w.end(false);
  advance(40);
  w.start(false);
  w.move(false);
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

test("a press just before the app moves the camera does not make the app's flight the reader's", () => {
  const { w, advance, looks } = watched();
  w.input(); // a press on the map
  advance(50);
  w.app(); // the list arrives and the map fits it
  w.start(false);
  w.move(false);
  w.end(false);
  advance(5000);
  assert.equal(looks(), 0);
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

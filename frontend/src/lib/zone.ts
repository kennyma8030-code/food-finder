// The part of the map the reader has zoomed in on, which the city's list is
// then kept to. Pure and free of runtime imports, so when it turns on and
// off, what area it covers and which camera moves count can be tested
// without a browser (frontend/tests).

/** An area in degrees. */
export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Pixels of the map, from its top left corner. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What the map's panels cover, in pixels from each edge. */
export interface Cover {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Where the map is once a reader's move has settled (map/MapView.tsx). */
export interface MapLook {
  zoom: number;
  /** The zoom of the city's default view: the list framed as the app frames
   *  it. Null before the map has shown one. */
  base: number | null;
  /** [longitude, latitude] of the camera, within the map's padding. */
  center: [number, number];
  /** What the reader can see past the panels, or null when they cover it all. */
  box: Box | null;
}

/** A city's list kept to part of its map, and the camera that showed it,
 *  so the map can go back there after a restaurant is closed. */
export interface Zone {
  city: string;
  box: Box;
  center: [number, number];
  zoom: number;
}

/** How far past the default view the reader has to zoom before the list is
 *  kept to what they see, and the line they cross to give the city back. A
 *  third of a zoom level is about a quarter less ground across: more than a
 *  nudge, less than a turn of the wheel. */
export const ZONE_ZOOM = 0.3;

/** How long the map has to be still after a reader's move before the list
 *  follows it: one ask for a pan that comes to rest, not one per frame or per
 *  pause in a flick. */
export const ZONE_SETTLE_MS = 350;

/** Less than this, in pixels, is too little map left to call an area. */
const MIN_SIDE = 40;

/** The part of a width x height map that no panel covers, or null if the
 *  panels leave too little of it. */
export function visibleRect(width: number, height: number, cover: Cover): Rect | null {
  const r = { x0: Math.max(0, cover.left), y0: Math.max(0, cover.top), x1: width - Math.max(0, cover.right), y1: height - Math.max(0, cover.bottom) };
  return r.x1 - r.x0 >= MIN_SIDE && r.y1 - r.y0 >= MIN_SIDE ? r : null;
}

// Five decimals is about a metre: finer only makes two asks for one view
// look different to every cache between here and the database.
const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** `b` rounded and held to the world, or null if nothing is left of it. The
 *  API refuses a box across the antimeridian (app/geo.py); the map shows one
 *  copy of the world and no city is near it, so one is never sent. */
export function cleanBox(b: Box): Box | null {
  const out = {
    west: round(Math.max(-180, b.west)), south: round(Math.max(-90, b.south)),
    east: round(Math.min(180, b.east)), north: round(Math.min(90, b.north)),
  };
  const ok = [out.west, out.south, out.east, out.north].every(Number.isFinite) && out.west < out.east && out.south < out.north;
  return ok ? out : null;
}

/** The zone a settled look gives `city`: the area the reader can see when
 *  they have zoomed in past the city's default view, and null, the whole
 *  city, when they are at it or further out. */
export function zoneFor(city: string, look: MapLook, min: number = ZONE_ZOOM): Zone | null {
  if (look.base === null || look.box === null || look.zoom < look.base + min) return null;
  const box = cleanBox(look.box);
  return box && { city, box, center: look.center, zoom: look.zoom };
}

/** `box` as the API's ?bbox= takes it: west,south,east,north. */
export const boxParam = (b: Box) => `${b.west},${b.south},${b.east},${b.north}`;

/** The camera while the list is kept to `zone`, or while the rows on screen
 *  still are (`zonedRows`) though the zone has just been given up: held where
 *  the reader put it, under one name, so the map neither refits to a list it
 *  is showing part of nor jumps when the rows inside it change. With the
 *  zone's camera, coming back from a restaurant goes back to the area.
 *  Null when no zone is involved and the list is framed as it always was. */
export function zoneTarget(city: string, zone: Zone | null, zonedRows: boolean): { id: string; center?: [number, number]; zoom?: number } | null {
  if (zone && zone.city === city) return { id: `zone|${city}`, center: zone.center, zoom: zone.zoom };
  return zonedRows ? { id: `zone|${city}` } : null;
}

/** Timers, so that tests can run the clock. */
export interface Clock {
  now: () => number;
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const REAL_CLOCK: Clock = {
  now: () => performance.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** How recently the reader must have used the map itself for a move without
 *  an originalEvent to be theirs: longer than the wheel's own wait before it
 *  starts zooming, shorter than any app move that follows a click elsewhere. */
export const INPUT_MS = 250;

/**
 * Which of the map's moves are the reader's, and when one has settled. The
 * map's move events carry the DOM event that caused them (originalEvent)
 * when a person did: a drag, a pinch, the zoom buttons, the keys, and the
 * coasting after a flick. The app's own moves, flying to a city or a
 * restaurant or fitting a list, carry none, and must never narrow the list:
 * opening a restaurant would otherwise shrink the list under it.
 *
 * The wheel is the exception. MapLibre (6.19) zooms for a single notch of a
 * mouse wheel from a timer, and the events of that zoom carry no
 * originalEvent, so a turn of the wheel would look like the app's own move.
 * The map tells `input()` about every wheel and press on it instead,
 * and a move under way within INPUT_MS of one counts as the reader's too.
 *
 * Feed it the map's movestart, move and moveend with whether each came from
 * a person; `settled` runs once the map has been still for `ms` after a move
 * a person made. Any move starting meanwhile, the app's included, calls it
 * off: the reader is moving again, or the app has taken the camera.
 */
export function moveWatch(settled: () => void, ms: number = ZONE_SETTLE_MS, clock: Clock = REAL_CLOCK) {
  let byReader = false;
  let timer: unknown = null;
  let touched = -Infinity;
  const cancel = () => {
    if (timer !== null) clock.clear(timer);
    timer = null;
  };
  const recent = () => clock.now() - touched <= INPUT_MS;
  return {
    /** The reader used the map itself: a wheel or a press. */
    input() {
      touched = clock.now();
    },
    start(person: boolean) {
      cancel();
      if (person || recent()) byReader = true;
    },
    move(person: boolean) {
      if (person || recent()) byReader = true;
    },
    end(person: boolean) {
      const mine = byReader || person;
      byReader = false;
      cancel();
      if (mine) {
        timer = clock.set(() => {
          timer = null;
          settled();
        }, ms);
      }
    },
    stop: cancel,
  };
}

import { useCallback, useEffect, useRef, useLayoutEffect } from "react";
import { Map as MapLibre, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
// MapLibre finds its worker beside its own file, which a bundle no longer
// is; asking Vite for the worker's URL keeps the two together in dev and in
// the build.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { openBox, pinBudget, pinRoom } from "../lib/pins";
import type { Theme } from "../lib/theme";
import type { Edges } from "../lib/layout";
import { ZONE_SETTLE_MS, moveWatch, visibleRect, type MapLook } from "../lib/zone";
import { fontRequest, mapStyle } from "./style";
import "./map.css";

setWorkerUrl(workerUrl);

/** The classic teardrop, tip on the bottom edge of the button: the marker
 *  is anchored there, so the tip is the coordinate. A place's pin is filled
 *  with the colour of its percentage (map.css); one with no percentage to
 *  show keeps the orange gradient, defined once for the page (PIN_DEFS) and
 *  shared by every pin, so adding and removing pins cannot break it. */
const TEARDROP = "M14 34.5C14 34.5 1.5 22 1.5 13.5a12.5 12.5 0 0 1 25 0C26.5 22 14 34.5 14 34.5z";
const PIN_SVG =
  '<svg class="pin-shape" width="28" height="36" viewBox="0 0 28 36" aria-hidden="true">' +
  `<path class="pin-halo" d="${TEARDROP}"/>` +
  `<path class="pin-body" d="${TEARDROP}"/>` +
  '<ellipse class="pin-shine" cx="9.2" cy="8.4" rx="4.6" ry="3" transform="rotate(-35 9.2 8.4)"/></svg>';
const PIN_DEFS =
  '<svg id="pin-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
  '<linearGradient id="pin-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF4500"/><stop offset="1" stop-color="#D93A00"/></linearGradient>' +
  '</defs></svg>';

/** A place on the map, drawn as a pin. `rank` is its place in the list beside
 *  it and only decides which pin lies on top where two overlap; null is an
 *  open place the list does not hold, which lies beneath the ranked ones. */
export interface MapPin {
  key: string;
  rank: number | null;
  name: string;
  lat: number;
  lng: number;
  /** What a screen reader says for it: the row's own words. */
  label: string;
  /** The place's percent positive, which colours the pin; null for a place
   *  with too few voices, drawn grey; absent for a pin that is not a rated
   *  place at all (a city), drawn in the accent. */
  pct?: number | null;
}

/** Where the camera should be. `id` names the view: the map moves when it
 *  changes and holds still while it does not, however often it re-renders. */
export interface MapTarget {
  id: string;
  center?: [number, number];
  zoom?: number;
  /** [[west, south], [east, north]] to fit instead of a centre. */
  bounds?: [[number, number], [number, number]];
  maxZoom?: number;
  /** Stay exactly where the camera is, not even easing the padding: the
   *  camera is the reader's (lib/zone.ts listCamera), and any camera call
   *  would end a gesture they have under way. */
  still?: boolean;
}

interface Props {
  target: MapTarget;
  /** The part of the map covered by the panel, so nothing is centred under it. */
  padding: Edges;
  pins: MapPin[];
  /** Whether `pins` are more than the map can hold, best first: a list's
   *  places. The map then draws the ones the view has room for, the best of
   *  them whole and others small, and goes over the choice as it moves
   *  (lib/pins.ts). False draws every pin, whole. */
  thin: boolean;
  /** One more pin, for a row the pointer is on that the map has not drawn.
   *  Apart from them so that it comes and goes without the rest being gone over. */
  extra: MapPin | null;
  /** Further locations of the open place, drawn small and without a number. */
  dots: { lat: number; lng: number }[];
  hot: string | null;
  selected: string | null;
  /** False on the landing page, where the map is a backdrop. */
  live: boolean;
  /** Night or day. The map reads its colours off the page (map/style.ts),
   *  so this only says when to read them again. */
  theme: Theme;
  /** What the panels cover of the map, from each edge: left out of the
   *  area a look reports, since nobody can see it. */
  cover: Edges;
  /** Called once a move the reader made has settled, and when what can be
   *  seen changes under a still camera (the cover, the window), with where
   *  the map is (lib/zone.ts). Absent while the reader's moves should not
   *  narrow the list: on the landing page, under a search, beside an open
   *  restaurant. */
  onLook?: (look: MapLook) => void;
  onHot: (key: string | null) => void;
  onPick: (key: string) => void;
}

interface Drawn {
  marker: Marker;
  el: HTMLButtonElement;
  tag: HTMLSpanElement;
  /** What it was last drawn as. The pins are gone over on every move of the
   *  map, and one that has not changed is left alone. */
  pin: MapPin;
  small: boolean;
}

type Handlers = { current: { onHot: (key: string | null) => void; onPick: (key: string) => void } };

/** Puts `p` on the map, or moves and relabels the pin it already has. A
 *  small pin is the same pin at two fifths of the size (map.css), for a
 *  place the view has no room to draw whole. */
function drawPin(m: MapLibre, markers: Map<string, Drawn>, handlers: Handlers, p: MapPin, small = false) {
  let d = markers.get(p.key);
  if (d && d.pin === p && d.small === small) return;
  if (!d) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "pin";
    el.innerHTML = PIN_SVG;
    const tag = document.createElement("span");
    tag.className = "pin-tag";
    el.append(tag);
    const key = p.key;
    el.addEventListener("mouseenter", () => handlers.current.onHot(key));
    el.addEventListener("mouseleave", () => handlers.current.onHot(null));
    el.addEventListener("focus", () => handlers.current.onHot(key));
    el.addEventListener("blur", () => handlers.current.onHot(null));
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.current.onPick(key);
    });
    d = { el, tag, pin: p, small, marker: new Marker({ element: el, anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m) };
    markers.set(key, d);
  } else if (d.pin.lng !== p.lng || d.pin.lat !== p.lat) {
    d.marker.setLngLat([p.lng, p.lat]);
  }
  d.pin = p;
  d.small = small;
  d.tag.textContent = p.name;
  d.el.setAttribute("aria-label", p.label);
  d.el.classList.toggle("small", small);
  d.el.classList.toggle("q-pin", p.pct != null);
  d.el.classList.toggle("unrated", p.pct === null);
  if (p.pct != null) d.el.style.setProperty("--q", String(p.pct));
  else d.el.style.removeProperty("--q");
  // The whole pins are the ones a keyboard walks; a small one is still
  // opened by a click, and its place is a row of the list.
  d.el.tabIndex = small ? -1 : 0;
  // The best-ranked pin wins where two overlap. Never below 1: a list runs
  // to thousands of places, and a negative z-index would put the rest
  // behind the map itself. A small pin is drawn clear of every whole one
  // (lib/pins.ts) but can stand in the empty corner of a whole pin's 44px
  // target, so it lies above them all, or that corner would take its
  // clicks. A lit pin is lifted to 500 (map.css).
  d.el.style.zIndex = small ? "499" : String(Math.max(1, 498 - (p.rank ?? 0)));
}

// A move inside a city is a second, like the panel's own transitions; one
// between cities crosses a continent and gets longer to do it.
const NEAR_MS = 1100;
const FAR_MS = 2400;
// How often the pins are chosen again while the map is moving: often enough
// that a dragged map fills as it goes, seldom enough to cost nothing.
const MOVE_MS = 120;

const light = (markers: Map<string, Drawn>, hot: string | null, selected: string | null) => {
  for (const [key, d] of markers) d.el.classList.toggle("on", key === hot || key === selected);
};

/** Whether the camera is already at `center` and `zoom`, so going there would
 *  be an animation of nothing. A zone's camera is where the reader left the
 *  map (App.tsx), and flying to it then would fight a gesture they had just
 *  begun. */
function already(m: MapLibre, center: [number, number], zoom: number): boolean {
  const here = m.getCenter();
  return Math.abs(here.lng - center[0]) < 1e-7 && Math.abs(here.lat - center[1]) < 1e-7 && Math.abs(m.getZoom() - zoom) < 1e-4;
}

export default function MapView({ target, padding, pins, thin, extra, dots, hot, selected, live, theme, cover, onLook, onHot, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const drawn = useRef(new Map<string, Drawn>());
  // Which keys the list's pins hold and which `extra` does, so that neither
  // takes down a pin the other still wants.
  const listed = useRef(new Set<string>());
  const extraKey = useRef<string | null>(null);
  const minor = useRef<Marker[]>([]);
  const moved = useRef<string | null>(null);
  // The handlers the markers call: always the latest, without rebuilding a marker.
  const handlers = useRef({ onHot, onPick });
  handlers.current = { onHot, onPick };
  const first = useRef({ target, padding });
  const styled = useRef(theme);
  // What the map was last asked to show. The pins are chosen again as the
  // map moves, long after the render that asked.
  const asked = useRef({ pins, thin, padding, hot, selected });
  asked.current = { pins, thin, padding, hot, selected };

  // Draws the pins the view has room for and takes down the rest. The pins
  // are the list's places, by key: ones that stay are moved and reordered
  // in place, so a pin under the pointer survives a new sort.
  const lay = useCallback(() => {
    const m = map.current;
    if (!m) return;
    const now = asked.current;
    const markers = drawn.current;
    let show: [MapPin, boolean][];
    if (now.thin) {
      const size = m.getContainer();
      const open = openBox(size.clientWidth, size.clientHeight, now.padding);
      const keep = now.selected === null ? -1 : now.pins.findIndex((p) => p.key === now.selected);
      const room = pinRoom(now.pins.map((p) => m.project([p.lng, p.lat])), open, pinBudget(open), keep);
      show = [
        ...room.whole.map((i): [MapPin, boolean] => [now.pins[i], false]),
        ...room.small.map((i): [MapPin, boolean] => [now.pins[i], true]),
      ];
    } else {
      show = now.pins.map((p) => [p, false]);
    }
    const wanted = new Set(show.map(([p]) => p.key));
    listed.current = wanted;
    for (const [key, d] of markers) {
      if (wanted.has(key) || key === extraKey.current) continue;
      d.marker.remove();
      markers.delete(key);
      // A pin taken from under the pointer never says the pointer left it.
      if (key === now.hot) handlers.current.onHot(null);
    }
    for (const [p, small] of show) drawPin(m, markers, handlers, p, small);
    light(markers, now.hot, now.selected);
  }, []);
  // The latest cover and onLook, read when a look is reported rather than
  // when the listeners were added; whose moves are whose (lib/zone.ts); and
  // the look waiting to be reported after the view changed under a still
  // camera.
  const looking = useRef({ cover, onLook });
  looking.current = { cover, onLook };
  const watching = useRef<ReturnType<typeof moveWatch> | null>(null);
  const reframing = useRef<() => void>(() => {});

  useEffect(() => {
    if (!box.current) return;
    const t = first.current.target;
    const m = new MapLibre({
      container: box.current,
      style: mapStyle(),
      center: t.center ?? [-96, 39],
      zoom: t.zoom ?? 3.4,
      minZoom: 2.5,
      maxZoom: 18,
      // The credit is drawn by the app (MapCredit), where no panel covers it.
      attributionControl: false,
      // North stays up and the map stays flat: the pins are read against the
      // list, and a tilted or turned map makes that harder for nothing.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      transformRequest: (url) => fontRequest(url),
    });
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
    map.current = m;

    // Where the map is. Only the area no panel covers is reported: north
    // stays up, so its top left and bottom right corners are the box.
    const report = (reader: boolean) => {
      const { cover, onLook } = looking.current;
      if (!onLook) return;
      const el = m.getContainer();
      const r = visibleRect(el.clientWidth, el.clientHeight, cover);
      const nw = r && m.unproject([r.x0, r.y0]);
      const se = r && m.unproject([r.x1, r.y1]);
      const c = m.getCenter();
      onLook({
        zoom: m.getZoom(), center: [c.lng, c.lat], reader,
        box: nw && se ? { west: nw.lng, south: se.lat, east: se.lng, north: nw.lat } : null,
      });
    };
    const watch = moveWatch(() => report(true));
    watching.current = watch;
    const person = (e: { originalEvent?: unknown }) => e.originalEvent != null;
    // One set of move handlers for both jobs. Whose move it is goes to the
    // watch first. Then a list's pins, chosen for the view, are chosen again
    // as it changes: a few times a second while the map moves, and when it
    // stops. Choosing them only puts markers up and takes them down; it never
    // calls the camera, so it can neither count as a gesture nor end one.
    let last = 0;
    m.on("movestart", (e) => watch.start(person(e)));
    m.on("move", (e) => {
      watch.move(person(e));
      if (!asked.current.thin || performance.now() - last < MOVE_MS) return;
      last = performance.now();
      lay();
    });
    m.on("moveend", (e) => {
      watch.end(person(e));
      if (asked.current.thin) lay();
    });
    // What can be seen changes under a still camera when the window is
    // resized or the panels cover more or less of the map: reported once it
    // has stopped changing, so an area in force follows what is visible.
    let frameTimer: ReturnType<typeof setTimeout> | undefined;
    reframing.current = () => {
      clearTimeout(frameTimer);
      frameTimer = setTimeout(() => report(false), ZONE_SETTLE_MS);
    };
    m.on("resize", () => reframing.current());
    // The reader's hand on the map itself, for the moves MapLibre does not
    // credit to them (lib/zone.ts moveWatch). A press on a pin, or on one of
    // an open place's small pins, is left out: it opens a restaurant, or does
    // nothing, and a flight that follows is the app's. The wheel over a pin
    // still zooms the map, so it counts wherever it is.
    const surface = m.getCanvasContainer();
    const touch = (e: Event) => {
      if (e.type === "wheel" || !(e.target instanceof Element && e.target.closest(".pin, .pin-minor"))) watch.input();
    };
    const kinds = ["wheel", "pointerdown", "touchstart"] as const;
    kinds.forEach((k) => surface.addEventListener(k, touch, { passive: true, capture: true }));

    const markers = drawn.current;
    return () => {
      kinds.forEach((k) => surface.removeEventListener(k, touch, { capture: true }));
      clearTimeout(frameTimer);
      reframing.current = () => {};
      watching.current = null;
      watch.stop();
      m.remove();
      map.current = null;
      markers.clear();
      minor.current = [];
      moved.current = null;
    };
  }, [lay]);

  // A new theme repaints the map where it is. setStyle diffs the two styles
  // and changes only the colours, so the camera stays put, and the pins are
  // page elements laid over the map, not part of its style, so they stay too.
  // The new palette is already on <html>: useTheme applies it in a layout
  // effect, which runs before this one.
  useEffect(() => {
    const m = map.current;
    if (!m || styled.current === theme) return;
    styled.current = theme;
    m.setStyle(mapStyle());
  }, [theme]);

  // Move when the view named by target.id changes. The first view is set
  // without an animation: there is nowhere to arrive from.
  useEffect(() => {
    const m = map.current;
    if (!m || moved.current === target.id) return;
    const start = moved.current === null;
    moved.current = target.id;
    if (target.still) return;
    // Already there (a zone's camera is where the reader left the map): not
    // even a jump, since any camera call ends a gesture under way.
    if (!target.bounds && target.center && !start && already(m, target.center, target.zoom ?? m.getZoom())) return;
    // Whatever follows is the app's move, not the reader's (lib/zone.ts).
    watching.current?.app();
    if (target.bounds) {
      // fitBounds takes the padding off the map's size, but a map that already
      // carries padding (set when it last moved) has had it taken off once
      // already: the free area shrank twice and the pins were framed in a
      // sliver of it. So the zoom is worked out on an unpadded map, and the
      // padding is then set with the move, as everywhere else.
      const was = m.getPadding();
      m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
      const cam = m.cameraForBounds(target.bounds, { padding, maxZoom: target.maxZoom ?? 14 });
      m.setPadding(was);
      if (cam?.zoom != null) {
        const [[w, s], [e, n]] = target.bounds;
        const to = { center: [(w + e) / 2, (s + n) / 2] as [number, number], zoom: cam.zoom, padding };
        if (start) m.jumpTo(to);
        else m.easeTo({ ...to, duration: NEAR_MS });
      }
      return;
    }
    if (!target.center) {
      // Nowhere new to go (a place with no coordinates): only make room for the panel.
      m.easeTo({ padding, duration: start ? 0 : NEAR_MS });
      return;
    }
    const here = m.getCenter();
    const far = Math.abs(here.lng - target.center[0]) + Math.abs(here.lat - target.center[1]) > 1.5;
    const to = { center: target.center, zoom: target.zoom ?? m.getZoom(), padding };
    if (start) m.jumpTo(to);
    else m.flyTo({ ...to, duration: far ? FAR_MS : NEAR_MS, curve: far ? 1.3 : 1.1 });
  }, [target, padding]);

  // Arriving in a city from the landing page's country view: how far the
  // zoom has come is published as --arrive (0 to 1) so the list can grow
  // into place with the city (City.css) rather than appear at once. It is
  // measured on the zoom itself, not on one animation, because the flight is
  // often replaced mid-air by the fit to the list's pins. Once there it
  // stays 1, so the reader's own zooming never hides the list.
  const wasLive = useRef(live);
  useLayoutEffect(() => {
    const m = map.current;
    const came = live && !wasLive.current;
    wasLive.current = live;
    const root = document.documentElement;
    if (!m || !came) return;
    const FROM = 6.2, TO = 9.5;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      root.style.setProperty("--arrive", "1");
      m.off("zoom", step);
      window.clearTimeout(late);
    };
    const step = () => {
      const p = (m.getZoom() - FROM) / (TO - FROM);
      if (p >= 1) finish();
      else root.style.setProperty("--arrive", String(Math.max(0, p)));
    };
    // Should the camera never get that close (a city framed wide), the list
    // still arrives.
    const late = window.setTimeout(finish, FAR_MS + 1200);
    root.style.setProperty("--arrive", "0");
    m.on("zoom", step);
    return finish;
  }, [live]);

  // The panels covering more or less of the map (the phone's sheet folding,
  // a resize) changes what can be seen without moving the camera.
  useEffect(() => reframing.current(), [cover]);

  // The open place is always drawn whole and the padding is where the
  // panels are, so either changing is a new choice of pins, like new pins.
  useEffect(() => {
    if (!document.getElementById("pin-defs")) document.body.insertAdjacentHTML("beforeend", PIN_DEFS);
    lay();
  }, [lay, pins, thin, selected, padding]);

  // The one extra pin, put up and taken down by itself.
  useEffect(() => {
    const m = map.current;
    if (!m || !extra) return;
    const markers = drawn.current;
    extraKey.current = extra.key;
    if (!listed.current.has(extra.key)) drawPin(m, markers, handlers, extra);
    return () => {
      extraKey.current = null;
      if (listed.current.has(extra.key)) return;
      markers.get(extra.key)?.marker.remove();
      markers.delete(extra.key);
    };
  }, [extra]);

  useEffect(() => light(drawn.current, hot, selected), [extra, hot, selected]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    minor.current.forEach((x) => x.remove());
    minor.current = dots.map((p) => {
      const el = document.createElement("span");
      el.className = "pin-minor";
      el.setAttribute("aria-hidden", "true");
      return new Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(m);
    });
  }, [dots]);

  return <div ref={box} className={live ? "map live" : "map"} aria-label="Map" />;
}

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "./api/client";
import type { LedgerItem, SearchItem } from "./api/types";
import type { MatchView } from "./components/place/Comments";
import { BRAND_NAME } from "./brand";
import { Leaderboard } from "./components/city/Leaderboard";
import { Home } from "./components/home/Home";
import { MapCredit } from "./components/MapCredit";
import { PlacePanels } from "./components/place/Place";
import type { Scope } from "./components/Search";
import { useCities } from "./hooks/useCities";
import { useFacets } from "./hooks/useFacets";
import { useFetch } from "./hooks/useFetch";
import { useHoverPreview } from "./hooks/useHoverPreview";
import { useLoadingScreen } from "./hooks/useLoadingScreen";
import { usePrefetch } from "./hooks/usePrefetch";
import { useRanking } from "./hooks/useRanking";
import { useRestaurant } from "./hooks/useRestaurant";
import { useRoute } from "./hooks/useRoute";
import { useSearch } from "./hooks/useSearch";
import { useTheme } from "./hooks/useTheme";
import { useViewport } from "./hooks/useViewport";
import { useWall } from "./hooks/useWall";
import { cityView, pinBounds } from "./lib/cities";
import { plural } from "./lib/format";
import { BOARD, cityLayout, mapSides } from "./lib/layout";
import { PIN_LIMIT } from "./lib/paging";
import { isRankable } from "./lib/rating";
import { commentTotal } from "./lib/results";
import { rowMetric } from "./lib/sorts";
import type { MapPadding, MapPin, MapTarget } from "./map/MapView";
import { HOME, setCurrentCity } from "./state/city";
import "./components/city/City.css";

// MapLibre is most of the bundle and nothing on the first screen needs it,
// so it arrives after the title and search have been drawn.
const MapView = lazy(() => import("./map/MapView"));

const SHEET = 0.62;       // of the height, on a phone
const SHEET_PEEK = 132;   // px, when the sheet is folded down to see the map
const PLACE_ZOOM = 15.2;

const NO_PINS: MapPin[] = [];
const NO_HITS: SearchItem[] = [];
const NO_DOTS: { lat: number; lng: number }[] = [];

/**
 * One map for the whole app, fixed behind everything, and two things drawn
 * over it: the landing page (which scrolls, and covers the map with its
 * first screen) and a city's panels: the list, the restaurant beside it,
 * and that restaurant's comments. Moving between them, and onto a
 * restaurant, moves the map's camera rather than swapping one map for
 * another.
 */
export default function App() {
  const { route, go } = useRoute();
  // Set while rendering, before any child asks the API for anything: every
  // request made below is this city's (state/city.ts).
  setCurrentCity(route.city);
  const inCity = route.screen === "city";
  const view = useViewport();
  // Night or day, for the page and the map together.
  const [theme, flipTheme] = useTheme();

  const cities = useCities();
  // The city highlighted on the landing page, which the map behind it shows.
  // A city the landing page names but the API has no board for is shown on
  // the map with no pins: there is no list of its places to ask for. Until
  // the cities have answered, the highlight can only be New York (the list
  // of names is drawn from that answer), so its pins are asked for alongside
  // the cities rather than after them, and still come if the cities fail.
  const [preview, setPreview] = useState(HOME);
  const previewBoard = cities.data ? cities.data.some((c) => c.subreddit === preview) : preview === HOME;
  const previewTop = useFetch(inCity || !previewBoard ? null : `top|${preview}`, () => api.cityTop(preview));

  // What the landing page draws behind its title: the wall's cards, the
  // cities, and the pins above. The loading screen (index.html) holds until
  // each has answered, however it answered.
  const wall = useWall(!inCity);
  const lifted = useLoadingScreen(inCity ? "other" : "home", {
    wall: wall.settled, cities: !cities.loading, pins: inCity || !previewBoard || !previewTop.loading,
  });
  // With the screen down and the landing page showing, each city's default
  // ranking is read ahead, so opening one has its list already.
  const boards = useMemo(() => cities.data?.map((c) => c.subreddit) ?? null, [cities.data]);
  usePrefetch(boards, preview, lifted && !inCity);

  const facets = useFacets(inCity ? route.city : null);
  // A search lists its own answer in the panel (SearchResults), so the
  // ranking is not asked for under it and the map carries no pins of a list
  // that is not on screen: it pins the answer's places instead.
  const ranking = useRanking(route, inCity && !route.q);
  const searching = inCity && route.q !== "";
  const search = useSearch(route.city, searching ? route.q : null);
  const hits = (searching && search.data?.items) || NO_HITS;
  const [hot, setHot] = useState<string | null>(null);
  const [peek, setPeek] = useState(false);

  // ---- The open restaurant, as a list row: the list's own when it is on
  // the list, otherwise fetched alone (a searched place, a shared link). ----
  const key = inCity ? route.place : null;
  // Where each place is in the list, worked out once per list: it is asked
  // on every render, and a list read to its end is thousands of rows.
  const places = useMemo(() => new Map(ranking.items.map((i, n) => [i.entity_key, n])), [ranking.items]);
  const rowOf = (k: string | null | undefined) => (k != null ? ranking.items[places.get(k) ?? -1] ?? null : null);
  const listed = rowOf(key);
  const lone = useFetch(
    key && !listed ? `${route.city}|${key}|${ranking.window}|${route.topic}` : null,
    () => api.ledgerEntity(key as string, ranking.window, route.topic),
  );
  const loneItem = lone.current && lone.data?.entity_key === key ? lone.data : null;
  // Kept while the same place is open, so a list reloading under it does not blank the panel.
  const kept = useRef<LedgerItem | null>(null);
  const found = listed ?? loneItem;
  if (found) kept.current = found;
  else if (kept.current?.entity_key !== key) kept.current = null;
  const item = key ? kept.current : null;
  const detail = useRestaurant(key);
  // The restaurant whose comments are open. They stay shut until asked for,
  // and another restaurant starts with them shut again.
  const [talk, setTalk] = useState<string | null>(null);
  const talking = key !== null && talk === key;
  const setComments = useCallback((on: boolean) => setTalk(on ? key : null), [key]);
  // The open restaurant as the search found it. Its count in the search's
  // list still opens the comments it counts, from the restaurant instead of
  // from under its row. The board's own count needs no way of its own: the
  // restaurant's comments are everyone who brought it up.
  const match: MatchView | null = useMemo(() => {
    const answer = search.data;
    const hit = key && answer?.ranked_by === "matching_people" ? hits.find((i) => i.entity_key === key) : null;
    if (!answer || !hit || commentTotal(hit) === 0) return null;
    return { query: route.q, answer: `${route.city}|${route.q}|${answer.mode}`, item: hit, matched: answer.matched ?? null };
  }, [search.data, hits, key, route.city, route.q]);

  // ---- The row the pointer is resting on, previewed beside the list. It
  // only ever highlights that row's pin: the map does not move for a hover. ----
  const { shown, hover } = useHoverPreview(inCity && !key && !view.phone);
  const previewed = rowOf(shown?.key);
  // The panels' widths (lib/layout.ts). The map is padded for the panels
  // that stay put, so a preview coming and going does not shift it.
  const layout = useMemo(
    () => cityLayout(view.width, key ? (talking ? "comments" : "open") : previewed ? "preview" : "list"),
    [view.width, key, talking, previewed],
  );
  // An open restaurant pads the map for whichever of its two arrangements
  // reaches further, so the comments opening and closing do not shift it either.
  const sides = useMemo(() => {
    if (!key) return mapSides(view.width, cityLayout(view.width, "list"));
    const alone = cityLayout(view.width, "open");
    const both = cityLayout(view.width, "comments");
    return mapSides(view.width, both.covered > alone.covered ? both : alone);
  }, [view.width, key]);

  const scope: Scope = useMemo(() => {
    const c = cities.data?.find((x) => x.subreddit === route.city);
    return { subreddit: route.city, name: c?.name ?? `r/${route.city}`, short: c?.short ?? route.city };
  }, [cities.data, route.city]);

  // ---- What the map shows ----
  // The map is handed the places of the whole list, as far down as the API
  // gives them, and draws the ones its view has room for: more of them the
  // further in the reader goes (lib/pins.ts). So a row can be on the list
  // and have no pin just now. The row the pointer rests on is drawn while
  // it does, so every row can still be found on the map. It is handed to
  // the map apart from the rest, so that moving the pointer down the rows
  // puts up one pin and leaves the others alone.
  const pointed = hot ?? previewed?.entity_key ?? null;
  const pointedRow = rowOf(pointed);
  const pointedPin: MapPin | null = useMemo(
    () => (inCity && pointedRow?.location
      ? { key: pointedRow.entity_key, rank: null, name: pointedRow.name, lat: pointedRow.location.lat, lng: pointedRow.location.lng, label: pointedRow.name }
      : null),
    [inCity, pointedRow],
  );
  const pins: MapPin[] = useMemo(() => {
    if (!inCity) {
      if (!previewBoard || !previewTop.current || !previewTop.data) return NO_PINS;
      return previewTop.data.items.filter((i) => isRankable(i.rating)).flatMap((i, n) =>
        i.location ? [{ key: i.entity_key, rank: n + 1, name: i.name, lat: i.location.lat, lng: i.location.lng, label: `${n + 1}. ${i.name}` }] : []);
    }
    // A row's own words, for a pin whose row has been read.
    const said = (i: LedgerItem, rank: number) => {
      const m = rowMetric(route.sort, i);
      return `${rank}. ${i.name}, ${m.big} ${m.small}`;
    };
    // A search's answer is short enough to pin whole, in its own order.
    const out: MapPin[] = searching
      ? hits.flatMap((i, n) => (i.location
        ? [{ key: i.entity_key, rank: n + 1, name: i.name, lat: i.location.lat, lng: i.location.lng, label: `${n + 1}. ${i.name}, ${plural(i.people, "person", "people")}` }]
        : []))
      : ranking.pool
        ? ranking.pool.map(([rank, k, name, lat, lng]) => {
          const row = ranking.items[places.get(k) ?? -1];
          return { key: k, rank, name, lat, lng, label: row ? said(row, rank) : `${rank}. ${name}` };
        })
        // The places did not come (or have not yet): the rows read so far.
        : ranking.items.slice(0, PIN_LIMIT).flatMap((i, n) => (i.location
          ? [{ key: i.entity_key, rank: n + 1, name: i.name, lat: i.location.lat, lng: i.location.lng, label: said(i, n + 1) }]
          : []));
    // A place opened from search, or from further down than the map is
    // given, has no pin of its own, but is still somewhere.
    if (item?.location && !out.some((p) => p.key === item.entity_key)) {
      out.push({ key: item.entity_key, rank: null, name: item.name, lat: item.location.lat, lng: item.location.lng, label: item.name });
    }
    return out;
  }, [inCity, previewBoard, previewTop.current, previewTop.data, searching, hits, ranking.pool, ranking.items, places, route.sort, item]);

  const dots = useMemo(
    () => (key && detail.data?.locations && detail.data.locations.length > 1 ? detail.data.locations.slice(1) : NO_DOTS),
    [key, detail.data],
  );

  const target: MapTarget = useMemo(() => {
    if (!inCity) {
      const v = cityView(preview);
      return { id: `home|${preview}`, center: v.center, zoom: v.zoom - (view.phone ? 0.8 : 0.3) };
    }
    if (key) {
      const at = item?.location;
      // No coordinates (or not known yet): hold the map where it is.
      return at ? { id: `place|${route.city}|${key}`, center: [at.lng, at.lat], zoom: PLACE_ZOOM } : { id: `place|${route.city}|${key}|` };
    }
    // The first page only: reading further down the list does not move the
    // map from where the reader has it. A search's
    // answer is framed whole, so every one of its pins is in sight.
    const framed: { entity_key: string; location?: LedgerItem["location"] }[] = searching ? hits : ranking.lead;
    const placed = framed.flatMap((i) => (i.location ? [i.location] : []));
    const bounds = pinBounds(placed, searching);
    // Named by the rows it frames, so the map refits when the list changes and not before.
    if (bounds) return { id: `list|${route.city}|${framed.map((i) => i.entity_key).join("\n")}`, bounds, maxZoom: 13.5 };
    return { id: `city|${route.city}`, ...cityView(route.city) };
  }, [inCity, preview, view.phone, key, item, route.city, searching, hits, ranking.lead]);

  const padding: MapPadding = useMemo(() => {
    if (!inCity) {
      return view.phone
        ? { top: 80, right: 20, bottom: 40, left: 20 }
        : { top: 140, right: 40, bottom: 60, left: Math.round(view.width * 0.38) };
    }
    return view.phone
      ? { top: 56, right: 28, bottom: (peek ? SHEET_PEEK : Math.round(view.height * SHEET)) + 16, left: 28 }
      : { top: 48, right: sides.right, bottom: 48, left: sides.left };
  }, [inCity, view.phone, view.width, view.height, peek, sides]);

  // ---- Moving about ----
  const openPlace = useCallback((place: string) => {
    setHot(null);
    setPeek(false);
    // In the same update as the route, so the preview's panel is the one
    // that grows into the restaurant rather than a new one replacing it.
    hover.cancel();
    go({ place });
  }, [go, hover]);
  const closePlace = useCallback(() => {
    const was = route.place;
    go({ place: null });
    // Back to the row it was opened from, for whoever is using the keyboard.
    if (was) requestAnimationFrame(() => document.querySelector<HTMLElement>(`.row[data-key="${CSS.escape(was)}"]`)?.focus({ preventScroll: true }));
  }, [go, route.place]);
  const openCity = useCallback((city: string) => go({ city }), [go]);
  const pickPin = useCallback((place: string) => {
    if (inCity) openPlace(place);
    else go({ city: preview, place });
  }, [inCity, openPlace, go, preview]);

  useEffect(() => {
    setHot(null);
    hover.cancel();
  }, [route.city, route.sort, route.screen, hover]);

  useEffect(() => {
    const here = [inCity && item && key ? item.name : null, inCity ? scope.name : null].filter(Boolean).join(", ");
    document.title = here ? `${here} | ${BRAND_NAME}` : BRAND_NAME;
  }, [inCity, item, key, scope.name]);

  const grab = view.phone && (
    <button
      type="button" className="panel-grab" aria-expanded={!peek}
      aria-label={peek ? "Show the list" : "Show more of the map"} onClick={() => setPeek((p) => !p)}
    />
  );
  const lit = hot ?? previewed?.entity_key ?? null;
  const widths = { "--board": `${BOARD}px`, "--place-x": `${layout.placeLeft}px`, "--place": `${layout.place}px`, "--comments": `${layout.comments}px` } as CSSProperties;

  return (
    <>
      <div className="map-stage">
        <Suspense fallback={null}>
          <MapView
            target={target} padding={padding} pins={pins} extra={pointedPin} dots={dots} hot={lit} selected={key} live={inCity}
            thin={inCity && !searching} theme={theme}
            onHot={setHot} onPick={pickPin}
          />
        </Suspense>
      </div>

      <Home
        cities={cities.data} pool={wall.pool} citiesError={cities.error} active={preview} onActive={setPreview}
        onOpen={openCity} onPlace={(city, place) => go({ city, place })} onSearch={(city, q) => go({ city, q })}
        hidden={inCity} theme={theme} onTheme={flipTheme}
      />

      {inCity && (
        <div className="city" style={widths}>
          {/* A phone has room for one panel: the restaurant takes the list's place. */}
          {!(view.phone && key) && (
            <aside className={`panel board-panel${key ? " away" : ""}${peek ? " peek" : ""}`} aria-label={scope.name}>
              {grab}
              <Leaderboard
                route={route} go={go} scope={scope} facets={facets.current ? facets.data : null} ranking={ranking} search={search}
                hot={lit} onHot={setHot} onOpen={openPlace} selected={null} hover={hover} theme={theme} onTheme={flipTheme}
              />
            </aside>
          )}
          {key ? (
            <PlacePanels
              mode="open" entityKey={key} item={item} error={!item ? lone.error : null} columns={layout.columns}
              comments={talking} match={match} onComments={setComments} rowTop={0} viewportHeight={view.height} grab={grab} peek={peek} dev={route.dev}
              onOpen={() => openPlace(key)} onClose={closePlace} onHold={hover.hold} onRelease={hover.leave}
              theme={theme} onTheme={flipTheme}
            />
          ) : previewed && shown && (
            <PlacePanels
              mode="preview" entityKey={previewed.entity_key} item={previewed} error={null} columns={false}
              comments={false} onComments={setComments} rowTop={shown.top} viewportHeight={view.height} dev={route.dev}
              onOpen={() => openPlace(previewed.entity_key)} onClose={hover.cancel} onHold={hover.hold} onRelease={hover.leave}
            />
          )}
          <MapCredit />
        </div>
      )}
    </>
  );
}

// Which of a list's pins the map draws. A list runs to thousands of places
// and the map has room for a few dozen pins at a time, so it draws the best
// placed of the ones in view whole, some of the rest small, and more of both
// as the reader zooms in. Pure and free of runtime imports so the rules can
// be tested on their own (frontend/tests).

/** Where a pin's tip is on the screen, in px. */
export interface Spot {
  x: number;
  y: number;
}

/** The part of the map no panel covers. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Two whole pins nearer than this, across and down, lie on each other: a
 *  pin is drawn 28px wide and 36 tall (map/MapView.tsx). */
const PIN_GAP = { x: 30, y: 32 };
/** The same for two small pins, which are drawn at two fifths of the size. */
const DOT_GAP = 14;
/** One whole pin for about this much open map, in px²: a laptop's window
 *  beside the list has room for around fifty, which fills the map without
 *  papering over it. */
const PIN_AREA = 12_000;
const FEWEST = 12;
const MOST = 64;
/** Small pins drawn for every whole one the view has room for. */
const SMALL_PER_PIN = 2;

/** A side of the map padded by more than this has a panel over it; less is
 *  a margin kept clear when the map frames something, with nothing on it. */
const MARGIN_MOST = 64;
/** How near a panel's edge a pin's tip may stand: the padding leaves more
 *  air than this beside a panel, and half a pin is 14px. */
const PANEL_AIR = 16;

/** The part of a map of this size that is in sight: all of it but what the
 *  panels cover, which is what the padding says. */
export function openBox(
  width: number, height: number, padding: { top: number; right: number; bottom: number; left: number },
): Box {
  const taken = (pad: number) => (pad > MARGIN_MOST ? pad - PANEL_AIR : 0);
  return {
    left: taken(padding.left),
    top: taken(padding.top),
    right: width - taken(padding.right),
    bottom: height - taken(padding.bottom),
  };
}

/** How many whole pins a box has room for. */
export function pinBudget(box: Box): number {
  const area = Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);
  return Math.max(FEWEST, Math.min(MOST, Math.round(area / PIN_AREA)));
}

const inBox = (s: Spot, b: Box) => s.x >= b.left && s.x <= b.right && s.y >= b.top && s.y <= b.bottom;

/** Spots kept so far, in cells the size of the gap, so that asking whether
 *  a new one is too near looks at nine cells and not at every spot. */
function spacer(gapX: number, gapY: number) {
  const cells = new Map<number, Spot[]>();
  const cell = (cx: number, cy: number) => cx * 2_097_152 + cy;
  return {
    near(s: Spot): boolean {
      const cx = Math.floor(s.x / gapX);
      const cy = Math.floor(s.y / gapY);
      for (let i = cx - 1; i <= cx + 1; i++) {
        for (let j = cy - 1; j <= cy + 1; j++) {
          for (const o of cells.get(cell(i, j)) ?? []) {
            if (Math.abs(o.x - s.x) < gapX && Math.abs(o.y - s.y) < gapY) return true;
          }
        }
      }
      return false;
    },
    add(s: Spot) {
      const id = cell(Math.floor(s.x / gapX), Math.floor(s.y / gapY));
      const held = cells.get(id);
      if (held) held.push(s);
      else cells.set(id, [s]);
    },
  };
}

/**
 * Which of `spots` to draw, as indexes into it. `spots` are a list's places
 * best first, on screen or off it.
 *
 * Whole pins are spaced over every spot, not only the ones in view, so
 * dragging the map does not change which of two neighbours has the pin;
 * then the best `most` of them inside the box are drawn. Small pins are the
 * best of what is left inside the box that neither lie on each other nor
 * under a whole pin. `keep` is the open place: drawn whole wherever it is
 * and whatever is beside it.
 */
export function pinRoom(spots: Spot[], box: Box, most: number, keep = -1): { whole: number[]; small: number[] } {
  const spaced = spacer(PIN_GAP.x, PIN_GAP.y);
  const whole: number[] = [];
  const is = new Set<number>();
  if (spots[keep]) {
    spaced.add(spots[keep]);
    whole.push(keep);
    is.add(keep);
  }
  let room = most;
  spots.forEach((s, i) => {
    if (i === keep || spaced.near(s)) return;
    spaced.add(s);
    if (room > 0 && inBox(s, box)) {
      whole.push(i);
      is.add(i);
      room--;
    }
  });

  const drawn = whole.map((i) => spots[i]);
  // Touching a whole pin, which stands 36px above its tip and 14 to either
  // side of it; a small one stands 14 above its own and 6 to either side.
  // Clear of each other, each can be pointed at without the other answering.
  const covered = (s: Spot) => drawn.some((w) => Math.abs(w.x - s.x) < 20 && s.y > w.y - 38 && s.y < w.y + 14);
  const dots = spacer(DOT_GAP, DOT_GAP);
  const small: number[] = [];
  for (let i = 0; i < spots.length && small.length < most * SMALL_PER_PIN; i++) {
    const s = spots[i];
    if (is.has(i) || !inBox(s, box) || dots.near(s) || covered(s)) continue;
    dots.add(s);
    small.push(i);
  }
  return { whole, small };
}

/** A list's places for the map (the pins endpoints), shown only when they
 *  answer the same ask as the rows on screen: `asked` is the key the places
 *  were fetched for and `rows` the key of the rows shown. While the next
 *  list loads both are still the last one's, so the map keeps its pins
 *  between two sorts; but places of another map area or sort never number
 *  pins against rows they do not match, since an area's positions are
 *  counted within it (app/routers/ledger.py). Null, and the map pins the
 *  rows read so far, until the two agree. */
export function matchingPool<T>(places: T | null, failed: boolean, asked: string | null, rows: string | null): T | null {
  return places !== null && !failed && rows !== null && asked === rows ? places : null;
}

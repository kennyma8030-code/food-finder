import { useEffect, useRef } from "react";
import { Prefetcher, mayPrefetch } from "../lib/prefetch";
import { HOME_ROUTE } from "../state/route";
import { readRanking } from "./useRanking";

/**
 * Reads each city's default ranking, first page only, while the visitor is
 * on the landing page, so that opening a city draws its list at once. One
 * request at a time, the highlighted city first (lib/prefetch.ts). The
 * answers are kept by the API client for the visit and nowhere else. `on` is
 * whether the landing page is showing and the loading screen has lifted.
 */
export function usePrefetch(cities: readonly string[] | null, active: string, on: boolean): void {
  const reader = useRef<Prefetcher>();
  if (!reader.current) {
    // The request a city opened with nothing chosen makes (useRanking), so the two share one answer.
    reader.current = new Prefetcher((city) => readRanking({ ...HOME_ROUTE, screen: "city", city }, 0));
  }
  const allowed = mayPrefetch((navigator as Navigator & { connection?: { saveData?: boolean } }).connection);
  useEffect(() => {
    reader.current?.update({ cities: cities ?? [], active, on: on && allowed });
  }, [cities, active, on, allowed]);
}

"""The ledger echoes every filter it ranked under, so the frontend can tell a
stale list from a current one (frontend/src/lib/fresh.ts)."""

import unittest
from unittest import mock

from apptest import AppCase

import subreddits
from app import geo, queries


class LedgerEcho(AppCase):
    def test_ledger_echoes_every_filter(self):
        r = self.client.get("/api/ledger?category=top&window=7&cuisine=Pizza&borough=Brooklyn"
                            "&need=value&need=value&flaw=food&topic=%20slice%20&algo=v2").json()
        self.assertEqual((r["category"], r["window_days"], r["algo"], r["topic"]),
                         ("top", 7, "v2", "slice"))
        self.assertEqual((r["cuisine"], r["borough"], r["needs"], r["flaws"]),
                         ("Pizza", "Brooklyn", ["value"], ["food"]))

    def test_no_filters_echo_as_empty(self):
        r = self.client.get("/api/ledger").json()
        self.assertEqual((r["cuisine"], r["borough"], r["needs"], r["flaws"], r["topic"]),
                         (None, None, [], [], None))

    def test_trending_is_refused_like_any_unknown_category(self):
        """Trending was removed; asking for it gets the answer a made-up
        category gets, and no category at all means the most mentioned."""
        gone = self.client.get("/api/ledger?category=trending")
        made_up = self.client.get("/api/ledger?category=nonsense")
        self.assertEqual((gone.status_code, made_up.status_code), (422, 422))
        self.assertEqual(self.client.get("/api/ledger").json()["category"], "top")

    def test_a_list_is_read_a_page_at_a_time(self):
        """Pages by offset never overlap and add up to the whole list, so the
        frontend can scroll to its last place."""
        whole = self.client.get("/api/ledger?category=top&window=7").json()
        keys = [i["entity_key"] for i in whole["items"]]
        self.assertEqual((whole["total"], whole["limit"], whole["offset"]), (len(keys), 50, 0))
        self.assertGreater(len(keys), 1)
        paged = []
        for offset in range(len(keys)):
            page = self.client.get(
                f"/api/ledger?category=top&window=7&limit=1&offset={offset}").json()
            self.assertEqual((page["total"], page["offset"]), (len(keys), offset))
            paged += [i["entity_key"] for i in page["items"]]
        self.assertEqual(paged, keys)
        past_end = self.client.get(f"/api/ledger?category=top&window=7&offset={len(keys)}").json()
        self.assertEqual((past_end["items"], past_end["total"]), ([], len(keys)))

    def test_the_pages_of_a_list_are_cut_from_one_ranking(self):
        """A first page is one limited query and keeps nothing; the first
        page past it ranks the whole list once, and a list with other
        filters is ranked on its own."""
        url = "/api/ledger?category=top&window=7&limit=1"
        with mock.patch.object(queries, "ledger_ranking", wraps=queries.ledger_ranking) as rank:
            first = self.client.get(url).json()
            self.assertEqual((rank.call_count, len(queries.LEDGER_CACHE)), (0, 0))
            second = self.client.get(url + "&offset=1").json()
            self.assertEqual((rank.call_count, len(queries.LEDGER_CACHE)), (1, 1))
            self.client.get(url + "&offset=2")
            # The first page again, now cut from the cached ranking.
            again = self.client.get(url).json()
            self.assertEqual(rank.call_count, 1)
            self.client.get("/api/ledger?category=top&window=14&limit=1&offset=1")
            self.client.get(url + "&offset=1&algo=v2")
            self.assertEqual(rank.call_count, 3)
        self.assertEqual(again, first)
        self.assertNotEqual(first["items"][0]["entity_key"], second["items"][0]["entity_key"])
        # A page cut from the cache is the page the limited query gives.
        queries.LEDGER_CACHE.clear()
        whole =self.client.get("/api/ledger?category=top&window=7").json()
        self.assertEqual(second["items"], whole["items"][1:2])
        self.assertEqual(second["total"], whole["total"])


INSIDE = (-74.1, 40.6, -73.9, 40.8)
BBOX = "bbox=" + ",".join(map(str, INSIDE))


def pinned(keys_in, keys_out):
    """A coordinates lookup with keys_in pinned inside INSIDE and keys_out
    pinned well outside it; anything else has no coordinates."""
    return {subreddits.HOME: {**{k: [[40.7, -74.0, "", ""]] for k in keys_in},
                              **{k: [[41.5, -73.0, "", ""]] for k in keys_out}}}


class LedgerArea(AppCase):
    """?bbox= keeps the places pinned in the map's visible area, picked out of
    the whole city's ranking: same order, same numbers, total the area's."""

    def whole(self, qs="category=top&window=7"):
        return self.client.get(f"/api/ledger?{qs}").json()

    def test_an_area_keeps_its_places_in_the_citys_order(self):
        whole = self.whole()
        keys = [i["entity_key"] for i in whole["items"]]
        self.assertGreaterEqual(len(keys), 3)
        inside, outside = keys[::2], keys[1:-1:2]   # the last odd one has no coordinates
        with mock.patch.object(geo, "_LOCATIONS", pinned(inside, outside)):
            area = self.client.get(f"/api/ledger?category=top&window=7&{BBOX}").json()
        self.assertEqual([i["entity_key"] for i in area["items"]], inside)
        self.assertEqual(area["total"], len(inside))
        self.assertEqual(area["bbox"], list(INSIDE))
        self.assertIsNone(whole["bbox"])
        # The rows are the city list's rows, not a re-ranking of the area.
        by_key = {i["entity_key"]: i for i in whole["items"]}
        for item in area["items"]:
            self.assertEqual({k: v for k, v in item.items() if k not in ("location", "location_count")},
                             {k: v for k, v in by_key[item["entity_key"]].items()
                              if k not in ("location", "location_count")})

    def test_an_area_is_read_a_page_at_a_time_from_one_ranking(self):
        keys = [i["entity_key"] for i in self.whole()["items"]]
        inside = keys[::2]
        queries.LEDGER_CACHE.clear()
        with mock.patch.object(geo, "_LOCATIONS", pinned(inside, [])), \
                mock.patch.object(queries, "ledger_ranking", wraps=queries.ledger_ranking) as rank:
            paged = []
            for offset in range(len(inside) + 1):
                page = self.client.get(
                    f"/api/ledger?category=top&window=7&limit=1&offset={offset}&{BBOX}").json()
                self.assertEqual(page["total"], len(inside))
                paged += [i["entity_key"] for i in page["items"]]
            # Another area of the same list is cut from the same ranking.
            self.client.get("/api/ledger?category=top&window=7&bbox=-80,30,-70,45")
        self.assertEqual(paged, inside)
        self.assertEqual(rank.call_count, 1)

    def test_an_area_with_nothing_in_it_is_an_empty_list(self):
        with mock.patch.object(geo, "_LOCATIONS", {}):
            r = self.client.get(f"/api/ledger?category=top&window=7&{BBOX}").json()
        self.assertEqual((r["items"], r["total"]), ([], 0))

    def test_a_bad_box_is_refused(self):
        for bbox in ("1,2,3", "nan,40,-73,41", "-74,41,-73,40", "170,40,-170,41", "x" * 121):
            with self.subTest(bbox=bbox):
                self.assertEqual(self.client.get(f"/api/ledger?bbox={bbox}").status_code, 422)
                self.assertEqual(self.client.get(f"/api/boards?bbox={bbox}").status_code, 422)


class LedgerAreaPaging(unittest.TestCase):
    """ledger_page's area path without a database: the ranking and the rows
    are stand-ins, so this runs where the database tests skip."""

    RANKED = tuple((k, 10 - n, 0, None) for n, k in enumerate("abcdef"))

    def page(self, within, limit=50, offset=0, gone=()):
        queries.LEDGER_CACHE.clear()

        def rows(conn, sub, chunk, algo, fetch_all):
            return [{"entity_key": r[0]} for r in chunk if r[0] not in gone]
        with mock.patch.object(queries, "facets_version", return_value=1), \
                mock.patch.object(queries, "ledger_ranking", return_value=self.RANKED), \
                mock.patch.object(queries, "ledger_first_page") as first, \
                mock.patch.object(queries, "_ledger_rows", side_effect=rows):
            out, total = queries.ledger_page(None, subreddits.HOME, "top", 7, None, None, [], [],
                                             limit, None, None, offset=offset, within=within)
        self.assertFalse(first.called, "an area's first page is cut from the ranking")
        return [r["entity_key"] for r in out], total

    def test_the_area_keeps_the_rankings_order(self):
        self.assertEqual(self.page(frozenset("fbd")), (["b", "d", "f"], 3))

    def test_pages_and_totals_are_the_areas(self):
        self.assertEqual(self.page(frozenset("bdf"), limit=2), (["b", "d"], 3))
        self.assertEqual(self.page(frozenset("bdf"), limit=2, offset=2), (["f"], 3))
        self.assertEqual(self.page(frozenset("bdf"), limit=2, offset=3), ([], 3))

    def test_a_place_gone_from_the_board_is_topped_up_from_the_area(self):
        self.assertEqual(self.page(frozenset("bdf"), limit=2, gone={"d"}), (["b", "f"], 3))

    def test_an_empty_area(self):
        self.assertEqual(self.page(frozenset()), ([], 0))


class BoardAreaStatement(unittest.TestCase):
    """board_items' area path without a database: the board's order is read
    by key, the area's keys kept, and the page asked for by its keys as a
    bound parameter, never spliced into the SQL."""

    ORDER = ["a", "b", "c", "d", "e"]

    def run_board(self, within, limit=50, offset=0):
        calls = []

        def fetch_all(conn, sql, params):
            calls.append((sql, dict(params)))
            if "keys" not in params:
                return [{"entity_key": k} for k in self.ORDER]
            return [{"entity_key": k} for k in params["keys"]]
        rows, total = queries.board_items(None, subreddits.HOME, "top", 30, None, None, limit, offset,
                                          fetch_all, lambda *a, **k: self.fail("no count needed"),
                                          within=within)
        return [r["entity_key"] for r in rows], total, calls

    def test_the_page_is_the_areas_slice_of_the_boards_order(self):
        keys, total, calls = self.run_board(frozenset("eca"), limit=2)
        self.assertEqual((keys, total), (["a", "c"], 3))
        sql, params = calls[-1]
        self.assertEqual((params["keys"], params["offset"]), (["a", "c"], 0))
        self.assertIn("any(%(keys)s)", sql)
        self.assertNotIn("'a'", sql)
        keys, total, _ = self.run_board(frozenset("eca"), limit=2, offset=2)
        self.assertEqual((keys, total), (["e"], 3))

    def test_a_page_past_the_area_asks_for_no_rows(self):
        keys, total, calls = self.run_board(frozenset("ab"), offset=5)
        self.assertEqual((keys, total, len(calls)), ([], 2, 1))

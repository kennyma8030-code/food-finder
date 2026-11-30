"""The ledger echoes every filter it ranked under, so the frontend can tell a
stale list from a current one (frontend/src/lib/fresh.ts)."""

from unittest import mock

from apptest import AppCase

import subreddits
from app import geo, queries
from app.routers import ledger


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

    def test_the_map_is_given_the_lists_places_in_the_lists_order(self):
        """A pin is a place of the list, numbered as the list numbers it and
        named as its row is; a place with no coordinates keeps its number
        and gets no pin, and the pins stop where the pool does."""
        url = "category=top&window=7"
        items = self.client.get(f"/api/ledger?{url}").json()["items"]
        self.assertGreater(len(items), 2)
        lost = items[1]["entity_key"]
        known = {i["entity_key"]: [[40.7 + n / 100, -74.0, "1 A ST", "Manhattan"], [1.0, 2.0, "", ""]]
                 for n, i in enumerate(items) if i["entity_key"] != lost}
        with mock.patch.dict(geo._LOCATIONS, {subreddits.HOME: known}):
            got = self.client.get(f"/api/ledger/pins?{url}")
            self.assertEqual(got.json(), [[n + 1, i["entity_key"], i["name"], 40.7 + n / 100, -74.0]
                                          for n, i in enumerate(items) if i["entity_key"] != lost])
            self.assertIn("max-age", got.headers["cache-control"])
            with mock.patch.object(ledger, "PIN_POOL", 1):
                self.assertEqual([p[1] for p in self.client.get(f"/api/ledger/pins?{url}").json()],
                                 [items[0]["entity_key"]])
            # Filtered as the list is, and refused as the list is.
            self.assertEqual(self.client.get(f"/api/ledger/pins?{url}&cuisine=Nothing").json(), [])
        self.assertEqual(self.client.get("/api/ledger/pins?window=8").status_code, 422)
        self.assertEqual(self.client.get("/api/ledger/pins?need=value&flaw=value").status_code, 422)

    def test_the_pins_and_the_pages_are_cut_from_one_ranking(self):
        """The map asks for its pins beside the list's first page; a reader
        who then scrolls does not have the list ranked again."""
        url = "category=top&window=7"
        with mock.patch.object(queries, "ledger_ranking", wraps=queries.ledger_ranking) as rank:
            self.client.get(f"/api/ledger/pins?{url}")
            self.client.get(f"/api/ledger?{url}&limit=1&offset=1")
            self.client.get(f"/api/ledger/pins?{url}")
            self.assertEqual(rank.call_count, 1)

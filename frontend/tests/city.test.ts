// Which city a page shows, how that reaches the API, and which cities the
// landing page names and opens. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cityLineup } from "../src/lib/cities.ts";
import { areaWords, cityFromQuery, currentCity, HOME, setCurrentCity, withCity } from "../src/state/city.ts";

test("no subreddit in the URL is New York", () => {
  assert.equal(cityFromQuery(""), HOME);
  assert.equal(cityFromQuery("?view=boards&subreddit="), HOME);
  assert.equal(cityFromQuery("?view=boards&subreddit=FoodLosAngeles"), "FoodLosAngeles");
});

test("every request carries the city, and New York's stay as they were", () => {
  assert.equal(withCity("/api/facets", HOME), "/api/facets");
  assert.equal(withCity("/api/ledger?window=7", HOME), "/api/ledger?window=7");
  assert.equal(withCity("/api/facets", "austinfood"), "/api/facets?subreddit=austinfood");
  assert.equal(withCity("/api/ledger?window=7", "austinfood"), "/api/ledger?window=7&subreddit=austinfood");
  assert.equal(withCity("/api/restaurants/joes%20pizza/mentions?sort=recent", "chicagofood"),
    "/api/restaurants/joes%20pizza/mentions?sort=recent&subreddit=chicagofood");
});

test("a request with no city named is the current city's", () => {
  assert.equal(currentCity(), HOME);
  setCurrentCity("austinfood");
  assert.equal(withCity("/api/facets"), "/api/facets?subreddit=austinfood");
  setCurrentCity(HOME);
  assert.equal(withCity("/api/facets"), "/api/facets");
});

test("only New York has boroughs", () => {
  assert.equal(areaWords(HOME).one, "Borough");
  assert.deepEqual(areaWords("FoodSanDiego"), { one: "Area", all: "All areas" });
});

test("the landing page names all seven cities in the design's order", () => {
  const names = cityLineup([]).map((c) => c.name);
  assert.deepEqual(names, ["New York", "Los Angeles", "San Diego", "Austin", "Chicago", "Denver", "Toronto"]);
});

test("a city opens only when the API lists a board for it; the rest are coming soon", () => {
  const api = ["FoodNYC", "FoodLosAngeles", "austinfood", "chicagofood"].map((subreddit) => ({ subreddit, name: subreddit }));
  const lineup = cityLineup(api);
  assert.deepEqual(lineup.filter((c) => c.board).map((c) => c.subreddit), ["FoodNYC", "FoodLosAngeles", "austinfood", "chicagofood"]);
  assert.deepEqual(lineup.filter((c) => !c.board).map((c) => c.name), ["San Diego", "Denver", "Toronto"]);
  // When the API lists nothing, nothing opens.
  assert.ok(cityLineup([]).every((c) => !c.board));
});

test("a board the lineup does not name is still listed, after the seven", () => {
  const lineup = cityLineup([{ subreddit: "FoodNYC", name: "New York City" }, { subreddit: "FoodPortland", name: "Portland" }]);
  assert.equal(lineup.length, 8);
  assert.deepEqual(lineup[7], { subreddit: "FoodPortland", name: "Portland", board: true });
  // The lineup keeps its own, shorter name for a city the API also lists.
  assert.equal(lineup[0].name, "New York");
});

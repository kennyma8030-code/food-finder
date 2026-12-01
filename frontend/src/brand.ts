/** The product's name, Forkcast. Everything that shows it reads it from
 *  here; the second half is the one drawn in the accent, so the two halves
 *  join with no space between them. */
export const BRAND = { first: "Fork", second: "cast" } as const;

export const BRAND_NAME = `${BRAND.first}${BRAND.second}`;

export const TAGLINE = "Where each city's food subreddit actually eats.";

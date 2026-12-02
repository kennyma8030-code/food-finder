// Which icon a place's map pin carries. The cities label places with some
// ninety cuisines between them, far too many to tell apart at the size of a
// pin, so they are folded into about two dozen kinds: Greek, Turkish and
// Lebanese are all the Mediterranean skewer. Pure, so it can be tested
// (frontend/tests).

export type CuisineKind =
  | "american" | "mexican" | "japanese" | "chinese" | "seasian" | "coffee" | "bakery" | "italian"
  | "european" | "mediterranean" | "pizza" | "latin" | "sandwich" | "korean" | "bar" | "indian"
  | "burger" | "steak" | "seafood" | "chicken" | "vegetarian" | "african" | "other";

const KINDS: Record<Exclude<CuisineKind, "other">, string[]> = {
  american: ["American", "New American", "Soul Food", "Creole/Cajun", "Creole", "Cajun", "Southwestern", "Californian", "Continental", "Australian"],
  mexican: ["Mexican", "Tex-Mex"],
  japanese: ["Japanese"],
  chinese: ["Chinese", "Chinese/Japanese", "Chinese/Cuban"],
  seasian: ["Thai", "Vietnamese", "Filipino", "Indonesian", "Southeast Asian", "Asian/Asian Fusion", "Hawaiian", "Polynesian"],
  coffee: ["Coffee/Tea", "Juice, Smoothies, Fruit Salads", "Bottled Beverages"],
  bakery: ["Bakery Products/Desserts", "Frozen Desserts", "Donuts", "Pancakes/Waffles"],
  italian: ["Italian"],
  european: ["French", "New French", "Spanish", "Tapas", "Irish", "English", "German", "Eastern European", "Polish", "Russian",
    "Scandinavian", "Portuguese", "Czech", "Basque", "Haute Cuisine"],
  mediterranean: ["Mediterranean", "Middle Eastern", "Greek", "Turkish", "Lebanese", "Iranian", "Armenian", "Moroccan", "Egyptian"],
  pizza: ["Pizza"],
  latin: ["Latin American", "Caribbean", "Peruvian", "Brazilian", "Chimichurri"],
  sandwich: ["Sandwiches", "Bagels/Pretzels", "Jewish/Kosher", "Soups", "Soups/Salads/Sandwiches", "Sandwiches/Salads/Mixed Buffet"],
  korean: ["Korean"],
  bar: ["Bar"],
  indian: ["Indian", "Pakistani", "Bangladeshi", "Afghan"],
  burger: ["Hamburgers", "Hotdogs", "Hotdogs/Pretzels"],
  steak: ["Steakhouse", "Barbecue"],
  seafood: ["Seafood"],
  chicken: ["Chicken"],
  vegetarian: ["Vegan", "Vegetarian", "Salads"],
  african: ["African", "Ethiopian"],
};

const BY_LABEL = new Map<string, CuisineKind>(
  (Object.entries(KINDS) as [CuisineKind, string[]][]).flatMap(([kind, labels]) => labels.map((l) => [l.toLowerCase(), kind] as [string, CuisineKind])),
);

/** The kind of place a cuisine label is: "other" for a label not folded
 *  into any (Fusion, Other, one added since) and for no label at all. */
export const cuisineKind = (cuisine: string | null | undefined): CuisineKind =>
  (cuisine && BY_LABEL.get(cuisine.trim().toLowerCase())) || "other";

/** Each kind's icon, as the inside of a 16 by 16 SVG, drawn in the current
 *  colour. Plain filled shapes with no fine detail: on a pin they are about
 *  13px across. A hole is cut with fill-rule evenodd. */
export const CUISINE_ICON: Record<CuisineKind, string> = {
  // A star.
  american: '<path d="M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.4L8 11.2l-3.9 2.2.9-4.4-3.3-3 4.4-.5z"/>',
  // A taco: the shell and its filling above it.
  mexican: '<path d="M2 13a6 6 0 0 1 12 0z"/><circle cx="4.6" cy="5.6" r="1.3"/><circle cx="8" cy="4.2" r="1.4"/><circle cx="11.4" cy="5.6" r="1.3"/>',
  // A rice ball with its strip of seaweed.
  japanese: '<path fill-rule="evenodd" d="M8 1.8c.6 0 1.1.3 1.4.8l4.8 8.4c.6 1-.1 2.3-1.3 2.3H3.1c-1.2 0-1.9-1.3-1.3-2.3l4.8-8.4c.3-.5.8-.8 1.4-.8zM6 9.2v4.1h4V9.2z"/>',
  // A takeout box.
  chinese: '<path d="M2.8 6l2-3.2h6.4l2 3.2z"/><path d="M3.6 7.2h8.8l-.9 7H4.5z"/>',
  // A bowl with chopsticks.
  seasian: '<path d="M1.8 8.4h12.4a6.2 5.6 0 0 1-12.4 0z"/><path d="M8.6 7.2l4.2-6 .9.6-3.7 5.4zM11.6 7.2l2.6-3.4.8.6-2 2.8z"/>',
  // A cup with a handle.
  coffee: '<path d="M2.6 4.5h8.8v5.3a3.4 3.4 0 0 1-3.4 3.4H6a3.4 3.4 0 0 1-3.4-3.4z"/><path fill-rule="evenodd" d="M11 5.4h1.4a2.4 2.4 0 0 1 0 4.8H11zm1.1 1.3v2.2h.3a1.1 1.1 0 0 0 0-2.2z"/>',
  // A cupcake with a cherry.
  bakery: '<circle cx="8" cy="2.4" r="1.2"/><path d="M3.2 8.2a4.8 4.6 0 0 1 9.6 0z"/><path d="M3.8 9.4h8.4l-1.1 5H4.9z"/>',
  // Bow-tie pasta.
  italian: '<path d="M1.6 3.6L7 8l-5.4 4.4zM14.4 3.6L9 8l5.4 4.4z"/><rect x="6.3" y="6.2" width="3.4" height="3.6" rx=".6"/>',
  // A wine glass.
  european: '<path d="M4.2 1.8h7.6c.2 4-1.3 6.6-3.8 6.6S4 5.800 4.200 1.800z"/><rect x="7.300" y="8" width="1.400" height="4.600"/><rect x="4.800" y="12.400" width="6.400" height="1.600" rx=".5"/>',
  // A skewer.
  mediterranean: '<rect x="7.500" y=".800" width="1" height="14.400"/><rect x="4.800" y="2.600" width="6.400" height="2.800" rx=".9"/><rect x="4.800" y="6.400" width="6.400" height="2.800" rx=".9"/><rect x="4.800" y="10.200" width="6.400" height="2.800" rx=".9"/>',
  // A slice with its pepperoni.
  pizza: '<path fill-rule="evenodd" d="M8 14.8L2.200 3.400a13 13 0 0 1 11.600 0zM6.300 5.200a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200zm3.600.800a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM8 9.200a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800z"/>',
  // A chili pepper.
  latin: '<path d="M10.200 3.800c-.3-1.100.2-2.100 1.300-2.400l.4 1c-.5.200-.7.600-.6 1 2.300.800 3.400 3.200 2.400 5.700-1.300 3.200-4.800 5-10.200 5.100 3.700-1.500 5.700-3.500 5.900-6 .100-1.700.200-3.200.800-4.400z"/>',
  // A sandwich: two flat slices and what is between them.
  sandwich: '<path d="M2 5.400a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1.200H2z"/><rect x="2.600" y="7.400" width="10.800" height="1.500"/><path d="M2 9.800h12V11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/>',
  // A hot stone pot with its lid.
  korean: '<rect x="7.100" y="2.600" width="1.800" height="1.600" rx=".4"/><rect x="3.600" y="4.600" width="8.800" height="1.300" rx=".5"/><path d="M3 6.800h10v3a4.200 4.200 0 0 1-4.200 4.200H7.200A4.200 4.200 0 0 1 3 9.800z"/><rect x="1" y="7.300" width="1.700" height="1.500" rx=".4"/><rect x="13.300" y="7.300" width="1.700" height="1.500" rx=".4"/>',
  // A cocktail glass.
  bar: '<path d="M2.200 2.400h11.600L8 8.800z"/><rect x="7.400" y="8" width="1.200" height="4.600"/><rect x="5" y="12.400" width="6" height="1.500" rx=".5"/>',
  // A naan, with its blisters.
  indian: '<path fill-rule="evenodd" d="M8 1.600c3.300 2.700 5.100 5.500 5.100 8.200a5.100 5.100 0 0 1-10.200 0c0-2.700 1.800-5.500 5.100-8.200zM8 5.600a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800zM6.200 9.200a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800zm3.600 0a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800z"/>',
  // A burger: a domed bun, the patty, the bun's foot.
  burger: '<path d="M2 6.800a6 4.600 0 0 1 12 0z"/><rect x="1.600" y="7.800" width="12.800" height="2" rx=".8"/><path d="M2.400 10.800h11.200v.6a2 2 0 0 1-2 2H4.400a2 2 0 0 1-2-2z"/>',
  // A flame, for the grill.
  steak: '<path d="M8 1.400c.6 2.500 4 4.100 4 7.800A4 4 0 0 1 8 13.400a4 4 0 0 1-4-4.200c0-1.600.8-2.700 1.700-3.500.3 1 .8 1.700 1.500 1.900C6.800 5.400 7.200 3.100 8 1.400z"/>',
  // A fish.
  seafood: '<path fill-rule="evenodd" d="M1.200 8c2-3 4.700-4.300 7.300-4.300 2 0 3.700.9 4.700 2.300l1.800-1.600v7.200L13.200 10c-1 1.400-2.700 2.300-4.700 2.300-2.600 0-5.300-1.300-7.300-4.300zm3.800-1.500a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800z"/>',
  // A drumstick.
  chicken: '<circle cx="6.200" cy="6.200" r="4.400"/><path d="M8.600 9.800l1.200-1.200 3.200 3.200-1.200 1.200z"/><circle cx="13.200" cy="11.600" r="1.300"/><circle cx="11.600" cy="13.200" r="1.300"/>',
  // A leaf.
  vegetarian: '<path d="M2.600 13.400C2.600 7 6.800 2.800 13.400 2.600 13.200 9.200 9 13.400 2.600 13.400z"/>',
  // A stew pot under a cone lid.
  african: '<circle cx="8" cy="2.200" r="1.100"/><path d="M8 2.800l4.600 6.400H3.400z"/><path d="M1.800 10h12.400v.8a3.200 3.200 0 0 1-3.200 3.200H5a3.200 3.200 0 0 1-3.200-3.200z"/>',
  // A fork and a knife.
  other: '<path d="M3.400 1.800h.9v3.400h.7V1.800h.9v3.400h.7V1.800h.9v4a1.800 1.800 0 0 1-1.200 1.700v6.700H5V7.500a1.800 1.800 0 0 1-1.200-1.700z"/><path d="M10 1.800c1.800.600 2.700 2.800 2.700 6h-1.300v6.400H10z"/>',
};

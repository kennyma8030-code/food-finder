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
 *  14px across. A hole is cut with fill-rule evenodd, and a thin part (a
 *  handle, a stalk, steam) is a round-ended stroke in the same colour. */
export const CUISINE_ICON: Record<CuisineKind, string> = {
  // A star.
  american: '<path d="M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.4L8 11.2l-3.9 2.2.9-4.4-3.3-3 4.4-.5z"/>',
  // A taco: the folded shell, a seam where it folds, and the filling ruffled along its top.
  mexican: '<path fill-rule="evenodd" d="M1.6 13a6.400 6.400 0 0 1 12.800 0zM3.600 11.700l.9.300a3.800 3.800 0 0 1 7 0l.9-.3a4.700 4.700 0 0 0-8.800 0z"/><circle cx="2.700" cy="9.300" r="1.500"/><circle cx="4.700" cy="6.900" r="1.600"/><circle cx="8" cy="5.800" r="1.700"/><circle cx="11.300" cy="6.900" r="1.600"/><circle cx="13.300" cy="9.300" r="1.500"/>',
  // A rice ball with its strip of seaweed.
  japanese: '<path fill-rule="evenodd" d="M8 1.8c.6 0 1.1.3 1.4.8l4.8 8.4c.6 1-.1 2.3-1.3 2.3H3.1c-1.2 0-1.9-1.3-1.3-2.3l4.8-8.4c.3-.5.8-.8 1.4-.8zM6 9.2v4.1h4V9.2z"/>',
  // A takeout box, a flap open, with chopsticks standing in it.
  chinese: '<path d="M3 6.400h10l-1.200 8H4.200z"/><path d="M7.600 5.200l3.900-4.400M10.400 5.200l3.200-3.400" fill="none" stroke="currentColor" stroke-width="1.200" stroke-linecap="round"/><path d="M3 5.400l1.400-2.200h2.400l-.6 2.200z"/>',
  // A bowl with chopsticks.
  seasian: '<path d="M1.8 8.4h12.4a6.2 5.6 0 0 1-12.4 0z"/><path d="M8.6 7.2l4.2-6 .9.6-3.7 5.4zM11.6 7.2l2.6-3.4.8.6-2 2.8z"/>',
  // A cup with a handle.
  coffee: '<path d="M2.6 4.5h8.8v5.3a3.4 3.4 0 0 1-3.4 3.4H6a3.4 3.4 0 0 1-3.4-3.4z"/><path fill-rule="evenodd" d="M11 5.4h1.4a2.4 2.4 0 0 1 0 4.8H11zm1.1 1.3v2.2h.3a1.1 1.1 0 0 0 0-2.2z"/>',
  // A cupcake with a cherry.
  bakery: '<circle cx="8" cy="2.4" r="1.2"/><path d="M3.2 8.2a4.8 4.6 0 0 1 9.6 0z"/><path d="M3.8 9.4h8.4l-1.1 5H4.9z"/>',
  // Spaghetti wound on a fork: the tines above, three turns of pasta, a loose strand, the handle below.
  italian: '<rect x="5.400" y=".800" width="1.100" height="4" rx=".5"/><rect x="7.450" y=".800" width="1.100" height="4" rx=".5"/><rect x="9.500" y=".800" width="1.100" height="4" rx=".5"/><g transform="rotate(-8 8 7.800)"><rect x="3.800" y="5.200" width="8.400" height="1.500" rx=".75"/><rect x="2.900" y="7.100" width="10.200" height="1.500" rx=".75"/><rect x="3.800" y="9" width="8.400" height="1.500" rx=".75"/></g><path d="M12.300 9.600c1.400.6 1.600 2 .5 3.300" fill="none" stroke="currentColor" stroke-width="1.100" stroke-linecap="round"/><rect x="7.200" y="10.800" width="1.600" height="4.600" rx=".8"/>',
  // A wine glass.
  european: '<path d="M4.2 1.8h7.6c.2 4-1.3 6.6-3.8 6.6S4 5.800 4.200 1.800z"/><rect x="7.300" y="8" width="1.400" height="4.600"/><rect x="4.800" y="12.400" width="6.400" height="1.600" rx=".5"/>',
  // An olive on its sprig: the fruit with its pit hole, and a leaf.
  mediterranean: '<g transform="translate(.9 1.300) scale(.88)"><path fill-rule="evenodd" d="M6.400 5.600c2.800-.5 5.300 1.100 5.700 3.600.4 2.600-1.600 5-4.500 5.400-2.800.5-5.300-1.100-5.700-3.600-.4-2.600 1.600-5 4.500-5.400zM9 9.200a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z"/><path d="M8.200 5.200c.4-2.600 2.600-4 6-3.800-.2 3-2.200 4.600-5.200 4.600z"/></g>',
  // A slice: the crust across the top, then the wedge with its pepperoni.
  pizza: '<path d="M1.300 3.900a14 14 0 0 1 13.400 0l-.9 1.900a12 12 0 0 0-11.600 0z"/><path fill-rule="evenodd" d="M3.300 7a10.500 10.500 0 0 1 9.400 0L8 15.400zM6.500 7.700a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200zm3.300.900a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM8 11a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800z"/>',
  // A chili pepper: a curved pod tapering to a point, under its stalk.
  latin: '<path d="M9 4.600c2.800-.7 5.200.9 5.200 3.600 0 3.900-5 6.400-12 5.900 4.600-1.200 7-3.200 7-5.800 0-1.200-.5-2.500-.2-3.700z"/><path d="M11.300 4c-.1-1.400.5-2.300 1.700-2.700" fill="none" stroke="currentColor" stroke-width="1.400" stroke-linecap="round"/>',
  // A sub: a long roll lying at a slant, split, with its filling ruffled out along the cut.
  sandwich: '<g transform="rotate(-24 8 8)"><path d="M.4 7.300a3 3 0 0 1 3-3h9.200a3 3 0 0 1 3 3z"/><circle cx="2.400" cy="8.500" r="1.100"/><circle cx="4.650" cy="8.500" r="1.100"/><circle cx="6.900" cy="8.500" r="1.100"/><circle cx="9.150" cy="8.500" r="1.100"/><circle cx="11.400" cy="8.500" r="1.100"/><circle cx="13.600" cy="8.500" r="1.100"/><path d="M.5 10.100h15a2.900 2.900 0 0 1-2.900 2.300H3.400A2.900 2.900 0 0 1 .5 10.100z"/></g>',
  // A hot stone pot with its lid.
  korean: '<rect x="7.100" y="2.600" width="1.800" height="1.600" rx=".4"/><rect x="3.600" y="4.600" width="8.800" height="1.300" rx=".5"/><path d="M3 6.800h10v3a4.200 4.200 0 0 1-4.200 4.200H7.200A4.200 4.200 0 0 1 3 9.800z"/><rect x="1" y="7.300" width="1.700" height="1.500" rx=".4"/><rect x="13.300" y="7.300" width="1.700" height="1.500" rx=".4"/>',
  // A cocktail glass.
  bar: '<path d="M2.200 2.400h11.600L8 8.800z"/><rect x="7.400" y="8" width="1.200" height="4.600"/><rect x="5" y="12.400" width="6" height="1.500" rx=".5"/>',
  // A bowl of curry, steaming.
  indian: '<path d="M1.800 8.800h12.400a6.200 5 0 0 1-4.200 4.700v.9H6v-.9a6.200 5 0 0 1-4.200-4.700z"/><path d="M5.800 6.800c-1.300-1.500 1.300-2.500 0-4.200M10.200 6.800c-1.300-1.500 1.300-2.500 0-4.200" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linecap="round"/>',
  // A burger: the domed bun, a ruffle of lettuce, a slice of tomato, the patty, the bun's foot.
  burger: '<path d="M2.200 5.800a5.800 4.200 0 0 1 11.600 0z"/><path d="M1.400 7.200q1.100-1 2.200 0t2.200 0 2.200 0 2.200 0 2.200 0 2.200 0v.9q-1.100 1-2.200 0t-2.200 0-2.200 0-2.200 0-2.200 0-2.200 0z"/><rect x="2.400" y="9.300" width="11.200" height="1" rx=".5"/><rect x="1.800" y="10.900" width="12.400" height="1.800" rx=".8"/><path d="M2.400 13.300h11.200v.3a1.600 1.600 0 0 1-1.600 1.600H4a1.600 1.600 0 0 1-1.600-1.600z"/>',
  // A steak: the cut, its round bone, and a seam of fat.
  steak: '<path fill-rule="evenodd" d="M5 2.600c2.800-1.300 6.400-.6 8.400 1.700 1.800 2.100 1.900 5 .5 7.100-1.300 2-3.700 2.800-5.800 2.300-1.700-.4-2.500-1.600-4-2.400C2.400 10.400 1.500 8.800 1.700 6.800c.2-1.900 1.500-3.400 3.300-4.200zM5.600 5a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM9.700 4.600l-.5.900c1.500.8 2.300 2.300 1.900 4-.2 1-.9 1.800-1.900 2.300l.4.900c1.300-.6 2.200-1.700 2.500-3 .5-2.100-.5-4.100-2.400-5.100z"/>',
  // A fish.
  seafood: '<path fill-rule="evenodd" d="M1.200 8c2-3 4.700-4.300 7.300-4.300 2 0 3.700.9 4.700 2.300l1.800-1.600v7.200L13.200 10c-1 1.400-2.700 2.300-4.700 2.300-2.600 0-5.300-1.300-7.300-4.300zm3.800-1.500a.9.900 0 1 0 0 1.800.9.900 0 0 0 0-1.800z"/>',
  // A drumstick.
  chicken: '<circle cx="6.200" cy="6.200" r="4.400"/><path d="M8.600 9.800l1.200-1.200 3.200 3.200-1.200 1.200z"/><circle cx="13.200" cy="11.600" r="1.300"/><circle cx="11.600" cy="13.200" r="1.300"/>',
  // A seedling: a stem with two leaves.
  vegetarian: '<rect x="7.300" y="7.400" width="1.400" height="7.400" rx=".7"/><path d="M7.700 9.800C4.300 10 2 8 1.800 4.600c3.400-.2 5.700 1.800 5.900 5.200z"/><path d="M8.300 8c-.2-3.600 2.100-6 5.900-6.200.2 3.800-2.100 6.200-5.900 6.200z"/>',
  // A stew pot under a cone lid.
  african: '<circle cx="8" cy="2.200" r="1.100"/><path d="M8 2.800l4.600 6.400H3.400z"/><path d="M1.800 10h12.400v.8a3.200 3.200 0 0 1-3.200 3.200H5a3.200 3.200 0 0 1-3.200-3.200z"/>',
  // A fork and a knife.
  other: '<path d="M3.400 1.800h.9v3.400h.7V1.800h.9v3.400h.7V1.800h.9v4a1.800 1.800 0 0 1-1.200 1.700v6.700H5V7.500a1.800 1.800 0 0 1-1.200-1.700z"/><path d="M10 1.800c1.800.600 2.700 2.800 2.700 6h-1.300v6.400H10z"/>',
};

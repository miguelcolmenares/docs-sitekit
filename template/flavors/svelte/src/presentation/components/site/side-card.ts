// A `.svelte` file has a default export, and the layouts import `{ SideCard }` by name from a path with no extension, as they
// do for the React file. This module is that path: it gives the component its name, and its limit, its helper and its types.
export { default as SideCard, SIDE_CARD_VISIBLE_ROWS, sideCardHasMore } from "./side-card.svelte";
export type { SideCardLink, SideCardRow } from "./side-card.svelte";

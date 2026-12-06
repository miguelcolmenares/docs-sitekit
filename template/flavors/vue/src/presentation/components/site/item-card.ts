// A `.vue` file has a default export, and the layouts import `{ CardGrid, ItemCard }` by name from a path with no extension,
// as they do for the React file, which holds both. `CardGrid` is a component of its own in Vue, so this module is the one
// path that gives each its name.
export { default as ItemCard } from "./item-card.vue";
export { default as CardGrid } from "./card-grid.vue";

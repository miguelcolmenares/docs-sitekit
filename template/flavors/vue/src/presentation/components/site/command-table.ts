// A `.vue` file has a default export, and the layouts import `{ CommandTable }` by name from a path with no extension, as
// they do for the React file. This module is that path: it gives the component its name and its type.
export { default as CommandTable } from "./command-table.vue";
export type { CommandRow } from "./command-table.vue";

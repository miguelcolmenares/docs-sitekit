// A `.svelte` file has a default export, and the layouts import `{ ReferenceTable }` by name from a path with no extension,
// as they do for the React file. This module is that path: it gives the component its name and the type of its rows.
export { default as ReferenceTable } from "./reference-table.svelte";
export type { ReferenceRow } from "./reference-table.svelte";

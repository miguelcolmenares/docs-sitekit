// A `.svelte` file has a default export, and the layouts import `{ SiteFooter }` by name from a path with no extension, as they
// do for the React file. This module is that path: it gives the component its name and its type.
export { default as SiteFooter } from "./site-footer.svelte";
export type { FooterColumn } from "./site-footer.svelte";

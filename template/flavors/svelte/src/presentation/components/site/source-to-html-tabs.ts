// A `.svelte` file has a default export, and `source-to-html.astro` imports `{ SourceToHtmlTabs }` by name from a path
// with no extension, as it does for the React file. This module is that path: it gives the component its name.
export { default as SourceToHtmlTabs } from "./source-to-html-tabs.svelte";

// A `.svelte` file has a default export, and a file imports `{ Button, buttonVariants }` by name from a path with no extension,
// as it does for the React file. This module is that path. `buttonVariants` comes from the file with no framework in it.
export { default as Button } from "./button.svelte";
export { buttonVariants } from "./button-variants";

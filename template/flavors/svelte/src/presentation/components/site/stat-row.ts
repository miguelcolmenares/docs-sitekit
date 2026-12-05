// A `.svelte` file has a default export, and the layouts import `{ StatRow }` by name from a path with no extension, as they
// do for the React file. This module is that path: it gives the component its name, and its limits and type.
export { default as StatRow, STAT_LIMITS } from "./stat-row.svelte";
export type { StatItem } from "./stat-row.svelte";

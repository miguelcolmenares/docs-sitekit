// A `.svelte` file is one component, and `breadcrumb.tsx` holds seven. Each part is a file of its own, and this module is
// the path that a file imports them from, `@/presentation/components/ui/breadcrumb`, by name, as it does for the React file.
export { default as Breadcrumb } from "./breadcrumb.svelte";
export { default as BreadcrumbList } from "./breadcrumb-list.svelte";
export { default as BreadcrumbItem } from "./breadcrumb-item.svelte";
export { default as BreadcrumbLink } from "./breadcrumb-link.svelte";
export { default as BreadcrumbPage } from "./breadcrumb-page.svelte";
export { default as BreadcrumbSeparator } from "./breadcrumb-separator.svelte";
export { default as BreadcrumbEllipsis } from "./breadcrumb-ellipsis.svelte";

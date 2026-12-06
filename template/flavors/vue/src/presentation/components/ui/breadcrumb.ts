// A `.vue` file is one component, and `breadcrumb.tsx` holds seven. Each part is a file of its own, and this module is
// the path that a file imports them from, `@/presentation/components/ui/breadcrumb`, by name, as it does for the React file.
export { default as Breadcrumb } from "./breadcrumb.vue";
export { default as BreadcrumbList } from "./breadcrumb-list.vue";
export { default as BreadcrumbItem } from "./breadcrumb-item.vue";
export { default as BreadcrumbLink } from "./breadcrumb-link.vue";
export { default as BreadcrumbPage } from "./breadcrumb-page.vue";
export { default as BreadcrumbSeparator } from "./breadcrumb-separator.vue";
export { default as BreadcrumbEllipsis } from "./breadcrumb-ellipsis.vue";

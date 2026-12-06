<script setup lang="ts">
// The root of the trail: a `<nav>` named "breadcrumb". Any attribute, such as an `aria-label` that names it in another
// language, goes to the `<nav>` and replaces the default one.
interface Slots {
  /**
   * The list of the trail, a `BreadcrumbList`.
   */
  default?(): unknown;
}

defineSlots<Slots>();
</script>

<template>
  <nav aria-label="breadcrumb" data-slot="breadcrumb"><slot /></nav>
</template>

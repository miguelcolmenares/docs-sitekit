<script setup lang="ts">
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/presentation/components/ui/breadcrumb";

/** The trail from the home page to the current page. The last item is the page itself and has no link. */
interface Props {
  /** The trail, from the home page to the current one. An item with no `href` is the current page. */
  items: readonly { label: string; href?: string }[];
}

const { items } = defineProps<Props>();
</script>

<template>
  <Breadcrumb>
    <BreadcrumbList>
      <template v-for="(item, index) in items" :key="`${item.href ?? 'current'}-${item.label}`">
        <BreadcrumbItem>
          <BreadcrumbLink
            v-if="item.href"
            :href="item.href"
            class-name="inline-flex min-h-11 items-center md:min-h-6"
          >
            {{ item.label }}
          </BreadcrumbLink>
          <BreadcrumbPage v-else>{{ item.label }}</BreadcrumbPage>
        </BreadcrumbItem>
        <BreadcrumbSeparator v-if="index < items.length - 1" />
      </template>
    </BreadcrumbList>
  </Breadcrumb>
</template>

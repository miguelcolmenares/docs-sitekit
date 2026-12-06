<script lang="ts">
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

  const { items }: Props = $props();
</script>

<Breadcrumb>
  <BreadcrumbList>
    {#each items as item, index (`${item.href ?? "current"}-${item.label}`)}
      <BreadcrumbItem>
        {#if item.href}
          <BreadcrumbLink href={item.href} className="inline-flex min-h-11 items-center md:min-h-6"
            >{item.label}</BreadcrumbLink
          >
        {:else}
          <BreadcrumbPage>{item.label}</BreadcrumbPage>
        {/if}
      </BreadcrumbItem>
      {#if index < items.length - 1}
        <BreadcrumbSeparator />
      {/if}
    {/each}
  </BreadcrumbList>
</Breadcrumb>

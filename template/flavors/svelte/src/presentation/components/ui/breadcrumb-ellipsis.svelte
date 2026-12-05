<script lang="ts">
  import { MoreHorizontal } from "@lucide/svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@/infrastructure/cn";

  interface Props extends Omit<HTMLAttributes<HTMLSpanElement>, "children" | "class"> {
    /**
     * Classes added to the ellipsis.
     */
    className?: string;
  }

  const { className, ...rest }: Props = $props();
</script>

<span
  data-slot="breadcrumb-ellipsis"
  role="presentation"
  aria-hidden="true"
  class={cn("flex size-9 items-center justify-center", className)}
  {...rest}
>
  <MoreHorizontal class="size-4" />
  <span class="sr-only">More</span>
</span>

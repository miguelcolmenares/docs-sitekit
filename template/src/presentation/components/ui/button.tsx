import * as React from "react";
import { cn } from "@/infrastructure/cn";
import { Slot } from "radix-ui";
import { buttonVariants, type ButtonVariantProps } from "./button-variants";

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & {
  /**
   * The look of the button.
   *
   * @defaultValue "default"
   */
  variant?: ButtonVariantProps["variant"];
  /**
   * The size of the button. The `icon` sizes are squares for a button that holds only an icon.
   *
   * @defaultValue "default"
   */
  size?: ButtonVariantProps["size"];
  /**
   * Draw the child element instead of a button. It does not work with Astro children, so on an Astro page use
   * `buttonVariants` on the element.
   *
   * @defaultValue false
   */
  asChild?: boolean;
}) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };

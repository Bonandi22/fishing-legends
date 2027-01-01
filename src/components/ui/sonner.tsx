import type { ComponentProps, CSSProperties } from "react";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = ComponentProps<typeof Sonner>;

// Below the HUD, and at the top because the fishing action button lives at the bottom.
const TOP_OFFSET = { top: "calc(env(safe-area-inset-top) + 4rem)" };

const COLORS = {
  "--normal-bg": "hsl(var(--popover))",
  "--normal-border": "hsl(var(--border))",
  "--normal-text": "hsl(var(--popover-foreground))",
} as CSSProperties;

const Toaster = (props: ToasterProps) => (
  <Sonner
    theme="dark"
    position="top-center"
    offset={TOP_OFFSET}
    mobileOffset={TOP_OFFSET}
    style={COLORS}
    toastOptions={{
      classNames: {
        actionButton: "h-8! bg-primary! px-3! text-primary-foreground! pointer-coarse:h-11!",
      },
    }}
    {...props}
  />
);

export { Toaster, toast };

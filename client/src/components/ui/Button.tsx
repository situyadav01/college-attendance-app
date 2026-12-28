import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-fast ease-out-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-55 whitespace-nowrap select-none border",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-fg border-transparent hover:bg-primary-hover active:bg-primary-active shadow-xs",
        secondary: "bg-surface-muted text-fg border-border hover:bg-surface-hover",
        outline: "bg-surface text-fg-secondary border-border-strong hover:bg-surface-hover hover:text-fg shadow-xs",
        ghost: "bg-transparent text-fg-secondary border-transparent hover:bg-surface-muted hover:text-fg shadow-none",
        danger: "bg-danger text-white border-transparent hover:opacity-90 shadow-xs",
        link: "bg-transparent text-primary border-transparent hover:underline p-0 h-auto shadow-none",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-11 px-5 text-sm min-h-[44px]",
        touch: "h-11 px-4 text-sm min-h-[44px]",
        icon: "h-9 w-9 p-0",
        "icon-lg": "h-11 w-11 p-0 min-h-[44px] min-w-[44px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  fullWidth?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, fullWidth, disabled, children, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), fullWidth && "w-full", className)}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  )
);
Button.displayName = "Button";

export { buttonVariants };

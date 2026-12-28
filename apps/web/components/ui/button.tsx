import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[var(--primary)] text-[var(--primary-ink)] shadow-[0_1px_2px_rgba(16,24,40,0.12)] hover:bg-[var(--primary-hover)]",
        outline: "border border-line-strong bg-surface text-ink shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-surface-2",
        ghost: "text-ink-2 hover:bg-[var(--hover)] hover:text-ink",
      },
      size: { default: "h-9 px-3.5", sm: "h-8 px-3 text-[12.5px]" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

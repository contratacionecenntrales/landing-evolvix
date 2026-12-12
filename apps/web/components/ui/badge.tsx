import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("inline-flex h-5 items-center gap-1 rounded-md border border-line-strong bg-surface px-1.5 text-[11.5px] font-medium whitespace-nowrap text-ink", className)} {...props} />;
}

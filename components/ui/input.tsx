import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 w-full min-w-0 rounded-[0.7rem] border border-[var(--app-line)] bg-white px-3 py-2 text-sm text-[var(--app-ink)] shadow-sm outline-none transition placeholder:text-gray-400 focus-visible:border-[var(--app-accent)] focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed disabled:bg-[var(--app-canvas)] disabled:opacity-60 aria-invalid:border-red-500 aria-invalid:ring-2 aria-invalid:ring-red-500/20",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
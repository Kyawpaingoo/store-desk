"use client"

import * as React from "react"
import { cn } from "cn"
import { Progress as ProgressPrimitive } from "radix-ui"

function Progress({
  className,
  value,
  max = 100,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  const isIndeterminate = value === null || value === undefined

  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-muted",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full bg-primary transition-[width] data-[state=indeterminate]:animate-pulse data-[state=indeterminate]:bg-primary/40 motion-reduce:animate-none motion-reduce:transition-none"
        style={{ width: isIndeterminate ? "100%" : `${(value / max) * 100}%` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }

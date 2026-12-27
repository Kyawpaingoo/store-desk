import type { ReactNode } from "react";

interface StockMessageProps {
  title: string;
  text: string;
  isError?: boolean;
  children?: ReactNode;
}

export function StockMessage({
  title,
  text,
  isError = false,
  children,
}: StockMessageProps) {
  return (
    <section
      role={isError ? "alert" : undefined}
      className="flex flex-col items-start gap-3 rounded-lg border p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">{title}</h2>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      {children}
    </section>
  );
}

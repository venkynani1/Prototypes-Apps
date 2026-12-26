import * as React from "react";
import { cn } from "@/lib/utils";

export function Panel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("glass rounded-2xl", className)} {...props} />;
}

export function PanelHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-base font-bold text-text">{title}</h2>
        {description ? <p className="mt-0.5 text-[15px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Badge({
  tone = "muted",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: "muted" | "cyan" | "violet" | "volt" | "spark" | "gold" | "danger" }) {
  const tones = {
    muted: "border-line text-muted",
    cyan: "border-cyan/50 text-cyan bg-cyan/10",
    violet: "border-violet/50 text-violet bg-violet/10",
    volt: "border-volt/50 text-volt bg-volt/10",
    spark: "border-spark/50 text-spark bg-spark/10",
    gold: "border-gold/60 text-gold bg-gold/10",
    danger: "border-danger/60 text-danger bg-danger/10",
  } as const;
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold", tones[tone], className)}
      {...props}
    />
  );
}

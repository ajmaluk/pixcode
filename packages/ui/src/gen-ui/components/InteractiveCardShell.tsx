import type { ReactNode } from "react";

export function InteractiveCardShell({
  title,
  description,
  badge,
  children,
  footer,
}: {
  title: string;
  description: string;
  badge: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="my-3 overflow-hidden rounded-xl border border-card-border bg-card text-ui-base">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <h2 className="text-ui-base font-medium text-foreground">{title}</h2>
          <p className="mt-1 text-ui-base text-foreground-subtle">{description}</p>
        </div>
        <span className="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-ui-sm text-success">
          {badge}
        </span>
      </div>
      <div className="px-4 pb-4 pt-4">{children}</div>
      {footer ? <div className="border-t border-border px-4 py-3">{footer}</div> : null}
    </section>
  );
}

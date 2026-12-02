import type { ComponentProps, ReactNode } from "react";

export function Panel({
  title,
  children,
  tone = "paper",
}: {
  title: string;
  children: ReactNode;
  tone?: "paper" | "ink" | "accent";
}) {
  const tones = {
    paper: "border-line bg-white/70",
    ink: "border-ink bg-ink text-paper",
    accent: "border-accent/40 bg-accent-soft/45",
  };

  return (
    <section className={`rounded-lg border p-4 sm:p-5 ${tones[tone]}`}>
      <h3 className="font-display text-lg leading-6">{title}</h3>
      <div className="mt-3 text-sm leading-6">{children}</div>
    </section>
  );
}

export function Button({
  variant = "solid",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: "solid" | "outline" | "ghost" }) {
  const styles = {
    solid: "bg-ink text-paper hover:bg-ink/85",
    outline: "border border-line bg-white/60 text-ink hover:border-accent/60",
    ghost: "text-ink-soft hover:bg-ink/5 hover:text-ink",
  };
  return (
    <button
      className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-45 ${styles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({
  label,
  className = "",
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1.5 block text-xs tracking-wide text-ink-soft uppercase">{label}</span>
      <input
        className="w-full rounded-md border border-line bg-white/80 px-3 py-2 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
        {...props}
      />
    </label>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex rounded-full border border-accent/30 bg-accent-soft/55 px-2 py-0.5 font-mono text-[11px] text-accent">
      {children}
    </span>
  );
}

export function Log({ items }: { items: string[] }) {
  return (
    <ol className="space-y-1 font-mono text-xs text-ink-soft">
      {items.length === 0 ? <li>等待操作</li> : null}
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>
          <span className="mr-2 text-accent">{String(index + 1).padStart(2, "0")}</span>
          {item}
        </li>
      ))}
    </ol>
  );
}

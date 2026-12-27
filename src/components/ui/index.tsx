import * as Dialog from "@radix-ui/react-dialog";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X, Search } from "lucide-react";
import { cva } from "class-variance-authority";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
const buttonVariants = cva("btn", {
  variants: {
    variant: {
      default: "btn-primary",
      secondary: "btn-secondary",
      ghost: "btn-ghost",
      danger: "btn-danger",
    },
  },
  defaultVariants: { variant: "secondary" },
});
export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "default" | "secondary" | "ghost" | "danger";
  }
>(({ className, variant, ...props }, ref) => (
  <button
    ref={ref}
    className={twMerge(clsx(buttonVariants({ variant }), className))}
    {...props}
  />
));
Button.displayName = "Button";
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
const severityTone: Record<string, string> = {
  Critical: "red",
  P1: "red",
  Warning: "amber",
  P2: "amber",
  Info: "blue",
  P3: "blue",
};
export function SeverityBadge({ severity }: { severity: string }) {
  return <Badge tone={severityTone[severity] ?? "neutral"}>{severity}</Badge>;
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
  id,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={`panel ${className}`} id={id}>
      {title && (
        <div className="panel-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="actions">{actions}</div>
    </div>
  );
}
export function Toolbar({
  children,
  label,
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <div className="toolbar" aria-label={label}>
      {children}
    </div>
  );
}
export function FilterBar({
  children,
  label = "Filters",
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <div className="filterbar" role="group" aria-label={label}>
      {children}
    </div>
  );
}
export function DataTable({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`table-wrap ${className}`.trim()}>
      <table>{children}</table>
    </div>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  options: string[];
}) {
  return (
    <select
      aria-label={label}
      title={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
}
export { TimeRangeSelect } from "./TimeRangeSelect";
export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-input">
      <Search size={16} />
      <input
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="modal-content">
          <div className="panel-heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" aria-label="Close dialog">
                <X size={18} />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted">
            {description || "Configure this local demonstration workspace."}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Empty({
  title = "No results",
  description = "Try changing your search or filters.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="empty">
      <Search size={26} />
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
export function LoadingState({
  label = "Loading workspace",
  bars = true,
}: {
  label?: string;
  bars?: boolean;
}) {
  return (
    <div
      className={bars ? "skeleton" : "skeleton skeleton-compact"}
      role="status"
      aria-label={label}
    >
      {bars && (
        <>
          <div />
          <div />
          <div />
        </>
      )}
      {!bars && label}
    </div>
  );
}
export function Skeleton() {
  return <LoadingState />;
}
export function ErrorState({
  title,
  description,
  action,
}: {
  title?: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="error-state" role="alert">
      {title && <h1>{title}</h1>}
      <p>{description}</p>
      {action}
    </div>
  );
}
export function StaleBanner({ children }: { children: ReactNode }) {
  return (
    <div className="stale-banner">{children}</div>
  );
}

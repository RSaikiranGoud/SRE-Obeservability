import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import type { DashboardVariable } from "../../types";

export function VariableSelect({
  variable,
  onChange,
}: {
  variable: DashboardVariable;
  onChange: (selected: string[]) => void;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = root.current;
    if (!details) return;
    const close = (event: PointerEvent) => {
      if (details.open && !details.contains(event.target as Node))
        details.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") details.open = false;
    };
    const onToggle = () => {
      if (!details.open) return;
      document
        .querySelectorAll<HTMLDetailsElement>(
          "details.variable-select[open], details.panel-menu[open]",
        )
        .forEach((node) => {
          if (node !== details) node.open = false;
        });
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    details.addEventListener("toggle", onToggle);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
      details.removeEventListener("toggle", onToggle);
    };
  }, []);
  return (
    <details className="variable-select" ref={root}>
      <summary aria-label={`${variable.name}: ${variable.selected.join(", ")}`}>
        <span>{variable.name}</span>
        <strong>
          {variable.selected.includes("All")
            ? "All"
            : variable.selected.join(", ") || "Select"}
        </strong>
        <ChevronDown size={12} />
      </summary>
      <div className="variable-options">
        {variable.values.map((value) => (
          <label key={value}>
            <input
              type="checkbox"
              checked={variable.selected.includes(value)}
              onChange={(e) => {
                if (value === "All") {
                  onChange(e.target.checked ? ["All"] : []);
                  return;
                }
                const selected = variable.selected.filter(
                  (x) => x !== "All" && x !== value,
                );
                onChange(
                  e.target.checked
                    ? variable.multi === false
                      ? [value]
                      : [...selected, value]
                    : selected,
                );
              }}
            />
            {variable.optionLabels?.[value] ?? value}
          </label>
        ))}
        <small>
          {!variable.values.length
            ? "No exported options available"
            : variable.multi === false
              ? "Single selection"
              : "Multiple values supported"}
        </small>
      </div>
    </details>
  );
}

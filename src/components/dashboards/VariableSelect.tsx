import { ChevronDown } from "lucide-react";
import type { DashboardVariable } from "../../types";
export function VariableSelect({
  variable,
  onChange,
}: {
  variable: DashboardVariable;
  onChange: (selected: string[]) => void;
}) {
  return (
    <details className="variable-select">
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

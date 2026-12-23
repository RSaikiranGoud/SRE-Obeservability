import { Plus, X } from "lucide-react";
import { Button, Select } from "../../components/ui";
import { metrics } from "../../services/mock/data";
import {
  builderFunctions,
  builderGroups,
  builderRanges,
  buildPromql,
  labelCatalog,
  labelOperators,
  type QueryBuilderState,
} from "./promqlBuilder";

export function QueryBuilder({
  value,
  onChange,
}: {
  value: QueryBuilderState;
  onChange: (next: QueryBuilderState) => void;
}) {
  const names = Object.keys(labelCatalog);
  return (
    <div className="query-builder">
      <label>
        Metric
        <Select
          label="Metric"
          value={value.metric}
          onChange={(metric) => onChange({ ...value, metric })}
          options={metrics}
        />
      </label>
      <div className="query-builder-labels">
        <div className="row-between">
          <strong>Label filters</strong>
          <Button
            onClick={() =>
              onChange({
                ...value,
                labels: [
                  ...value.labels,
                  { name: "instance", operator: "=", value: "worker-03" },
                ],
              })
            }
          >
            <Plus size={14} /> Add label
          </Button>
        </div>
        {value.labels.length === 0 && (
          <p className="muted">No label filters. The query returns every series.</p>
        )}
        {value.labels.map((filter, index) => (
          <div className="query-builder-row" key={`${filter.name}-${index}`}>
            <Select
              label={`Label name ${index + 1}`}
              value={filter.name}
              options={names}
              onChange={(name) =>
                onChange({
                  ...value,
                  labels: value.labels.map((item, i) =>
                    i === index
                      ? {
                          ...item,
                          name,
                          value: labelCatalog[name]?.[0] ?? item.value,
                        }
                      : item,
                  ),
                })
              }
            />
            <Select
              label={`Label operator ${index + 1}`}
              value={filter.operator}
              options={[...labelOperators]}
              onChange={(operator) =>
                onChange({
                  ...value,
                  labels: value.labels.map((item, i) =>
                    i === index
                      ? { ...item, operator: operator as typeof item.operator }
                      : item,
                  ),
                })
              }
            />
            <Select
              label={`Label value ${index + 1}`}
              value={
                labelCatalog[filter.name]?.includes(filter.value)
                  ? filter.value
                  : (labelCatalog[filter.name]?.[0] ?? filter.value)
              }
              options={labelCatalog[filter.name] ?? [filter.value]}
              onChange={(next) =>
                onChange({
                  ...value,
                  labels: value.labels.map((item, i) =>
                    i === index ? { ...item, value: next } : item,
                  ),
                })
              }
            />
            <Button
              variant="ghost"
              aria-label={`Remove label ${index + 1}`}
              onClick={() =>
                onChange({
                  ...value,
                  labels: value.labels.filter((_, i) => i !== index),
                })
              }
            >
              <X size={14} />
            </Button>
          </div>
        ))}
      </div>
      <div className="query-builder-ops">
        <label>
          Function
          <Select
            label="Query function"
            value={value.fn}
            options={[...builderFunctions]}
            onChange={(fn) =>
              onChange({ ...value, fn: fn as QueryBuilderState["fn"] })
            }
          />
        </label>
        {(value.fn === "rate" || value.fn === "increase") && (
          <label>
            Range
            <Select
              label="Range vector"
              value={value.range}
              options={[...builderRanges]}
              onChange={(range) =>
                onChange({
                  ...value,
                  range: range as QueryBuilderState["range"],
                })
              }
            />
          </label>
        )}
        <label>
          Group by
          <Select
            label="Group by"
            value={value.groupBy}
            options={[...builderGroups]}
            onChange={(groupBy) =>
              onChange({
                ...value,
                groupBy: groupBy as QueryBuilderState["groupBy"],
              })
            }
          />
        </label>
      </div>
      <p className="query-builder-preview">
        <span>PromQL</span>
        <code>{buildPromql(value)}</code>
      </p>
    </div>
  );
}

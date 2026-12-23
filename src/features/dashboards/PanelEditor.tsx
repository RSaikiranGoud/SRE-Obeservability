import { useEffect, useRef, useState, type ReactNode } from "react";
import { Sparkles, X } from "lucide-react";
import { Badge, Button, Select } from "../../components/ui";
import {
  PanelVisual,
  reductions,
} from "../../components/dashboards/PanelVisual";
import { defaultQuery, visualizations } from "../../services/mock/data";
import type {
  ColorPalette,
  DashboardPanel,
  DashboardVariable,
  PanelDisplay,
  PanelOverride,
  PanelTransform,
  Reduction,
  Visualization,
} from "../../types";
import { paletteColors, paletteNames } from "./panelOptions";
import { QueryBuilder } from "../explorer/QueryBuilder";
import {
  builderFromQuery,
  buildPromql,
  defaultBuilderState,
} from "../explorer/promqlBuilder";
import {
  emptyTransform,
  transformNames,
} from "./panelTransforms";
import {
  standardUnits,
  unitChoice,
  unitLabel,
  unitSuffix,
} from "./panelUnits";

function optionalNumber(value: string) {
  return value.trim() === "" ? undefined : Number(value);
}

export function PanelQuery({
  panel,
  sources,
  queryResult,
  onQueryResult,
  onChange,
}: {
  panel: DashboardPanel;
  sources: string[];
  queryResult: string;
  onQueryResult: (value: string) => void;
  onChange: (patch: Partial<DashboardPanel>) => void;
}) {
  const [builder, setBuilder] = useState(false);
  const [builderState, setBuilderState] = useState(defaultBuilderState);
  return (
    <div className="panel-query">
      <div className="row-between">
        <h3>
          Query A <Badge>PromQL</Badge>
        </h3>
        <div className="row">
          <Select
            label="Panel source"
            value={panel.source}
            onChange={(source) => onChange({ source })}
            options={["Prometheus / prod", "Thanos"]}
          />
          {!panel.fixture && !panel.targets && (
            <div className="segmented">
              <Button
                className={builder ? "selected" : ""}
                onClick={() => {
                  const next = builderFromQuery(panel.query);
                  setBuilderState(next);
                  onChange({ query: buildPromql(next) });
                  setBuilder(true);
                }}
              >
                Builder
              </Button>
              <Button
                className={!builder ? "selected" : ""}
                onClick={() => setBuilder(false)}
              >
                PromQL
              </Button>
            </div>
          )}
        </div>
      </div>
      {panel.fixture ? (
        <div className="form-stack">
          <p>This panel uses a bundled demo fixture.</p>
          <Button
            onClick={() =>
              onChange({
                fixture: undefined,
                query: panel.query || defaultQuery,
              })
            }
          >
            Switch to PromQL
          </Button>
        </div>
      ) : panel.targets ? (
        <div className="form-stack">
          <h3>Grafana query targets</h3>
          {panel.targets.map((target, index) => (
            <div key={index}>
              <label>
                PromQL {target.id}
                <textarea
                  className="code-input"
                  value={target.expression}
                  onChange={(event) => {
                    const targets = panel.targets!.map((item, i) =>
                      i === index
                        ? { ...item, expression: event.target.value }
                        : item,
                    );
                    onChange({
                      targets,
                      query: targets[0]?.expression ?? "",
                    });
                  }}
                />
              </label>
              <label>
                Source for {target.id}
                <Select
                  label={`Source for ${target.id}`}
                  value={target.source}
                  options={[...new Set([target.source, ...sources])]}
                  onChange={(source) =>
                    onChange({
                      targets: panel.targets!.map((item, i) =>
                        i === index ? { ...item, source } : item,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Alias for {target.id}
                <input
                  value={target.alias}
                  onChange={(event) =>
                    onChange({
                      targets: panel.targets!.map((item, i) =>
                        i === index
                          ? { ...item, alias: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Mode for {target.id}
                <Select
                  label={`Mode for ${target.id}`}
                  value={target.mode}
                  options={["range", "instant", "both"]}
                  onChange={(mode) =>
                    onChange({
                      targets: panel.targets!.map((item, i) =>
                        i === index
                          ? { ...item, mode: mode as typeof target.mode }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={target.hidden}
                  onChange={(event) =>
                    onChange({
                      targets: panel.targets!.map((item, i) =>
                        i === index
                          ? { ...item, hidden: event.target.checked }
                          : item,
                      ),
                    })
                  }
                />{" "}
                Hide {target.id}
              </label>
            </div>
          ))}
          {!panel.targets.length && (
            <Button
              onClick={() =>
                onChange({
                  targets: [
                    {
                      id: "A",
                      expression: "",
                      alias: "",
                      source: sources[0] ?? "",
                      mode: "range",
                      hidden: false,
                    },
                  ],
                })
              }
            >
              Add PromQL target
            </Button>
          )}
        </div>
      ) : builder ? (
        <>
          <QueryBuilder
            value={builderState}
            onChange={(next) => {
              setBuilderState(next);
              onChange({ query: buildPromql(next) });
            }}
          />
          <div className="query-actions">
            <Button
              onClick={() =>
                onQueryResult(
                  panel.query.trim()
                    ? "Demo query complete · 3 series · 30s resolution"
                    : "Enter a query first.",
                )
              }
            >
              Run query
            </Button>
            {queryResult && <small role="status">{queryResult}</small>}
          </div>
        </>
      ) : (
        <>
          <textarea
            className="code-input"
            aria-label="Panel query"
            rows={3}
            value={panel.query}
            onChange={(event) => onChange({ query: event.target.value })}
          />
          <div className="query-actions">
            <Button
              onClick={() =>
                onQueryResult(
                  panel.query.trim()
                    ? "Demo query complete · 3 series · 30s resolution"
                    : "Enter a query first.",
                )
              }
            >
              Run query
            </Button>
            {queryResult && <small role="status">{queryResult}</small>}
          </div>
        </>
      )}
    </div>
  );
}

function DesignSection({
  title,
  open = false,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="design-section" open={open}>
      <summary>{title}</summary>
      <div className="design-section-body">{children}</div>
    </details>
  );
}

export function PanelDesign({
  panel,
  onChange,
  onDisplay,
  onSuggest,
}: {
  panel: DashboardPanel;
  onChange: (patch: Partial<DashboardPanel>) => void;
  onDisplay: (patch: PanelDisplay) => void;
  onSuggest: () => void;
}) {
  const display = panel.display ?? {};
  const overrides = display.overrides ?? [];
  const transforms = display.transforms ?? [];
  const chart = ["Time series", "Area chart"].includes(panel.visualization);
  const unit = unitChoice(panel.unit);
  function setTransform(index: number, patch: Partial<PanelTransform>) {
    onDisplay({
      transforms: transforms.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  }
  function setOverride(index: number, patch: Partial<PanelOverride>) {
    onDisplay({
      overrides: overrides.map((rule, i) =>
        i === index ? { ...rule, ...patch } : rule,
      ),
    });
  }
  return (
    <>
      <DesignSection title="Panel" open>
        <label>
          Panel title
          <input
            value={panel.title}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            value={panel.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </label>
        <label>
          Visualisation
          <Select
            label="Visualization type"
            value={panel.visualization}
            onChange={(visualization) =>
              onChange({ visualization: visualization as Visualization })
            }
            options={visualizations}
          />
        </label>
      </DesignSection>
      <DesignSection title="Standard options" open>
        <div className="form-two">
          <label>
            Units
            <Select
              label="Units"
              value={standardUnits.find((item) => item.id === unit)?.label ?? "Custom"}
              options={standardUnits.map((item) => item.label)}
              onChange={(label) => {
                const next = standardUnits.find((item) => item.label === label);
                onChange({
                  unit:
                    next?.id === "custom"
                      ? panel.unit && unitChoice(panel.unit) === "custom"
                        ? panel.unit
                        : ""
                      : next?.id === "none" || !next
                        ? ""
                        : next.id,
                });
              }}
            />
          </label>
          <label>
            Decimals
            <input
              type="number"
              min={0}
              max={5}
              value={panel.decimals}
              onChange={(event) =>
                onChange({ decimals: Number(event.target.value) })
              }
            />
          </label>
        </div>
        {unit === "custom" && (
          <label>
            Custom unit
            <input
              aria-label="Custom unit"
              value={panel.unit}
              onChange={(event) => onChange({ unit: event.target.value })}
            />
          </label>
        )}
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={display.unitOnAxis !== false}
            onChange={(event) => onDisplay({ unitOnAxis: event.target.checked })}
          />{" "}
          Use the same unit on axis and graph
        </label>
        <label>
          Display name
          <input
            aria-label="Series display name"
            value={display.displayName ?? ""}
            onChange={(event) =>
              onDisplay({
                displayName: event.target.value || undefined,
              })
            }
          />
        </label>
        {[
          "Stat",
          "Gauge",
          "Bar gauge",
          "Bar chart",
          "Table",
          "Pie",
          "Donut",
        ].includes(panel.visualization) && (
          <label>
            Series reduction
            <Select
              label="Series reduction"
              value={reductions[display.reduction ?? "latest"]}
              options={Object.values(reductions)}
              onChange={(label) =>
                onDisplay({
                  reduction: (Object.keys(reductions) as Reduction[]).find(
                    (key) => reductions[key] === label,
                  ),
                })
              }
            />
          </label>
        )}
        {["Gauge", "Bar gauge", "Bar chart"].includes(panel.visualization) && (
          <div className="form-two">
            <label>
              Minimum
              <input
                type="number"
                value={display.min ?? 0}
                onChange={(event) =>
                  onDisplay({ min: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Maximum
              <input
                type="number"
                value={display.max ?? 100}
                onChange={(event) =>
                  onDisplay({ max: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Warning threshold
              <input
                type="number"
                value={display.warning ?? 70}
                onChange={(event) =>
                  onDisplay({ warning: Number(event.target.value) })
                }
              />
            </label>
          </div>
        )}
        {panel.visualization === "Stat" && (
          <label>
            Baseline (optional)
            <input
              type="number"
              value={display.baseline ?? ""}
              onChange={(event) =>
                onDisplay({
                  baseline: optionalNumber(event.target.value),
                })
              }
            />
          </label>
        )}
        {["Bar chart", "Bar gauge"].includes(panel.visualization) && (
          <label>
            Ranking
            <Select
              label="Ranking"
              value={
                display.descending === undefined
                  ? "Series order"
                  : display.descending
                    ? "Highest first"
                    : "Lowest first"
              }
              options={["Series order", "Highest first", "Lowest first"]}
              onChange={(value) =>
                onDisplay({
                  descending:
                    value === "Series order"
                      ? undefined
                      : value === "Highest first",
                })
              }
            />
          </label>
        )}
        {panel.visualization === "Bar chart" && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={display.horizontal ?? false}
              onChange={(event) =>
                onDisplay({ horizontal: event.target.checked })
              }
            />{" "}
            Horizontal bars
          </label>
        )}
      </DesignSection>
      {chart && (
        <DesignSection title="Axis" open>
          <label>
            X axis label
            <input
              aria-label="X axis label"
              value={display.xAxisLabel ?? "Time"}
              onChange={(event) =>
                onDisplay({ xAxisLabel: event.target.value })
              }
            />
          </label>
          <label>
            Y axis label
            <input
              aria-label="Y axis label"
              value={
                display.yAxisLabel ??
                (display.unitOnAxis === false ? "" : unitSuffix(panel.unit) || unitLabel(panel.unit))
              }
              onChange={(event) =>
                onDisplay({ yAxisLabel: event.target.value })
              }
            />
          </label>
          <div className="form-two">
            <label>
              Y min
              <input
                aria-label="Y axis minimum"
                type="number"
                value={display.yMin ?? ""}
                onChange={(event) =>
                  onDisplay({ yMin: optionalNumber(event.target.value) })
                }
              />
            </label>
            <label>
              Y max
              <input
                aria-label="Y axis maximum"
                type="number"
                value={display.yMax ?? ""}
                onChange={(event) =>
                  onDisplay({ yMax: optionalNumber(event.target.value) })
                }
              />
            </label>
          </div>
          <label>
            X axis rotation
            <Select
              label="X axis rotation"
              value={String(display.xAxisRotate ?? 0)}
              options={["0", "30", "45", "90"]}
              onChange={(value) => onDisplay({ xAxisRotate: Number(value) })}
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={display.showGrid !== false}
              onChange={(event) => onDisplay({ showGrid: event.target.checked })}
            />{" "}
            Show grid
          </label>
          <Button
            onClick={() =>
              onDisplay({
                xAxisLabel: "Time",
                yAxisLabel:
                  display.unitOnAxis === false
                    ? ""
                    : unitSuffix(panel.unit) || unitLabel(panel.unit),
                yMin: undefined,
                yMax: undefined,
                showGrid: true,
                xAxisRotate: 0,
              })
            }
          >
            Reset axis defaults
          </Button>
        </DesignSection>
      )}
      {chart && (
        <DesignSection title="Graph styles" open>
          <label>
            Line width
            <input
              aria-label="Line width"
              type="number"
              min={1}
              max={6}
              step={0.25}
              value={display.lineWidth ?? 1.75}
              onChange={(event) =>
                onDisplay({ lineWidth: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Fill opacity
            <input
              aria-label="Fill opacity"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={display.fillOpacity ?? 0.12}
              onChange={(event) =>
                onDisplay({ fillOpacity: Number(event.target.value) })
              }
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={display.showPoints ?? false}
              onChange={(event) =>
                onDisplay({ showPoints: event.target.checked })
              }
            />{" "}
            Show points
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={display.connectGaps ?? false}
              onChange={(event) =>
                onDisplay({ connectGaps: event.target.checked })
              }
            />{" "}
            Connect missing samples
          </label>
          <Button
            onClick={() =>
              onDisplay({
                lineWidth: 1.75,
                fillOpacity: 0.12,
                showPoints: false,
                connectGaps: false,
              })
            }
          >
            Reset graph defaults
          </Button>
        </DesignSection>
      )}
      <DesignSection title="Colours" open>
        <label>
          Colour palette
          <Select
            label="Colour palette"
            value={display.palette ?? "Sentinel"}
            options={paletteNames}
            onChange={(palette) =>
              onDisplay({ palette: palette as ColorPalette })
            }
          />
        </label>
        <div className="palette-swatches" aria-hidden="true">
          {paletteColors(display.palette, "dark").map((color) => (
            <i key={color} style={{ background: color }} />
          ))}
        </div>
        <Button onClick={() => onDisplay({ palette: "Sentinel" })}>
          Reset colour defaults
        </Button>
      </DesignSection>
      <DesignSection title="Legend">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={panel.legend}
            onChange={(event) => onChange({ legend: event.target.checked })}
          />{" "}
          Show legend
        </label>
        <label>
          Legend placement
          <Select
            label="Legend placement"
            value={
              display.legendPlacement === "bottom"
                ? "Bottom"
                : display.legendPlacement === "hidden"
                  ? "Hidden"
                  : "Right"
            }
            options={["Bottom", "Right", "Hidden"]}
            onChange={(value) =>
              onDisplay({
                legendPlacement:
                  value === "Right"
                    ? "right"
                    : value === "Hidden"
                      ? "hidden"
                      : "bottom",
              })
            }
          />
        </label>
      </DesignSection>
      <DesignSection title="Thresholds">
        <label>
          Critical threshold
          <input
            type="number"
            value={panel.threshold}
            onChange={(event) =>
              onChange({ threshold: Number(event.target.value) })
            }
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={display.showThresholds !== false}
            onChange={(event) =>
              onDisplay({ showThresholds: event.target.checked })
            }
          />{" "}
          Show threshold line
        </label>
      </DesignSection>
      <DesignSection title="Overrides">
        {overrides.map((rule, index) => (
          <div className="override-rule" key={index}>
            <label>
              Series matcher
              <input
                aria-label={`Override matcher ${index + 1}`}
                value={rule.matcher}
                onChange={(event) =>
                  setOverride(index, { matcher: event.target.value })
                }
              />
            </label>
            <label>
              Display name
              <input
                aria-label={`Override display name ${index + 1}`}
                value={rule.displayName ?? ""}
                onChange={(event) =>
                  setOverride(index, {
                    displayName: event.target.value || undefined,
                  })
                }
              />
            </label>
            <label>
              Colour
              <input
                aria-label={`Override colour ${index + 1}`}
                type="color"
                value={rule.color ?? "#8b82f0"}
                onChange={(event) =>
                  setOverride(index, { color: event.target.value })
                }
              />
            </label>
            <Button
              variant="ghost"
              onClick={() =>
                onDisplay({
                  overrides: overrides.filter((_, i) => i !== index),
                })
              }
            >
              Remove override
            </Button>
          </div>
        ))}
        <Button
          onClick={() =>
            onDisplay({
              overrides: [...overrides, { matcher: "" }],
            })
          }
        >
          Add override
        </Button>
      </DesignSection>
      <DesignSection title="Transformations" open>
        <label>
          Transformation
          <Select
            label="Data transformation"
            value={panel.transform}
            onChange={(transform) => onChange({ transform })}
            options={["None", "Reduce to last value", "Rate of change"]}
          />
        </label>
        {transforms.map((transform, index) => (
          <div className="override-rule" key={`${transform.id}-${index}`}>
            <strong>{transformNames[transform.id]}</strong>
            {(transform.id === "labelsToFields" ||
              transform.id === "fieldsToLabels" ||
              transform.id === "groupBy") && (
              <label>
                Field
                <Select
                  label={`Transform field ${index + 1}`}
                  value={transform.field ?? (transform.id === "groupBy" ? "prefix" : "instance")}
                  options={["instance", "prefix", "name"]}
                  onChange={(field) => setTransform(index, { field })}
                />
              </label>
            )}
            {(transform.id === "hide" || transform.id === "rename") && (
              <label>
                Matcher
                <input
                  aria-label={`Transform matcher ${index + 1}`}
                  value={transform.matcher ?? ""}
                  onChange={(event) =>
                    setTransform(index, { matcher: event.target.value })
                  }
                />
              </label>
            )}
            {transform.id === "rename" && (
              <label>
                Display name
                <input
                  aria-label={`Transform display name ${index + 1}`}
                  value={transform.displayName ?? ""}
                  onChange={(event) =>
                    setTransform(index, { displayName: event.target.value })
                  }
                />
              </label>
            )}
            {(transform.id === "reduce" || transform.id === "groupBy") && (
              <label>
                Reduction
                <Select
                  label={`Transform reduction ${index + 1}`}
                  value={
                    reductions[
                      transform.reduction ??
                        (transform.id === "groupBy" ? "average" : "latest")
                    ]
                  }
                  options={Object.values(reductions)}
                  onChange={(label) =>
                    setTransform(index, {
                      reduction: (Object.keys(reductions) as Reduction[]).find(
                        (key) => reductions[key] === label,
                      ),
                    })
                  }
                />
              </label>
            )}
            {transform.id === "sortBy" && (
              <label>
                Order
                <Select
                  label={`Transform order ${index + 1}`}
                  value={transform.descending === false ? "Lowest first" : "Highest first"}
                  options={["Highest first", "Lowest first"]}
                  onChange={(value) =>
                    setTransform(index, {
                      descending: value === "Highest first",
                    })
                  }
                />
              </label>
            )}
            {transform.id === "limit" && (
              <label>
                Series limit
                <input
                  aria-label={`Transform limit ${index + 1}`}
                  type="number"
                  min={1}
                  value={transform.count ?? 5}
                  onChange={(event) =>
                    setTransform(index, { count: Number(event.target.value) })
                  }
                />
              </label>
            )}
            <Button
              variant="ghost"
              onClick={() =>
                onDisplay({
                  transforms: transforms.filter((_, i) => i !== index),
                })
              }
            >
              Remove transformation
            </Button>
          </div>
        ))}
        <label>
          Add transformation
          <Select
            label="Add transformation"
            value="Choose transformation"
            options={[
              "Choose transformation",
              ...Object.values(transformNames),
            ]}
            onChange={(label) => {
              const id = (
                Object.keys(transformNames) as PanelTransform["id"][]
              ).find((key) => transformNames[key] === label);
              if (!id) return;
              onDisplay({ transforms: [...transforms, emptyTransform(id)] });
            }}
          />
        </label>
      </DesignSection>
      <DesignSection title="Links">
        <label>
          Drill-down link
          <input
            value={panel.link}
            onChange={(event) => onChange({ link: event.target.value })}
          />
        </label>
      </DesignSection>
      <div className="design-ai">
        <h3 className="purple-text">
          <Sparkles size={15} /> AI assistance
        </h3>
        <p className="muted">
          Review a simulated query and layout suggestion.
        </p>
        <Button onClick={onSuggest}>
          <Sparkles size={14} /> Suggest query & layout
        </Button>
      </div>
    </>
  );
}

export function PanelEditorOverlay({
  panel,
  variables,
  sources,
  queryResult,
  onQueryResult,
  onChange,
  onDisplay,
  onSuggest,
  onClose,
  page = false,
}: {
  panel: DashboardPanel;
  variables: DashboardVariable[];
  sources: string[];
  queryResult: string;
  onQueryResult: (value: string) => void;
  onChange: (patch: Partial<DashboardPanel>) => void;
  onDisplay: (patch: PanelDisplay) => void;
  onSuggest: () => void;
  onClose: () => void;
  page?: boolean;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className={`panel-editor ${page ? "panel-editor-page" : ""}`}
      role={page ? undefined : "dialog"}
      aria-modal={page ? undefined : true}
      aria-label="Panel editor"
    >
      <header className="panel-editor-header">
        <div>
          <p className="eyebrow">PANEL EDITOR</p>
          {page ? <h1>{panel.title}</h1> : <h2>{panel.title}</h2>}
        </div>
        <Button
          ref={closeRef}
          variant="ghost"
          aria-label={page ? "Back to editor" : "Close panel editor"}
          onClick={onClose}
        >
          {page ? "Back to editor" : <X size={18} />}
        </Button>
      </header>
      <div className="panel-editor-preview panel">
        <PanelVisual panel={panel} variables={variables} expanded />
      </div>
      <aside className="panel-config panel-editor-design">
        <PanelDesign
          panel={panel}
          onChange={onChange}
          onDisplay={onDisplay}
          onSuggest={onSuggest}
        />
      </aside>
      <div className="panel-editor-query panel">
        <PanelQuery
          panel={panel}
          sources={sources}
          queryResult={queryResult}
          onQueryResult={onQueryResult}
          onChange={onChange}
        />
      </div>
    </div>
  );
}

export function QueryDock({
  panel,
  sources,
  queryResult,
  onQueryResult,
  onChange,
  onEdit,
  focusQuery,
}: {
  panel: DashboardPanel | undefined;
  sources: string[];
  queryResult: string;
  onQueryResult: (value: string) => void;
  onChange: (patch: Partial<DashboardPanel>) => void;
  onEdit: () => void;
  focusQuery: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!focusQuery) return;
    setOpen(true);
    const field =
      ref.current?.querySelector<HTMLElement>("[aria-label='Panel query']") ??
      ref.current?.querySelector<HTMLElement>("[aria-label='Metric']");
    field?.focus();
  }, [focusQuery, panel?.id]);
  if (!panel)
    return (
      <section className="query-dock panel">
        <p className="muted">Select a panel to edit its query.</p>
      </section>
    );
  return (
    <section className="query-dock panel" ref={ref}>
      <div className="row-between">
        <button
          className="query-dock-toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          Query · {panel.title}
        </button>
        <Button onClick={onEdit}>Edit panel</Button>
      </div>
      {open && (
        <PanelQuery
          panel={panel}
          sources={sources}
          queryResult={queryResult}
          onQueryResult={onQueryResult}
          onChange={onChange}
        />
      )}
    </section>
  );
}

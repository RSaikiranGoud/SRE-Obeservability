import type { DashboardVariable } from "../../types";

export const rangeSeconds = (range: string) =>
  ({ "Last 1 hour": 3600, "Last 24 hours": 86400, "Last 7 days": 604800 })[
    range
  ] ?? 21600;

export function durationSeconds(value?: string): number | undefined {
  if (!value || !/^(?:\d+(?:ms|s|m|h|d|w|y))+$/.test(value)) return undefined;
  const units: Record<string, number> = {
    ms: 0.001,
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
    w: 604800,
    y: 31536000,
  };
  return (
    [...value.matchAll(/(\d+)(ms|s|m|h|d|w|y)/g)].reduce(
      (sum, [, count, unit]) => sum + Number(count) * units[unit],
      0,
    ) || undefined
  );
}

export function references(expression: string) {
  return [
    ...expression.matchAll(
      /\$\{(\w+)(?::([^}]+))?\}|\$(\w+)|\[\[(\w+)(?::([^\]]+))?\]\]/g,
    ),
  ];
}

export function interpolate(
  expression: string,
  variables: DashboardVariable[],
  range: number,
  step: number,
  scrape: number,
) {
  const duration = (seconds: number) =>
    seconds >= 1 ? `${Math.ceil(seconds)}s` : `${Math.ceil(seconds * 1000)}ms`;
  const macros: Record<string, string> = {
    __interval: duration(step),
    __rate_interval: duration(Math.max(step + scrape, 4 * scrape)),
    __range: duration(range),
    __range_s: String(range),
  };
  const issues = new Set<string>();
  const resolve = (input: string, stack: string[]): string => {
    let offset = 0;
    let resolved = "";
    for (const match of references(input)) {
      const [token, brace, modifier, simple, bracket, bracketModifier] = match;
      const name = brace || simple || bracket;
      const format = modifier || bracketModifier;
      const index = match.index!;
      resolved += input.slice(offset, index);
      offset = index + token.length;
      const variable = variables.find((item) => item.name === name);
      if (!format && Object.hasOwnProperty.call(macros, name)) {
        resolved += macros[name];
        continue;
      }
      if (
        !variable?.selected.length ||
        stack.includes(name) ||
        (format && !["regex", "raw"].includes(format))
      ) {
        issues.add(token);
        resolved += token;
        continue;
      }
      if (variable.definition && variable.kind === "query")
        resolve(variable.definition, [...stack, name]);
      const all = variable.includeAll && variable.selected.includes("All");
      if (all && variable.allValue) {
        resolved += variable.allValue;
        continue;
      }
      const values = all
        ? variable.values.filter((value) => value !== "All")
        : variable.selected;
      if (!values.length) {
        issues.add(token);
        resolved += token;
        continue;
      }
      const regex =
        format === "regex" ||
        (!format && (variable.multi || variable.includeAll));
      const escaped = values.map((value) => {
        if (format === "raw") return value;
        const literal = regex
          ? value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          : value;
        return literal
          .replace(/\\/g, "\\\\")
          .replace(/"/g, '\\"')
          .replace(/\n/g, "\\n");
      });
      resolved +=
        regex && escaped.length > 1
          ? `(${escaped.join("|")})`
          : escaped.join(",");
    }
    return resolved + input.slice(offset);
  };
  return { expression: resolve(expression, []), issues: [...issues] };
}

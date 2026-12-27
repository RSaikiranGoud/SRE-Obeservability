import type {
  ColorPalette,
  MetricSeries,
  PanelOverride,
} from "../../types";

export const palettes: Record<ColorPalette, string[]> = {
  Sentinel: ["#00c47a", "#2dd4bf", "#4ea0ea", "#e0b15a", "#f08aa0"],
  Ocean: ["#3aa0c8", "#2f6f9f", "#5ec8c0", "#8fd3e8", "#1d4e6b"],
  Ember: ["#e07a3d", "#d4a017", "#c4503a", "#f0b27a", "#8c3b2a"],
  Spectrum: ["#5b8def", "#7dce82", "#f0c14a", "#e07a9a", "#9b7bde"],
  Mono: ["#d5deea", "#9aabbf", "#6d7f96", "#4b5c72", "#2f3d50"],
};

export const paletteNames = Object.keys(palettes) as ColorPalette[];

export function paletteColors(
  palette: ColorPalette | undefined,
  theme: "light" | "dark",
) {
  if (palette && palettes[palette]) return palettes[palette];
  return theme === "light"
    ? ["#08724f", "#0f766e", "#2b6cb0", "#c4842a", "#b53652"]
    : palettes.Sentinel;
}

export function applyOverrides(
  series: MetricSeries[],
  overrides: PanelOverride[] | undefined,
) {
  if (!overrides?.length) return series;
  return series.map((item) => {
    const match = overrides.find(
      (rule) =>
        rule.matcher &&
        item.name.toLowerCase().includes(rule.matcher.toLowerCase()),
    );
    return match?.displayName ? { ...item, name: match.displayName } : item;
  });
}

export function overrideColors(
  series: MetricSeries[],
  overrides: PanelOverride[] | undefined,
) {
  const colors: Record<string, string> = {};
  if (!overrides?.length) return colors;
  for (const item of series) {
    const match = overrides.find(
      (rule) =>
        rule.matcher &&
        item.name.toLowerCase().includes(rule.matcher.toLowerCase()),
    );
    if (match?.color) colors[match.displayName || item.name] = match.color;
  }
  return colors;
}

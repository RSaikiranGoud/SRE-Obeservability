export const standardUnits = [
  { id: "none", label: "None", suffix: "" },
  { id: "percent", label: "Percent (0-100)", suffix: "%" },
  { id: "percentunit", label: "Percent (0.0-1.0)", suffix: "%" },
  { id: "short", label: "Short", suffix: "" },
  { id: "bytes", label: "Bytes (SI)", suffix: "B" },
  { id: "deckbytes", label: "Bytes (IEC)", suffix: "B" },
  { id: "bits", label: "Bits", suffix: "b" },
  { id: "kbytes", label: "Kilobytes", suffix: "KB" },
  { id: "mbytes", label: "Megabytes", suffix: "MB" },
  { id: "gbytes", label: "Gigabytes", suffix: "GB" },
  { id: "ms", label: "Milliseconds", suffix: "ms" },
  { id: "s", label: "Seconds", suffix: "s" },
  { id: "m", label: "Minutes", suffix: "min" },
  { id: "h", label: "Hours", suffix: "h" },
  { id: "dtdurations", label: "Duration", suffix: "" },
  { id: "ops", label: "Ops/sec", suffix: "ops/s" },
  { id: "reqps", label: "Requests/sec", suffix: "req/s" },
  { id: "pps", label: "Packets/sec", suffix: "pps" },
  { id: "bps", label: "Bytes/sec", suffix: "B/s" },
  { id: "currencyGBP", label: "Pounds (£)", suffix: "£" },
  { id: "currencyUSD", label: "Dollars ($)", suffix: "$" },
  { id: "currencyEUR", label: "Euro (€)", suffix: "€" },
  { id: "celsius", label: "Celsius", suffix: "°C" },
  { id: "watt", label: "Watts", suffix: "W" },
  { id: "custom", label: "Custom", suffix: "" },
] as const;

export type StandardUnit = (typeof standardUnits)[number]["id"];

const aliases: Record<string, StandardUnit> = {
  "%": "percent",
  percent: "percent",
  ms: "ms",
  s: "s",
  B: "bytes",
  bytes: "bytes",
  GiB: "deckbytes",
  "ops/s": "ops",
  "£m": "custom",
};

export function unitChoice(unit: string): StandardUnit {
  const byId = standardUnits.find((item) => item.id === unit);
  if (byId) return byId.id;
  if (aliases[unit]) return aliases[unit];
  if (!unit) return "none";
  const bySuffix = standardUnits.find((item) => item.suffix === unit);
  return bySuffix?.id ?? "custom";
}

export function unitSuffix(unit: string) {
  const choice = unitChoice(unit);
  if (choice === "custom") return unit === "none" ? "" : unit;
  return standardUnits.find((item) => item.id === choice)?.suffix ?? unit;
}

export function unitLabel(unit: string) {
  const choice = unitChoice(unit);
  if (choice === "custom") return unit;
  return standardUnits.find((item) => item.id === choice)?.label ?? unit;
}

function scaled(value: number, step: number, suffixes: string[], decimals: number) {
  let next = value;
  let index = 0;
  while (Math.abs(next) >= step && index < suffixes.length - 1) {
    next /= step;
    index += 1;
  }
  return `${next.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} ${suffixes[index]}`;
}

function duration(seconds: number, decimals: number) {
  const abs = Math.abs(seconds);
  if (abs < 60) return `${seconds.toFixed(decimals)} s`;
  if (abs < 3600) return `${(seconds / 60).toFixed(decimals)} min`;
  if (abs < 86400) return `${(seconds / 3600).toFixed(decimals)} h`;
  return `${(seconds / 86400).toFixed(decimals)} d`;
}

export function formatPanelValue(
  value: number,
  unit: string,
  decimals: number,
) {
  const choice = unitChoice(unit);
  const digits = Math.max(0, decimals);
  if (choice === "percent")
    return `${value.toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}%`;
  if (choice === "percentunit")
    return `${(value * 100).toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}%`;
  if (choice === "bytes" || choice === "bps")
    return scaled(value, 1000, choice === "bps" ? ["B/s", "KB/s", "MB/s", "GB/s"] : ["B", "KB", "MB", "GB", "TB"], digits);
  if (choice === "deckbytes")
    return scaled(value, 1024, ["B", "KiB", "MiB", "GiB", "TiB"], digits);
  if (choice === "bits")
    return scaled(value, 1000, ["b", "kb", "Mb", "Gb"], digits);
  if (choice === "ms")
    return Math.abs(value) < 1000
      ? `${value.toLocaleString(undefined, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        })} ms`
      : duration(value / 1000, digits);
  if (choice === "s")
    return Math.abs(value) < 60
      ? `${value.toLocaleString(undefined, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        })} s`
      : duration(value, digits);
  if (choice === "dtdurations") return duration(value, digits);
  if (choice === "currencyGBP")
    return `£${value.toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  if (choice === "currencyUSD")
    return `$${value.toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  if (choice === "currencyEUR")
    return `€${value.toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  const suffix = unitSuffix(unit);
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (!suffix) return formatted;
  return suffix === "%" ? `${formatted}%` : `${formatted} ${suffix}`;
}

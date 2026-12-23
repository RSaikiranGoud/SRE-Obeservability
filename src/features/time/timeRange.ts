export const DEMO_NOW_MS = Date.parse("2026-12-01T10:00:00Z");

export const RANGE_PRESETS = [
  { id: "Last 5 minutes", short: "5m", minutes: 5 },
  { id: "Last 15 minutes", short: "15m", minutes: 15 },
  { id: "Last 30 minutes", short: "30m", minutes: 30 },
  { id: "Last 1 hour", short: "1h", minutes: 60 },
  { id: "Last 3 hours", short: "3h", minutes: 180 },
  { id: "Last 6 hours", short: "6h", minutes: 360 },
  { id: "Last 12 hours", short: "12h", minutes: 720 },
  { id: "Last 24 hours", short: "24h", minutes: 1440 },
  { id: "Last 2 days", short: "2d", minutes: 2880 },
  { id: "Last 7 days", short: "7d", minutes: 10080 },
  { id: "Last 30 days", short: "30d", minutes: 43200 },
] as const;

export const TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
] as const;

const PRESET_MINUTES = Object.fromEntries(
  RANGE_PRESETS.map((preset) => [preset.id, preset.minutes]),
) as Record<string, number>;

const CUSTOM_RANGE =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z)\/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z)$/;

export type ParsedRange = {
  start: number;
  end: number;
  minutes: number;
  custom: boolean;
};

function parseCustom(range: string): ParsedRange | undefined {
  const match = CUSTOM_RANGE.exec(range);
  if (!match) return undefined;
  let start = Date.parse(match[1]);
  let end = Date.parse(match[2]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end)
    return undefined;
  if (start > end) [start, end] = [end, start];
  return {
    start,
    end,
    minutes: Math.max(1, (end - start) / 60000),
    custom: true,
  };
}

export function isKnownRange(range: string) {
  return range in PRESET_MINUTES || Boolean(parseCustom(range));
}

export function parseRange(range: string, now = DEMO_NOW_MS): ParsedRange {
  const custom = parseCustom(range);
  if (custom) return custom;
  const minutes = PRESET_MINUTES[range] ?? 360;
  return {
    start: now - minutes * 60000,
    end: now,
    minutes,
    custom: false,
  };
}

export function rangeSeconds(range: string, now = DEMO_NOW_MS) {
  const { start, end } = parseRange(range, now);
  return Math.max(1, Math.round((end - start) / 1000));
}

export function encodeCustomRange(start: number, end: number) {
  const from = Math.min(start, end);
  const to = Math.max(start, end);
  return `${new Date(from).toISOString()}/${new Date(to).toISOString()}`;
}

export function workspaceTimeZone(
  settings: Record<string, string | boolean> | undefined,
) {
  const value = String(settings?.["Default timezone"] || "UTC");
  try {
    Intl.DateTimeFormat("en-GB", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}

export function formatAxisTime(
  iso: string,
  timeZone: string,
  spanMs: number,
) {
  const options: Intl.DateTimeFormatOptions = {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  };
  if (spanMs >= 20 * 3600 * 1000) {
    options.day = "2-digit";
    options.month = "short";
  }
  return new Intl.DateTimeFormat("en-GB", options).format(new Date(iso));
}

export function formatRangeLabel(range: string, timeZone: string) {
  const parsed = parseRange(range);
  if (!parsed.custom) return range in PRESET_MINUTES ? range : "Last 6 hours";
  return `${formatAxisTime(new Date(parsed.start).toISOString(), timeZone, parsed.end - parsed.start)} – ${formatAxisTime(new Date(parsed.end).toISOString(), timeZone, parsed.end - parsed.start)}`;
}

export function toDateTimeLocal(ms: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ms))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function fromDateTimeLocal(value: string, timeZone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return Number.NaN;
  // shortcut: DST fold hours can land one hour off, use a timezone library if this becomes a production clock
  const asUtc = Date.parse(`${value}:00.000Z`);
  const displayed = toDateTimeLocal(asUtc, timeZone);
  const displayedAsUtc = Date.parse(`${displayed}:00.000Z`);
  return asUtc - (displayedAsUtc - asUtc);
}

export function liveStep(seconds: number) {
  if (seconds <= 900) return 15;
  if (seconds <= 3600) return 30;
  if (seconds <= 21600) return 60;
  if (seconds <= 86400) return 300;
  if (seconds <= 604800) return 900;
  return 1800;
}

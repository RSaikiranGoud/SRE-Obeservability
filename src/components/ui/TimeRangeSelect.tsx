import { useEffect, useRef, useState } from "react";
import { Clock3 } from "lucide-react";
import { useStore } from "../../stores/useStore";
import {
  encodeCustomRange,
  formatRangeLabel,
  fromDateTimeLocal,
  parseRange,
  RANGE_PRESETS,
  TIMEZONES,
  toDateTimeLocal,
  workspaceTimeZone,
} from "../../features/time/timeRange";

export function TimeRangeSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (s: string) => void;
}) {
  const store = useStore();
  const timeZone = workspaceTimeZone(store.settings);
  const parsed = parseRange(value);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(() => toDateTimeLocal(parsed.start, timeZone));
  const [to, setTo] = useState(() => toDateTimeLocal(parsed.end, timeZone));
  const zones = (TIMEZONES as readonly string[]).includes(timeZone)
    ? [...TIMEZONES]
    : [timeZone, ...TIMEZONES];

  useEffect(() => {
    if (!open) return;
    const next = parseRange(value);
    setFrom(toDateTimeLocal(next.start, timeZone));
    setTo(toDateTimeLocal(next.end, timeZone));
  }, [open, value, timeZone]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function applyCustom() {
    const start = fromDateTimeLocal(from, timeZone);
    const end = fromDateTimeLocal(to, timeZone);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return;
    onChange(encodeCustomRange(start, end));
    setOpen(false);
  }

  return (
    <div className="time-range" ref={root}>
      <button
        type="button"
        className="time-range-trigger"
        aria-label="Global time range"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <Clock3 size={14} />
        <span>{formatRangeLabel(value, timeZone)}</span>
        <small>{timeZone}</small>
      </button>
      {open && (
        <div
          className="time-range-popover"
          role="dialog"
          aria-label="Time range and timezone"
        >
          <p className="time-range-kicker">Quick ranges</p>
          <div className="time-range-presets">
            {RANGE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={value === preset.id ? "selected" : ""}
                title={preset.id}
                aria-pressed={value === preset.id}
                onClick={() => {
                  onChange(preset.id);
                  setOpen(false);
                }}
              >
                {preset.short}
              </button>
            ))}
          </div>
          <p className="time-range-kicker">Custom range</p>
          <div className="time-range-custom">
            <label>
              From
              <input
                type="datetime-local"
                aria-label="Range start"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="datetime-local"
                aria-label="Range end"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
          </div>
          <label className="time-range-zone">
            Timezone
            <select
              aria-label="Timezone"
              value={timeZone}
              onChange={(event) =>
                store.set({
                  settings: {
                    ...store.settings,
                    "Default timezone": event.target.value,
                  },
                })
              }
            >
              {zones.map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </select>
          </label>
          <div className="time-range-footer">
            <small>Demo snapshot 01 Dec 2026, 10:00 UTC</small>
            <button type="button" className="btn btn-secondary" onClick={applyCustom}>
              Apply range
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

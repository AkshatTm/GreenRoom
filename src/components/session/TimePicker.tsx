import { useState } from "react";
import { FilterChip, Panel } from "@/components/ui";

export type TimePreset = { label: string; seconds: number | null };

type TimePickerProps = {
  title: string;
  presets: TimePreset[];
  value: number | null;
  onChange: (seconds: number | null) => void;
  summary: string;
};

/** Preset chips plus a custom 1 to 60 minute field. `null` means no limit. */
export function TimePicker({ title, presets, value, onChange, summary }: TimePickerProps) {
  const [custom, setCustom] = useState("");

  return (
    <Panel className="flex flex-col gap-4">
      <h2 className="m-0 text-[16px] font-semibold text-text">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <FilterChip
            key={preset.label}
            selected={custom === "" && value === preset.seconds}
            onClick={() => {
              setCustom("");
              onChange(preset.seconds);
            }}
          >
            {preset.label}
          </FilterChip>
        ))}
      </div>
      <label className="flex items-center gap-3 text-[14px] text-text-muted">
        <span>Custom minutes</span>
        <input
          type="number"
          min={1}
          max={60}
          value={custom}
          placeholder="1 to 60"
          onChange={(event) => {
            setCustom(event.target.value);
            const minutes = Number(event.target.value);
            if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 60) onChange(minutes * 60);
          }}
          onBlur={() => {
            const minutes = Math.round(Number(custom));
            if (!Number.isFinite(minutes) || minutes < 1) {
              setCustom("");
              return;
            }
            const clamped = Math.min(60, minutes);
            setCustom(String(clamped));
            onChange(clamped * 60);
          }}
          className="tabular-nums h-10 w-24 rounded-control border border-border-strong bg-surface-2 px-3 text-[14px] text-text placeholder:text-text-faint"
        />
      </label>
      <p className="m-0 text-[13px] text-text-muted">{summary}</p>
    </Panel>
  );
}

import type { CSSProperties, ReactNode } from 'react';

interface Props {
  label: string;
  /** Spoken name, where it says more than the label. */
  name?: string;
  /** The current value in words. */
  output?: ReactNode;
  /** Words for the two ends. */
  ends?: readonly [string, string];
  min: number;
  max: number;
  step: number;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}

/** A slider whose track is coloured up to its value. */
export function Slider({ label, name, output, ends, min, max, step, value, disabled, onChange }: Props) {
  const fill = { '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <label className="slider">
      <span>
        {label} {output !== undefined && <output>{output}</output>}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} style={fill} disabled={disabled} aria-label={name ?? label} onChange={(e) => onChange(Number(e.target.value))} />
      {ends && (
        <span className="ends" aria-hidden="true">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </span>
      )}
    </label>
  );
}

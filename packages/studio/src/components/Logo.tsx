import { useId } from 'react';
import { LOGO_BOX, LOGO_SOLID } from '../logo';

const stops = (colours: string[]) => colours.map((c, i) => <stop key={i} offset={i / (colours.length - 1)} stopColor={c} />);

/** The logo beside the app's name: small, so in solid shapes rather than dots. */
export function Logo({ size }: { size: number }) {
  const id = useId();
  const { crescent, circle, crescentColours, circleColours, crescentLine } = LOGO_SOLID;
  return (
    <svg className="logo" width={size} height={size} viewBox={LOGO_BOX} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-crescent`} gradientUnits="userSpaceOnUse" {...crescentLine}>
          {stops(crescentColours)}
        </linearGradient>
        <linearGradient id={`${id}-circle`} x1="0" y1="1" x2="1" y2="0">
          {stops(circleColours)}
        </linearGradient>
      </defs>
      <path d={crescent} fill={`url(#${id}-crescent)`} />
      <circle cx={circle.x} cy={circle.y} r={circle.r} fill={`url(#${id}-circle)`} />
    </svg>
  );
}

// Line icons, 24 x 24, drawn in the current text colour.
const PATHS = {
  logo: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3l4 8M20.5 9H12M19 17.5 14.5 10M12 21l-4-8M3.5 15H12M5 6.5 9.5 14',
  studio: 'M4 9h16v10H4zM4 9l2-5 3.5 0L7.5 9M12 9l2-5h3.5L15.500 9M20 9V5',
  folder: 'M3 6h6l2 2.500h10V19H3z',
  plus: 'M12 5v14M5 12h14',
  play: 'M8 5.500v13l10.500-6.500z',
  pause: 'M8.500 5.500v13M15.500 5.500v13',
  shuffle: 'M4 7h3.500l9 10H20M4 17h3.500l2.500-2.800M13.500 9.800 16.500 7H20M18 5l2 2-2 2M18 15l2 2-2 2',
  undo: 'M9 7 4.500 11.500 9 16M5 11.500h9a5 5 0 0 1 0 10h-2',
  export: 'M12 4v11M7.500 11 12 15.500 16.500 11M5 19.500h14',
  music: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10.500v3',
  close: 'M6 6l12 12M18 6 6 18',
  chevron: 'M6 9l6 6 6-6',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  check: 'M5 12.500 10 17.500 19.500 7',
  collage: 'M4 4h9v7H4zM16 4h4v7h-4zM4 14h5v6H4zM12 14h8v6h-8z',
  mosaic: 'M4 4h7v7H4zM13 6h7v5h-7zM6 13h6v7H6zM14 13h5v5h-5z',
  pieces: 'M4 5h6v5H4zM13 3h7v5h-7zM5 13h5v6H5zM13 11h4v4h-4zM15 18h5v3h-5z',
  mobile: 'M12 3v4M5 9l14-4M5 9v3M3 12h4v4H3zM19 5v6M15 12.500l7-2M15 12.500V15M13 15h4v5h-4zM22 10.500V14',
  stairs: 'M3 20h5v-4h4v-4h4V8h5M3 20v-4h5M8 16v-4h4M12 12V8h4M16 8V4h5',
  bird: 'M21 11l-4-1.500C15 4 11 3 8 3c1 3 1 5 2.500 7L3 12l7.500 2C9 16 9 18 8 21c3 0 7-1 9-6.500L21 13z',
  particles: 'M3 5h6v6H3zM13 6h.01M12 10h.01M17 5h.01M16 9h.01M21 8h.01M20 12h.01M15 13h.01M11 14h.01M18 16h.01M13 17h.01M8 15h.01M9 19h.01M16 20h.01M4 16h.01M21 19h.01',
  swap: 'M3 4h7v7H3zM14 13h7v7h-7zM14 5h4a2 2 0 0 1 2 2v3M10 19H6a2 2 0 0 1-2-2v-3',
  nested: 'M3 4h18v16H3zM8 8.500h9v7.500H8zM11 11h3.500v2.500H11z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

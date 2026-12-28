const PATHS = {
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.2 16.2L20 20',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  edit: 'M5 19l.8-4L15.5 5.3a2 2 0 0 1 3.2 3.2L9 18.2zM13.8 7l3.2 3.2',
  trash: 'M5 7h14M10 7V4.8h4V7M7 7l.8 12h8.4L17 7',
  up: 'M12 19V5.5M6 11l6-6 6 6',
  play: 'M8.5 5.8v12.4l9.6-6.2z',
  copy: 'M9 9h9.5v9.5H9zM5.5 15V5.5H15',
  out: 'M10 5H5.5v14H10M14 8l4 4-4 4M18 12H9.5',
};
export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

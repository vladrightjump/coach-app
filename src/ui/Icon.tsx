const PATHS = {
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.2 16.2L20 20',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  edit: 'M5 19l.8-4L15.5 5.3a2 2 0 0 1 3.2 3.2L9 18.2zM13.8 7l3.2 3.2',
  trash: 'M5 7h14M10 7V4.8h4V7M7 7l.8 12h8.4L17 7',
  archive: 'M4.5 5h15v4h-15zM6 9v10h12V9M10 12.5h4',
  up: 'M12 19V5.5M6 11l6-6 6 6',
  play: 'M8.5 5.8v12.4l9.6-6.2z',
  filter: 'M5 7.5h14M8 12h8M10.5 16.5h3',
  weights: 'M4 9.5v5M7 7v10M17 7v10M20 9.5v5M7 12h10',
  people: 'M9 11.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.5 19c.4-3 2.6-4.6 5.5-4.6s5.1 1.6 5.5 4.6M15.5 5.6a3 3 0 0 1 0 5.6M17.2 14.8c1.9.6 3 2 3.3 4.2',
  person: 'M12 11.8a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM5 19.5c.6-3.3 3.3-5 7-5s6.4 1.7 7 5',
  today: 'M5 6.5h14v13H5zM5 10.5h14M9 4v4M15 4v4',
  send: 'M12 15V4.5M7.5 9L12 4.5 16.5 9M5 14v5.5h14V14',
  left: 'M14.5 6l-6 6 6 6',
  down: 'M6 9.5l6 6 6-6',
  minus: 'M5 12h14',
  chart: 'M5 19v-6M12 19V5M19 19v-9',
  again: 'M5 12a7 7 0 1 0 2.4-5.3M5 4.5V8h3.5',
  right: 'M9.5 6l6 6-6 6',
  chat: 'M5 5.5h14v10.5h-7.5L8 19.5V16H5z',
  group: 'M9 11.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.5 19c.4-3 2.6-4.6 5.5-4.6s5.1 1.6 5.5 4.6M15.5 5.6a3 3 0 0 1 0 5.6M17.2 14.8c1.9.6 3 2 3.3 4.2',
  cheer: 'M7.5 11v8.5H4.5V11zM7.5 11l4-6.5c1.6 0 2.4 1.1 2.1 2.6L13 10h5.2c1.2 0 2 1.1 1.7 2.2l-1.5 5.6c-.3 1-1.1 1.7-2.2 1.7H7.5',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  copy: 'M9 9h9.5v9.5H9zM5.5 15V5.5H15',
  eye: 'M3.5 12c1.9-3.7 4.9-5.5 8.5-5.5s6.6 1.8 8.5 5.5c-1.9 3.7-4.9 5.5-8.5 5.5S5.4 15.7 3.5 12zM12 14.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
  clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 7.8V12l2.8 1.8',
  tip: 'M9.2 17h5.6M10 20h4M8.8 14.2A5.6 5.6 0 1 1 15.2 14.2c-.7.6-.9 1.2-.9 2.8H9.7c0-1.6-.2-2.2-.9-2.8z',
  image: 'M4.5 5.5h15v13h-15zM4.5 15.5l4.2-4 3.4 3.2 2.6-2.4 4.8 4.4M15.3 9.3h.01',
  link: 'M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1',
  score: 'M8 4.5h8v5a4 4 0 0 1-8 0zM8 6H5v1.5a3 3 0 0 0 3 3M16 6h3v1.5a3 3 0 0 1-3 3M12 13.5V17M8.5 19.5h7M9.5 19.5c0-1.6 1-2.5 2.5-2.5s2.5.9 2.5 2.5',
  library: 'M5 5v14M9 5v14M13 5.6l3.9 13.4M5 5h4M5 19h4',
  flag: 'M6 20V4.5M6 5h11.5l-2.4 3.7 2.4 3.8H6',
  print: 'M7.5 9V4.5h9V9M7.5 16H4.5V9h15v7h-3M7.5 13.5h9v6h-9z',
};
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

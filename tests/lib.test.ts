import { describe, expect, it } from 'vitest';
import { buildIndex, search } from '../src/lib/search.ts';
import { parseYouTube } from '../src/lib/youtube.ts';

const ex = (name: string, ...synonyms: string[]) => ({ name, synonyms });
const index = buildIndex([
  ex('Back Squat', 'barbell squat', 'squat', 'BS', 'genuflexiuni'),
  ex('Front Squat', 'FS'),
  ex('Goblet Squat'),
  ex('Box Squat with Bands'),
  ex('Pull-Up', 'pullups', 'tracțiuni'),
  ex('Romanian Deadlift', 'RDL'),
  ex('Deadlift', 'DL'),
  ex('Stiff-Legged Barbell Deadlift'),
  ex('Wall Ball', 'WB'),
  ex('Burpee Broad Jump', 'BBJ'),
  ex('Farmers Carry', "farmer's walk"),
]);
const top = (q: string) => search(index, q)[0]?.name;

describe('search', () => {
  it.each([
    ['back sq', 'Back Squat'],
    ['squat', 'Back Squat'],
    ['bakc squat', 'Back Squat'],
    ['pull ups', 'Pull-Up'],
    ['pullup', 'Pull-Up'],
    ['tractiuni', 'Pull-Up'],
    ['genuflex', 'Back Squat'],
    ['rdl', 'Romanian Deadlift'],
    ['deadlift', 'Deadlift'],
    ['wallballs', 'Wall Ball'],
    ['broad burpee', 'Burpee Broad Jump'],
    ['farmers walk', 'Farmers Carry'],
  ])('finds "%s" as %s', (q, name) => expect(top(q)).toBe(name));

  it('needs every word to match', () => expect(search(index, 'squat zebra')).toEqual([]));
  it('keeps the list as it is when nothing is typed', () => expect(search(index, '  ')).toHaveLength(11));
  it('puts an exercise with a video first when two match equally', () => {
    const two = buildIndex([{ name: 'Row A', synonyms: [] }, { name: 'Row B', synonyms: [], hasVideo: true }]);
    expect(search(two, 'row')[0]!.name).toBe('Row B');
  });
});

describe('parseYouTube', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
    [`https://www.youtube.com/watch?v=${id}&list=abc`, 0],
    [`https://youtu.be/${id}?si=xyz&t=90`, 90],
    [`youtube.com/shorts/${id}`, 0],
    [`https://m.youtube.com/watch?v=${id}&t=1m30s`, 90],
    [`https://www.youtube.com/embed/${id}?start=12`, 12],
  ])('reads %s', (url, start) => expect(parseYouTube(url)).toEqual({ id, start }));
  it.each(['', 'back squat', 'https://vimeo.com/123', 'https://www.youtube.com/@coach', `https://evil.com/watch?v=${id}`, 'https://youtu.be/short'])(
    'refuses "%s"',
    (url) => expect(parseYouTube(url)).toBeNull(),
  );
});

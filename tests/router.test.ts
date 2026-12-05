import { expect, test } from 'vitest';
import { parseRoute } from '../src/app/router';

test.each([
  ['', { name: 'hub' }],
  ['#', { name: 'hub' }],
  ['#/', { name: 'hub' }],
  ['#/mission/conjugation', { name: 'mission', activityId: 'conjugation' }],
  ['#/briefing/conjugation', { name: 'briefing', activityId: 'conjugation' }],
  ['#/briefing/x/extra', { name: 'hub' }],
  ['#/briefing', { name: 'hub' }],
  ['#/nonsense', { name: 'hub' }],
])('parseRoute(%j)', (hash, expected) => {
  expect(parseRoute(hash)).toEqual(expected);
});

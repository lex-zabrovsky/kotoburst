import { describe, expect, test } from 'vitest';
import { checkLessonAnswer } from '../src/core/lesson';

const q = (answers: string[]) => ({ prompt: 'p', answers });

describe('checkLessonAnswer', () => {
  test.each(['みます', 'ミマス', ' み ま す '])('accepts %j', (raw) => {
    expect(checkLessonAnswer(q(['みます']), raw)).toBe(true);
  });
  test('rejects a different form', () => {
    expect(checkLessonAnswer(q(['みます']), 'みません')).toBe(false);
  });
  test.each(['', '   ', '\n'])('an empty answer (%j) is never correct', (raw) => {
    expect(checkLessonAnswer(q(['みます']), raw)).toBe(false);
  });
  test('any of several accepted answers is enough', () => {
    expect(checkLessonAnswer(q(['かえります', 'かへります']), 'かへります')).toBe(true);
  });
  test('the accepted answers are normalized too', () => {
    expect(checkLessonAnswer(q(['ミマス']), 'みます')).toBe(true);
  });
});

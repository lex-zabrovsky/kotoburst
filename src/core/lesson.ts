import type { Question } from './content';
import { normalizeAnswer } from './japanese';

/** True when `raw` matches any accepted answer after normalization. An empty answer is never correct. */
export function checkLessonAnswer(question: Question, raw: string): boolean {
  const given = normalizeAnswer(raw);
  if (given === '') return false;
  return question.answers.some((a) => normalizeAnswer(a) === given);
}

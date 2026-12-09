const BARS = '▁▂▃▄▅▆▇█';

/** A row of block characters, each scaled to the tallest value; zero is the lowest bar. */
export function spark(values: readonly number[]): string {
  const max = Math.max(0, ...values);
  return values.map((v) => BARS[max === 0 ? 0 : Math.min(7, Math.round((v / max) * 7))]).join('');
}

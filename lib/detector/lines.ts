/** Converts between character offsets and 1-based line numbers. */
export class LineIndex {
  readonly starts: number[];
  readonly text: string;

  constructor(text: string) {
    this.text = text;
    this.starts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) this.starts.push(i + 1);
    }
  }

  get count() {
    return this.starts.length;
  }

  /** Line number (1-based) that contains `offset`. */
  lineAt(offset: number) {
    let low = 0;
    let high = this.starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (this.starts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  }

  /** Start offset of a line (1-based). */
  start(line: number) {
    return this.starts[Math.min(Math.max(line, 1), this.starts.length) - 1];
  }

  /** End offset of a line, before its line break. */
  end(line: number) {
    const next = line < this.starts.length ? this.starts[line] - 1 : this.text.length;
    return next > 0 && this.text[next - 1] === "\r" ? next - 1 : next;
  }

  /** Text of a line without its line break. */
  get(line: number) {
    return this.text.slice(this.start(line), this.end(line));
  }
}

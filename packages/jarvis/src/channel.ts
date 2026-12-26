/** Minimal push → async-iterable bridge (callbacks in, `for await` out). */
export class EventChannel<T> implements AsyncIterable<T> {
  private readonly queue: T[] = [];
  private readonly waiters: Array<(r: IteratorResult<T>) => void> = [];
  private failure: unknown = null;
  private closed = false;
  private rejecters: Array<(e: unknown) => void> = [];

  push(item: T): void {
    if (this.closed) return;
    const w = this.waiters.shift();
    this.rejecters.shift();
    if (w) w({ value: item, done: false });
    else this.queue.push(item);
  }

  close(): void {
    this.closed = true;
    for (const w of this.waiters.splice(0)) w({ value: undefined as never, done: true });
    this.rejecters = [];
  }

  fail(error: unknown): void {
    this.failure = error;
    this.closed = true;
    for (const r of this.rejecters.splice(0)) r(error);
    this.waiters.length = 0;
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        if (this.queue.length) return Promise.resolve({ value: this.queue.shift()!, done: false });
        if (this.failure) return Promise.reject(this.failure);
        if (this.closed) return Promise.resolve({ value: undefined as never, done: true });
        return new Promise((resolve, reject) => { this.waiters.push(resolve); this.rejecters.push(reject); });
      },
    };
  }
}

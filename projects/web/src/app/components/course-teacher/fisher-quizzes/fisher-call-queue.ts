import { signal } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * One step of the queue. `run` is called when the step's turn comes, so it reads the page as it is
 * then, never as it was when queued. It returns the call to make, or null to skip. The call must
 * handle its own error and complete.
 */
export interface CallStep {
  /** Names a step so it is queued once: a second push with a tag already waiting is dropped. */
  tag: string;
  run: () => Observable<unknown> | null;
  /** A clean-up the server needs whether or not the page is still there: it is kept, and sent, after close(). */
  cleanup?: boolean;
}

/** Makes calls one at a time, in the order they were queued. */
export class CallQueue {
  private readonly waiting: CallStep[] = [];
  private travelling = false;
  private idleWaiters: (() => void)[] = [];
  private closed = false;
  /** Steps waiting plus the one travelling. */
  readonly size = signal(0);

  push(step: CallStep): void {
    if (!this.takes(step)) return;
    this.waiting.push(step);
    this.count();
    this.next();
  }

  /** Queues a step ahead of every waiting one; it still waits for the one travelling. */
  pushFront(step: CallStep): void {
    if (!this.takes(step)) return;
    this.waiting.unshift(step);
    this.count();
    this.next();
  }

  /** Drops every waiting step but the clean-ups, and from now on takes clean-ups only. The one travelling still ends. */
  close(): void {
    this.closed = true;
    const kept = this.waiting.filter(s => s.cleanup);
    this.waiting.length = 0;
    this.waiting.push(...kept);
    this.count();
  }

  private takes(step: CallStep): boolean {
    return (!this.closed || !!step.cleanup) && !this.waiting.some(s => s.tag === step.tag);
  }

  /** True when a step with this tag waits; the one travelling does not count. */
  has(tag: string): boolean {
    return this.waiting.some(s => s.tag === tag);
  }

  /** Resolves once nothing waits and nothing travels. */
  idle(): Promise<void> {
    if (this.size() === 0) return Promise.resolve();
    return new Promise(resolve => this.idleWaiters.push(resolve));
  }

  private next(): void {
    while (!this.travelling) {
      const step = this.waiting.shift();
      if (!step) break;
      const call = step.run();
      if (!call) continue;
      this.travelling = true;
      this.count();
      const after = (): void => {
        this.travelling = false;
        this.count();
        this.next();
      };
      call.subscribe({ complete: after, error: after });
    }
    this.count();
    if (this.size() === 0) {
      const waiters = this.idleWaiters;
      this.idleWaiters = [];
      waiters.forEach(w => w());
    }
  }

  private count(): void {
    this.size.set(this.waiting.length + (this.travelling ? 1 : 0));
  }
}

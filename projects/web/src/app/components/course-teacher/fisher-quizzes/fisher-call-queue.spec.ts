import { Subject } from 'rxjs';
import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { CallQueue } from './fisher-call-queue';

describe('CallQueue', () => {
  it('runs one call at a time, in order, and reads its step only when its turn comes', () => {
    const queue = new CallQueue();
    const calls: Subject<void>[] = [];
    const ran: string[] = [];
    let value = 'old';
    const step = (tag: string) => ({
      tag,
      run: () => {
        ran.push(`${tag}:${value}`);
        const s = new Subject<void>();
        calls.push(s);
        return s;
      },
    });
    queue.push(step('a'));
    queue.push(step('b'));
    value = 'new';
    expect(ran).toEqual(['a:old']);
    expect(queue.size()).toBe(2);
    calls[0].complete();
    expect(ran).toEqual(['a:old', 'b:new']);
    calls[1].error('boom'); // an error ends the call too
    expect(queue.size()).toBe(0);
  });

  it('drops a push whose tag already waits, but not one whose tag travels', () => {
    const queue = new CallQueue();
    const calls: Subject<void>[] = [];
    let runs = 0;
    const step = { tag: 'x', run: () => { runs++; const s = new Subject<void>(); calls.push(s); return s; } };
    queue.push(step); // travels
    queue.push(step); // waits
    queue.push(step); // dropped
    expect(queue.has('x')).toBeTrue();
    calls[0].complete();
    calls[1].complete();
    expect(runs).toBe(2);
  });

  it('skips a step that returns null and resolves idle once empty', fakeAsync(() => {
    const queue = new CallQueue();
    const call = new Subject<void>();
    queue.push({ tag: 'skip', run: () => null });
    expect(queue.size()).toBe(0);
    queue.push({ tag: 'one', run: () => call });
    let idle = false;
    queue.idle().then(() => (idle = true));
    flushMicrotasks();
    expect(idle).toBeFalse();
    call.complete();
    flushMicrotasks();
    expect(idle).toBeTrue();
  }));

  it('on close drops the waiting saves, keeps the clean-ups, and from then on takes clean-ups only', () => {
    const queue = new CallQueue();
    const calls: Subject<void>[] = [];
    const ran: string[] = [];
    const step = (tag: string, cleanup = false) => ({
      tag,
      cleanup,
      run: () => {
        ran.push(tag);
        const s = new Subject<void>();
        calls.push(s);
        return s;
      },
    });
    queue.push(step('save:a')); // travels
    queue.push(step('save:b'));
    queue.push(step('delete:c', true));
    queue.close();
    expect(queue.size()).toBe(2);
    queue.push(step('reorder'));
    queue.pushFront(step('orphan:d', true));
    calls[0].complete();
    expect(ran).toEqual(['save:a', 'orphan:d']);
    calls[1].complete();
    expect(ran).toEqual(['save:a', 'orphan:d', 'delete:c']);
    calls[2].complete();
    expect(queue.size()).toBe(0);
  });
});


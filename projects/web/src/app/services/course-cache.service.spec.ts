import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { defer, firstValueFrom, of } from 'rxjs';
import { IDBPDatabase, deleteDB, openDB } from 'idb';
import { CourseCacheService } from './course-cache.service';
import { environment } from '../../environments/environment';
import { CacheResourceType } from '../shared/models';

const COURSE_ID = 'crs_spec';
const LAST_UPDATES_URL = `${environment.apiUrl}/v1/courses/${COURSE_ID}/last-updates`;

function tokens(overrides: Partial<Record<CacheResourceType, number>> = {}) {
  return {
    courseId: COURSE_ID,
    lastUpdates: {
      SYLLABUS: 0,
      LESSON: 0,
      SUMMARY: 0,
      EXERCISE: 0,
      SUBMISSION: 0,
      ...overrides,
    },
  };
}

/** Counts real subscriptions so cache hits are observable. */
function trackedFetch<T>(value: T) {
  let calls = 0;
  const fetch$ = defer(() => {
    calls++;
    return of(value);
  });
  return { fetch$, calls: () => calls };
}

async function eventually(condition: () => Promise<boolean>, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await condition()) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('eventually(): condition not met within timeout');
}

/** Fails instead of hanging when `promise` does not settle in time. */
async function within<T>(promise: Promise<T>, what: string, ms = 3000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}: nothing after ${ms} ms`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

describe('CourseCacheService', () => {
  let service: CourseCacheService;
  let httpMock: HttpTestingController;
  /** Connections a spec holds as "another tab". */
  let otherTabs: IDBPDatabase[];
  /** The database names the app itself uses. */
  let realNames: { current: string; previous: string };

  // Fire-and-forget IndexedDB writes land after the observable completes;
  // tests poll the store instead of racing them.
  async function storeEntries(): Promise<{ count: number; tokenOf: (keyPart: string) => number | undefined }> {
    const db = await openDB(service.dbName);
    // The service may not have opened its DB at all (e.g. pure-fallback paths);
    // then this open created an empty DB with no store — treat as zero entries.
    const all = db.objectStoreNames.contains('responses') ? await db.getAll('responses') : [];
    db.close();
    return {
      count: all.length,
      tokenOf: keyPart => all.find(e => (e.key as string).includes(keyPart))?.token,
    };
  }

  function cachedGet<T>(fetch$: import('rxjs').Observable<T>) {
    return firstValueFrom(
      service.cachedGet({
        courseId: COURSE_ID,
        resourceType: 'LESSON',
        cacheKey: 'lesson:les_1',
        fetch$,
      }),
    );
  }

  const LESSON_KEY = `usr_spec:${COURSE_ID}:LESSON:lesson:les_1`;

  /** A tab of the version 1 app: it holds its connection and ignores `versionchange`. */
  async function openOldTab(name = service.dbName): Promise<IDBPDatabase> {
    const db = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('responses', { keyPath: 'key' })
          .put({ key: LESSON_KEY, token: 5, data: { id: 'from version 1' } });
      },
    });
    otherTabs.push(db);
    return db;
  }

  /** Open requests for the cache itself; a wipe also opens the previous database. */
  function opensOfCache(open: jasmine.Spy<IDBFactory['open']>): number {
    return open.calls.allArgs().filter(([name]) => name === service.dbName).length;
  }

  /** Reads until one is answered without the network, which needs an entry written and read back. */
  async function cacheWorks(): Promise<void> {
    const { fetch$, calls } = trackedFetch({ id: 'les_1' });
    await eventually(async () => {
      const before = calls();
      expect(await within(cachedGet(fetch$), 'cachedGet')).toEqual({ id: 'les_1' });
      return calls() === before;
    });
  }

  beforeEach(() => {
    otherTabs = [];
    localStorage.setItem('user_id', 'usr_spec');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CourseCacheService);
    // Unique DB per spec run so IndexedDB state never leaks between tests.
    realNames = { current: service.dbName, previous: service.previousDbName };
    service.dbName = `cache-spec-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    service.previousDbName = `${service.dbName}-previous`;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    localStorage.removeItem('user_id');
    otherTabs.forEach(db => db.close());
    // A blocked delete still runs once the last connection goes; do not wait for it.
    for (const name of [service.dbName, service.previousDbName]) {
      await new Promise<void>((resolve, reject) => {
        deleteDB(name, { blocked: () => resolve() }).then(resolve, reject);
      });
    }
    httpMock.verify();
  });

  it('cache miss: fetches from network and stores the entry with the server token', async () => {
    const { fetch$, calls } = trackedFetch({ id: 'les_1', title: 'Lesson 1' });

    const result = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));

    expect(await result).toEqual({ id: 'les_1', title: 'Lesson 1' });
    expect(calls()).toBe(1);
    await eventually(async () => (await storeEntries()).count === 1);
    expect((await storeEntries()).tokenOf('lesson:les_1')).toBe(5);
  });

  it('cache hit: equal token serves from IndexedDB without re-subscribing fetch$', async () => {
    const { fetch$, calls } = trackedFetch({ id: 'les_1' });

    const first = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    await first;
    await eventually(async () => (await storeEntries()).count === 1);

    service.bustFreshness(); // force a fresh last-updates check, same token
    const second = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));

    expect(await second).toEqual({ id: 'les_1' });
    expect(calls()).toBe(1);
  });

  it('changed token: refetches and overwrites the entry', async () => {
    const { fetch$, calls } = trackedFetch({ id: 'les_1' });

    const first = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    await first;
    await eventually(async () => (await storeEntries()).count === 1);

    service.bustFreshness();
    const second = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 9 }));

    expect(await second).toEqual({ id: 'les_1' });
    expect(calls()).toBe(2);
    await eventually(async () => (await storeEntries()).tokenOf('lesson:les_1') === 9);
  });

  it('negative token: fetches instead of serving the stored entry, and stores nothing under it', async () => {
    let calls = 0;
    const fetch$ = defer(() => of({ id: 'les_1', version: ++calls }));

    const first = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    expect(await first).toEqual({ id: 'les_1', version: 1 });
    await eventually(async () => (await storeEntries()).count === 1);

    service.bustFreshness();
    const second = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: -1 }));
    expect(await second).toEqual({ id: 'les_1', version: 2 });
    expect(calls).toBe(2);

    // Give any (wrong) write a chance to land: the stored entry keeps its real token.
    await new Promise(resolve => setTimeout(resolve, 100));
    expect((await storeEntries()).tokenOf('lesson:les_1')).toBe(5);

    service.bustFreshness();
    const third = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: -1 }));
    expect(await third).toEqual({ id: 'les_1', version: 3 });
    expect(calls).toBe(3);
  });

  it('negative token, then the real token again: the old entry is served without a fetch', async () => {
    let calls = 0;
    const fetch$ = defer(() => of({ id: 'les_1', version: ++calls }));

    const first = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    await first;
    await eventually(async () => (await storeEntries()).count === 1);

    service.bustFreshness();
    const second = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: -1 }));
    await second;
    await new Promise(resolve => setTimeout(resolve, 100));

    service.bustFreshness();
    const third = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    expect(await third).toEqual({ id: 'les_1', version: 1 });
    expect(calls).toBe(2);
  });

  it('freshness memo: two cachedGets within the TTL issue a single last-updates request', async () => {
    const { fetch$, calls } = trackedFetch({ id: 'les_1' });

    const first = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    await first;
    await eventually(async () => (await storeEntries()).count === 1);

    const second = cachedGet(fetch$);
    httpMock.expectNone(LAST_UPDATES_URL);

    expect(await second).toEqual({ id: 'les_1' });
    expect(calls()).toBe(1);
  });

  it('last-updates failure: falls back to the network fetch and stores nothing', async () => {
    const { fetch$, calls } = trackedFetch({ id: 'les_1' });

    const result = cachedGet(fetch$);
    httpMock
      .expectOne(LAST_UPDATES_URL)
      .flush('boom', { status: 500, statusText: 'Server Error' });

    expect(await result).toEqual({ id: 'les_1' });
    expect(calls()).toBe(1);
    // Give any (wrong) write a chance to land, then assert the store stayed empty.
    await new Promise(resolve => setTimeout(resolve, 100));
    expect((await storeEntries()).count).toBe(0);
  });

  it('no user_id: passes fetch$ through untouched, no freshness request, nothing stored', async () => {
    localStorage.removeItem('user_id');
    const { fetch$, calls } = trackedFetch({ id: 'les_1' });

    const result = await cachedGet(fetch$);
    httpMock.expectNone(LAST_UPDATES_URL);

    expect(result).toEqual({ id: 'les_1' });
    expect(calls()).toBe(1);
  });

  it('clearAll: empties the object store', async () => {
    const { fetch$ } = trackedFetch({ id: 'les_1' });

    const first = cachedGet(fetch$);
    httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
    await first;
    await eventually(async () => (await storeEntries()).count === 1);

    await service.clearAll();
    expect((await storeEntries()).count).toBe(0);
  });

  describe('beside a tab of the deployed app, on version 1 of `lib4gz-cache`', () => {
    it('never asks that tab to let go, so another tab of that app still opens it', async () => {
      service.dbName = realNames.current;
      service.previousDbName = realNames.previous;
      const old = await openOldTab('lib4gz-cache');
      const askedToLetGo = jasmine.createSpy('versionchange');
      old.addEventListener('versionchange', askedToLetGo);
      const { fetch$ } = trackedFetch({ id: 'les_1' });

      const read = cachedGet(fetch$);
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      expect(await within(read, 'cachedGet')).toEqual({ id: 'les_1' });
      await within(service.clearAll(), 'clearAll');

      await within(openOldTab('lib4gz-cache'), 'the open of another old tab', 1000);
      expect(askedToLetGo).not.toHaveBeenCalled();
    });

    it('never serves an entry that app stored', async () => {
      service.dbName = realNames.current;
      service.previousDbName = realNames.previous;
      await openOldTab('lib4gz-cache');
      const { fetch$, calls } = trackedFetch({ id: 'les_1' });

      const read = cachedGet(fetch$); // the stored entry has this same token
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      expect(await within(read, 'cachedGet')).toEqual({ id: 'les_1' });
      expect(calls()).toBe(1);
    });

    it('clearAll empties the previous database while that tab stays open', async () => {
      const old = await openOldTab(service.previousDbName);
      expect(await old.count('responses')).toBe(1);

      await within(service.clearAll(), 'clearAll');

      await eventually(async () => (await old.count('responses')) === 0);
    });

    it('clearAll leaves no previous database behind where there was none', async () => {
      const open = spyOn(indexedDB, 'open').and.callThrough();
      await within(service.clearAll(), 'clearAll');
      expect(open.calls.allArgs().some(([name]) => name === service.previousDbName)).toBeTrue();

      // An open that finds no database starts from version 0.
      const from = jasmine.createSpy('upgrade');
      const db = await within(
        openDB(service.previousDbName, 1, { upgrade: (_db, oldVersion) => from(oldVersion) }),
        'the open',
      );
      db.close();
      expect(from).toHaveBeenCalledOnceWith(0);
    });
  });

  describe('with other tabs on the same database', () => {
    it('a version 1 tab blocks the open: reads answer from the network, on one open request', async () => {
      await openOldTab();
      const open = spyOn(indexedDB, 'open').and.callThrough();
      const { fetch$, calls } = trackedFetch({ id: 'les_1' });

      const first = cachedGet(fetch$);
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      expect(await within(first, 'first cachedGet')).toEqual({ id: 'les_1' });
      expect(await within(cachedGet(fetch$), 'second cachedGet')).toEqual({ id: 'les_1' });
      await within(service.clearAll(), 'clearAll');

      expect(calls()).toBe(2);
      expect(opensOfCache(open)).toBe(1);
    });

    it('the version 1 tab closes: the cache works here without a reload or a second open', async () => {
      const old = await openOldTab();
      const open = spyOn(indexedDB, 'open').and.callThrough();
      const { fetch$ } = trackedFetch({ id: 'les_1' });
      const first = cachedGet(fetch$);
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      await within(first, 'cachedGet');

      old.close();
      await cacheWorks();
      expect(opensOfCache(open)).toBe(1);
    });

    it('queued behind another blocked tab, with no blocked event: reads answer and a sign-out wipe runs later', async () => {
      const old = await openOldTab();
      let blocked!: () => void;
      const isBlocked = new Promise<void>(resolve => (blocked = resolve));
      // This tab upgrades first and leaves an entry, so the service's own open upgrades nothing.
      const secondTab = openDB(service.dbName, 2, {
        blocked: () => blocked(),
        upgrade(db) {
          db.deleteObjectStore('responses');
          db.createObjectStore('responses', { keyPath: 'key' }).put({ key: 'usr_gone:entry', token: 1 });
        },
      });
      await within(isBlocked, 'the second tab');

      const { fetch$ } = trackedFetch({ id: 'les_1' });
      const first = cachedGet(fetch$);
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      expect(await within(first, 'cachedGet')).toEqual({ id: 'les_1' });
      await within(service.clearAll(), 'clearAll');

      old.close();
      otherTabs.push(await within(secondTab, 'the second tab'));
      await eventually(async () => (await storeEntries()).count === 0);
    });

    it('a newer version opens: this tab lets go and still answers from the network', async () => {
      const { fetch$, calls } = trackedFetch({ id: 'les_1' });
      const first = cachedGet(fetch$);
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      await first;
      await eventually(async () => (await storeEntries()).count === 1);

      otherTabs.push(await within(openDB(service.dbName, 3), 'the newer open'));

      expect(await within(cachedGet(fetch$), 'cachedGet')).toEqual({ id: 'les_1' });
      expect(await within(cachedGet(fetch$), 'cachedGet')).toEqual({ id: 'les_1' });
      expect(calls()).toBe(3);
      await within(service.clearAll(), 'clearAll');
    });

    it('the browser drops the connection: the next read opens a new one', async () => {
      const open = spyOn(indexedDB, 'open').and.callThrough();
      const { fetch$ } = trackedFetch({ id: 'les_1' });
      const first = cachedGet(fetch$);
      httpMock.expectOne(LAST_UPDATES_URL).flush(tokens({ LESSON: 5 }));
      await first;

      // A page cannot make the browser do this, so close and send the event it would send.
      const connection = open.calls.first().returnValue.result;
      connection.close();
      connection.dispatchEvent(new Event('close'));

      await cacheWorks();
    });
  });
});

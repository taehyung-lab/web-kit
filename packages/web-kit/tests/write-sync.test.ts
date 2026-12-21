// 파일 책임: 업무 쓰기 뒤 조회 다시 받기(같은 탭·같은 로그인의 다른 탭·쓰기 뒤 첫 조회의 헤더)를 검사한다.
import { QueryClient, QueryObserver, type QueryKey } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestFailure } from '../src/failure';
import { createQueryClient, createWriteSync, type WriteSync } from '../src/query';
import { createSession, type SessionStore, type StoredSession } from '../src/session/session';

type Credentials = { accessToken: string };

/** 여러 탭이 함께 쓰는 세션 저장소(localStorage 대신). */
function sharedStore() {
  let value: StoredSession<Credentials> | null = null;
  const listeners = new Set<(next: StoredSession<Credentials> | null) => void>();
  const store: SessionStore<Credentials> = {
    read: () => value,
    write: (next) => {
      value = next;
      for (const listener of listeners) listener(next);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

const HEADERS = { 'X-Read-After-Write': 'true' } as const;
const opened: { dispose: () => void }[] = [];

/** 탭 하나: 세션·QueryClient·쓰기 동기화. */
function tab(store = sharedStore(), { start = true, channel = true } = {}) {
  const session = createSession({ store, reissue: vi.fn() });
  if (start && session.current() === null) session.start({ accessToken: 't' });
  const queryClient = createQueryClient({ session, retry: 0 });
  const writes = createWriteSync({ queryClient, session, tabChannel: channel ? 'test:writes' : undefined, readAfterWrite: { headers: HEADERS } });
  opened.push({ dispose: () => writes.dispose() });
  return { store, session, queryClient, writes };
}

afterEach(() => {
  for (const item of opened.splice(0)) item.dispose();
});

/** 조회 하나를 writes.read로 실행하고 보낸 헤더를 기록한다. */
function reader(writes: WriteSync, sent: (Record<string, string> | undefined)[] = []) {
  return {
    sent,
    options: (queryKey: QueryKey, meta?: Record<string, unknown>) => ({
      queryKey,
      meta: meta && { writeSync: meta },
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        writes.read({ queryKey, signal }, async (headers) => {
          sent.push(headers);
          return 'data';
        }),
    }),
  };
}

/** 화면이 조회를 보고 있게 한다. */
function watch(queryClient: QueryClient, options: object) {
  const observer = new QueryObserver(queryClient, options as never);
  const stop = observer.subscribe(() => undefined);
  return { observer, stop };
}

async function settle() {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('쓰기 뒤 첫 조회의 헤더', () => {
  it('쓴 업무의 조회는 그 뒤 처음 성공할 때까지 헤더를 싣고, 다른 업무·쓰기 전 조회는 싣지 않는다', async () => {
    const { queryClient, writes } = tab();
    const read = reader(writes);
    await queryClient.fetchQuery(read.options(['orgs', 'list']));
    await writes.write([['orgs']], async () => 'ok');
    await queryClient.fetchQuery({ ...read.options(['orgs', 'list']), staleTime: 0 });
    await queryClient.fetchQuery({ ...read.options(['orgs', 'list']), staleTime: 0 });
    await queryClient.fetchQuery(read.options(['orgs', 'detail', 1]));
    await queryClient.fetchQuery(read.options(['managers', 'list']));
    expect(read.sent).toEqual([undefined, HEADERS, undefined, HEADERS, undefined]);
  });

  it('실패한 조회는 확인으로 치지 않고, 조회 중 새 쓰기가 생기면 먼저 시작한 조회의 성공은 새 쓰기를 확인하지 않는다', async () => {
    const { writes } = tab();
    const sent: (Record<string, string> | undefined)[] = [];
    await writes.write([['orgs']], async () => 'ok');
    const signal = new AbortController().signal;
    await expect(
      writes.read({ queryKey: ['orgs'], signal }, async (headers) => {
        sent.push(headers);
        throw new RequestFailure({ kind: 'network' });
      })
    ).rejects.toBeInstanceOf(RequestFailure);
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => {
      sent.push(headers);
      await writes.write([['orgs']], async () => 'again');
      return 'data';
    });
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    expect(sent).toEqual([HEADERS, HEADERS, HEADERS, undefined]);
  });

  it('업무 거절은 표시하지 않고, 반영 여부를 모르는 실패는 모든 업무를 표시한다', async () => {
    const { writes } = tab();
    const signal = new AbortController().signal;
    const sent: (Record<string, string> | undefined)[] = [];
    await expect(writes.write([['orgs']], async () => Promise.reject(new RequestFailure({ kind: 'business' })))).rejects.toThrow();
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    await expect(
      writes.write([], async () => Promise.reject(new RequestFailure({ kind: 'network', resultUnknown: true })))
    ).rejects.toThrow();
    await writes.read({ queryKey: ['managers'], signal }, async (headers) => sent.push(headers));
    expect(sent).toEqual([undefined, HEADERS]);
  });

  it('로그인이 바뀌면 표시를 버리고, 이전 로그인에서 시작한 조회의 늦은 성공은 새 로그인의 쓰기를 확인하지 않는다', async () => {
    const { writes, session } = tab();
    const signal = new AbortController().signal;
    const sent: (Record<string, string> | undefined)[] = [];
    await writes.write([['orgs']], async () => 'ok');
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => {
      sent.push(headers);
      session.start({ accessToken: 'other' });
      await writes.write([['orgs']], async () => 'ok');
      return 'data';
    });
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    session.start({ accessToken: 'third' });
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    expect(sent).toEqual([HEADERS, HEADERS, undefined]);
  });

  it('취소된 조회는 응답이 와도 확인으로 치지 않는다', async () => {
    const { writes } = tab();
    const sent: (Record<string, string> | undefined)[] = [];
    await writes.write([['orgs']], async () => 'ok');
    const leaving = new AbortController();
    await writes.read({ queryKey: ['orgs'], signal: leaving.signal }, async (headers) => {
      sent.push(headers);
      leaving.abort();
      return 'late';
    });
    await writes.read({ queryKey: ['orgs'], signal: new AbortController().signal }, async (headers) => sent.push(headers));
    expect(sent).toEqual([HEADERS, HEADERS]);
  });

  it('이전 로그인에서 결과를 모르게 끝난 쓰기는 새 로그인의 조회를 표시하지 않는다', async () => {
    const { writes, session } = tab();
    const signal = new AbortController().signal;
    const sent: (Record<string, string> | undefined)[] = [];
    await expect(
      writes.write([['orgs']], async () => {
        session.start({ accessToken: 'other' });
        throw new RequestFailure({ kind: 'network', resultUnknown: true });
      })
    ).rejects.toThrow();
    await writes.read({ queryKey: ['managers'], signal }, async (headers) => sent.push(headers));
    expect(sent).toEqual([undefined]);
  });

  it('같은 결과 불명 실패를 쓰기와 화면 수명이 함께 알려도 한 번만 표시한다', async () => {
    const { writes } = tab();
    const signal = new AbortController().signal;
    const sent: (Record<string, string> | undefined)[] = [];
    const failure = new RequestFailure({ kind: 'network', resultUnknown: true });
    await expect(writes.write([['orgs']], async () => Promise.reject(failure))).rejects.toBe(failure);
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    writes.unknownWrite(failure, { here: true });
    await writes.read({ queryKey: ['orgs'], signal }, async (headers) => sent.push(headers));
    expect(sent).toEqual([HEADERS, undefined]);
  });

  it('모양이 다른 meta(writeSync가 아닌 이름의 reads 등)가 있어도 저장은 성공으로 끝난다', async () => {
    const { queryClient, writes } = tab();
    const views = [
      watch(queryClient, { queryKey: ['x'], meta: { reads: 'other-library', writeSync: { reads: 'broken' } }, queryFn: async () => 1 }),
      watch(queryClient, { queryKey: ['y'], meta: { writeSync: null }, queryFn: async () => 1 }),
    ];
    await settle();
    await expect(writes.write([['orgs']], async () => 'ok')).resolves.toBe('ok');
    for (const view of views) view.stop();
  });

  it('헤더를 선언하지 않으면 늘 헤더 없이 읽는다', async () => {
    const store = sharedStore();
    const session = createSession({ store, reissue: vi.fn() });
    session.start({ accessToken: 't' });
    const writes = createWriteSync({ queryClient: createQueryClient({ session, retry: 0 }), session });
    opened.push(writes);
    await writes.write([['orgs']], async () => 'ok');
    const headers = await writes.read({ queryKey: ['orgs'], signal: new AbortController().signal }, async (value) => value);
    expect(headers).toBeUndefined();
  });
});

describe('같은 탭에서 쓰기 뒤 다시 받기', () => {
  it('보고 있는 조회는 다시 받고, 화면에 없는 그 업무 캐시는 버리며, 다른 업무 캐시는 남긴다', async () => {
    const { queryClient, writes } = tab();
    const read = reader(writes);
    const list = watch(queryClient, { ...read.options(['orgs', 'list']), staleTime: Infinity });
    await settle();
    await queryClient.fetchQuery({ ...read.options(['orgs', 'detail', 1]), staleTime: Infinity });
    await queryClient.fetchQuery({ ...read.options(['managers']), staleTime: Infinity });
    read.sent.length = 0;
    await writes.write([['orgs']], async () => 'ok');
    await settle();
    expect(read.sent).toEqual([HEADERS]);
    expect(queryClient.getQueryData(['orgs', 'detail', 1])).toBeUndefined();
    expect(queryClient.getQueryData(['managers'])).toBe('data');
    list.stop();
  });

  it('쓰기를 보낼 때 보고 있던 수정 원본(editSource)은 다시 받지 않고, 그 뒤 새로 연 수정 원본은 다시 받는다', async () => {
    const { queryClient, writes } = tab();
    const read = reader(writes);
    const source = read.options(['orgs', 'edit', 1], { editSource: true });
    const form = watch(queryClient, { ...source, staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    let reopened: ReturnType<typeof watch> | undefined;
    await writes.write([['orgs']], async () => {
      form.stop();
      reopened = watch(queryClient, { ...source, staleTime: Infinity });
      return 'ok';
    });
    await settle();
    expect(read.sent).toEqual([HEADERS]);
    reopened?.stop();

    const staying = watch(queryClient, { ...source, staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    await writes.write([['orgs']], async () => 'ok');
    await settle();
    expect(read.sent).toEqual([]);
    staying.stop();
  });

  it('다른 조회를 읽는 합친 조회(reads)도 그 업무 쓰기 뒤 다시 받는다', async () => {
    const { queryClient, writes } = tab();
    const combined = vi.fn(async () => 'merged');
    const view = watch(queryClient, { queryKey: ['performances', 'filters'], meta: { writeSync: { reads: [['managers'], ['orgs']] } }, queryFn: combined, staleTime: Infinity });
    await settle();
    await writes.write([['orgs']], async () => 'ok');
    await settle();
    await writes.write([['venues']], async () => 'ok');
    await settle();
    expect(combined).toHaveBeenCalledTimes(2);
    view.stop();
  });

  it('쓰기를 시작한 로그인이 바뀌었으면 다시 받지 않는다', async () => {
    const { queryClient, writes, session } = tab();
    const read = reader(writes);
    const view = watch(queryClient, { ...read.options(['orgs']), staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    await writes.write([['orgs']], async () => {
      session.start({ accessToken: 'other' });
      return 'ok';
    });
    await settle();
    expect(read.sent).toEqual([]);
    // 새 로그인의 첫 조회도 이전 로그인의 쓰기 때문에 헤더를 싣지 않는다.
    await queryClient.fetchQuery(read.options(['orgs', 'list']));
    expect(read.sent).toEqual([undefined]);
    view.stop();
  });

  it('쓰기 전에 시작해 아직 끝나지 않은 첫 조회의 옛 응답은 결과가 되지 않고 다시 받는다', async () => {
    const { queryClient, writes } = tab();
    let answer!: (value: string) => void;
    const answers = ['before', 'after'];
    const fetches = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          const value = answers.shift()!;
          if (value === 'before') answer = resolve;
          else resolve(value);
        })
    );
    const view = watch(queryClient, { queryKey: ['orgs'], queryFn: fetches, staleTime: Infinity });
    await settle();
    await writes.write([['orgs']], async () => 'ok');
    answer('before');
    await settle();
    expect(queryClient.getQueryData(['orgs'])).toBe('after');
    view.stop();
  });

  it('화면을 떠난 뒤 받은 결과 불명 쓰기는 안 보는 캐시를 버리고, 떠났으면 지금 화면도 다시 받는다', async () => {
    const { queryClient, writes } = tab();
    const read = reader(writes);
    const view = watch(queryClient, { ...read.options(['managers']), staleTime: Infinity });
    await queryClient.fetchQuery({ ...read.options(['orgs']), staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    const failure = new RequestFailure({ kind: 'network', resultUnknown: true });
    writes.unknownWrite(failure, { here: true });
    await settle();
    expect(queryClient.getQueryData(['orgs'])).toBeUndefined();
    expect(read.sent).toEqual([]);
    writes.unknownWrite(failure, { here: false });
    await settle();
    expect(read.sent).toEqual([HEADERS]);
    view.stop();
  });
});

describe('대상이 이미 없다는 거절 뒤 다시 받기(refreshWhenRejected)', () => {
  const gone = () => new RequestFailure({ kind: 'not-found' });

  it('앱이 다시 받으라고 판정한 거절은 실패를 그대로 돌려주고, 보고 있는 그 업무 조회를 헤더와 함께 한 번 다시 받으며 화면에 없는 캐시는 버린다', async () => {
    const { queryClient, writes } = tab();
    const read = reader(writes);
    const list = watch(queryClient, { ...read.options(['orgs', 'list']), staleTime: Infinity });
    await settle();
    await queryClient.fetchQuery({ ...read.options(['orgs', 'detail', 1]), staleTime: Infinity });
    await queryClient.fetchQuery({ ...read.options(['managers']), staleTime: Infinity });
    read.sent.length = 0;
    const failure = gone();
    const judged: unknown[] = [];
    await expect(
      writes.write([['orgs']], async () => Promise.reject(failure), {
        refreshWhenRejected: (error) => {
          judged.push(error);
          return true;
        },
      })
    ).rejects.toBe(failure);
    await settle();
    expect(judged).toEqual([failure]);
    expect(read.sent).toEqual([HEADERS]);
    expect(queryClient.getQueryData(['orgs', 'detail', 1])).toBeUndefined();
    expect(queryClient.getQueryData(['managers'])).toBe('data');
    list.stop();
  });

  it('앱이 다시 받지 않는다고 판정했거나 판정을 주지 않은 거절은 다시 받지도 표시하지도 않는다', async () => {
    const { queryClient, writes } = tab();
    const read = reader(writes);
    const list = watch(queryClient, { ...read.options(['orgs', 'list']), staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    await expect(writes.write([['orgs']], async () => Promise.reject(gone()), { refreshWhenRejected: () => false })).rejects.toThrow();
    await expect(writes.write([['orgs']], async () => Promise.reject(gone()))).rejects.toThrow();
    await settle();
    expect(read.sent).toEqual([]);
    await queryClient.fetchQuery({ ...read.options(['orgs', 'detail', 2]), staleTime: 0 });
    expect(read.sent).toEqual([undefined]);
    list.stop();
  });

  it('다시 받기를 기다리지 않고 실패를 먼저 돌려준다', async () => {
    const { queryClient, writes } = tab();
    let release: () => void = () => undefined;
    let calls = 0;
    const view = watch(queryClient, {
      queryKey: ['orgs', 'list'],
      staleTime: Infinity,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        writes.read({ queryKey: ['orgs', 'list'], signal }, async () => {
          calls += 1;
          if (calls > 1) await new Promise<void>((resolve) => (release = resolve));
          return 'data';
        }),
    });
    await settle();
    const settled = writes.write([['orgs']], async () => Promise.reject(gone()), { refreshWhenRejected: () => true }).then(
      () => 'resolved',
      () => 'rejected'
    );
    expect(await settled).toBe('rejected');
    await vi.waitFor(() => expect(calls).toBe(2));
    release();
    view.stop();
  });

  it('다른 탭에는 알리지 않는다', async () => {
    const a = tab();
    const b = tab(a.store);
    const read = reader(b.writes);
    const declared = watch(b.queryClient, { ...read.options(['orgs', 'options'], { otherTabWrites: true }), staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    await expect(a.writes.write([['orgs']], async () => Promise.reject(gone()), { refreshWhenRejected: () => true })).rejects.toThrow();
    await settle();
    await settle();
    expect(read.sent).toEqual([]);
    declared.stop();
  });

  it('쓰기를 시작한 로그인이 바뀌었으면 다시 받지 않고, 보내던 화면이 보던 수정 원본은 다시 받지 않는다', async () => {
    const { queryClient, writes, session } = tab();
    const read = reader(writes);
    const form = watch(queryClient, { ...read.options(['orgs', 'edit', 1], { editSource: true }), staleTime: Infinity });
    const list = watch(queryClient, { ...read.options(['orgs', 'list']), staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    await expect(writes.write([['orgs']], async () => Promise.reject(gone()), { refreshWhenRejected: () => true })).rejects.toThrow();
    await settle();
    // 목록만 다시 받는다. 수정 원본(입력 중인 폼)은 그대로다.
    expect(read.sent).toEqual([HEADERS]);
    read.sent.length = 0;
    await expect(
      writes.write([['orgs']], async () => {
        session.start({ accessToken: 'other' });
        return Promise.reject(gone());
      }, { refreshWhenRejected: () => true })
    ).rejects.toThrow();
    await settle();
    expect(read.sent).toEqual([]);
    // 새 로그인의 첫 조회도 이전 로그인의 거절 때문에 헤더를 싣지 않는다.
    await queryClient.fetchQuery(read.options(['orgs', 'list', 2]));
    expect(read.sent).toEqual([undefined]);
    form.stop();
    list.stop();
  });

  it('반영 여부를 모르는 실패는 판정을 묻지 않고 기존처럼 모든 업무를 표시한다', async () => {
    const { writes } = tab();
    const signal = new AbortController().signal;
    const sent: (Record<string, string> | undefined)[] = [];
    const judge = vi.fn(() => true);
    await expect(
      writes.write([['orgs']], async () => Promise.reject(new RequestFailure({ kind: 'network', resultUnknown: true })), { refreshWhenRejected: judge })
    ).rejects.toThrow();
    await writes.read({ queryKey: ['managers'], signal }, async (headers) => sent.push(headers));
    expect(judge).not.toHaveBeenCalled();
    expect(sent).toEqual([HEADERS]);
  });
});

describe('같은 로그인의 다른 탭', () => {
  it('다른 탭 저장은 otherTabWrites로 선언한 보고 있는 조회만 다시 받고, 그 조회는 쓰기 뒤 헤더를 싣는다', async () => {
    const a = tab();
    const b = tab(a.store);
    const read = reader(b.writes);
    const options = read.options(['managers', 'options'], { otherTabWrites: true });
    const declared = watch(b.queryClient, { ...options, staleTime: Infinity });
    const plain = watch(b.queryClient, { ...read.options(['managers', 'list']), staleTime: Infinity });
    await settle();
    read.sent.length = 0;
    await a.writes.write([['managers']], async () => 'ok');
    await vi.waitFor(() => expect(read.sent).toEqual([HEADERS]));
    declared.stop();
    plain.stop();
  });

  it('다른 로그인의 탭에는 알리지 않고, 채널을 주지 않으면 알리지 않는다', async () => {
    const a = tab();
    const other = tab(sharedStore());
    const silent = tab(a.store, { channel: false });
    const fromOther = vi.fn(async () => 'x');
    const fromSilent = vi.fn(async () => 'x');
    const views = [
      watch(other.queryClient, { queryKey: ['managers'], meta: { writeSync: { otherTabWrites: true } }, queryFn: fromOther, staleTime: Infinity }),
      watch(silent.queryClient, { queryKey: ['managers'], meta: { writeSync: { otherTabWrites: true } }, queryFn: fromSilent, staleTime: Infinity }),
    ];
    await settle();
    await a.writes.write([['managers']], async () => 'ok');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fromOther).toHaveBeenCalledTimes(1);
    expect(fromSilent).toHaveBeenCalledTimes(1);
    for (const view of views) view.stop();
  });

  it('다른 탭 저장은 그 업무를 읽는 합친 조회도 다시 받는다', async () => {
    const a = tab();
    const b = tab(a.store);
    const combined = vi.fn(async () => 'merged');
    const view = watch(b.queryClient, { queryKey: ['performances', 'filters'], meta: { writeSync: { otherTabWrites: true, reads: [['managers']] } }, queryFn: combined, staleTime: Infinity });
    await settle();
    await a.writes.write([['managers']], async () => 'ok');
    await vi.waitFor(() => expect(combined).toHaveBeenCalledTimes(2));
    view.stop();
  });

  it('다른 탭 저장 전에 시작해 아직 끝나지 않은 첫 조회의 옛 응답은 결과가 되지 않는다', async () => {
    const a = tab();
    const b = tab(a.store);
    let answer!: (value: string) => void;
    const answers = ['before', 'after'];
    const fetches = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          const value = answers.shift()!;
          if (value === 'before') answer = resolve;
          else resolve(value);
        })
    );
    const view = watch(b.queryClient, { queryKey: ['managers'], meta: { writeSync: { otherTabWrites: true } }, queryFn: fetches, staleTime: Infinity });
    await settle();
    await a.writes.write([['managers']], async () => 'ok');
    await vi.waitFor(() => expect(fetches).toHaveBeenCalledTimes(2));
    answer('before');
    await settle();
    expect(b.queryClient.getQueryData(['managers'])).toBe('after');
    view.stop();
  });

  it('알림을 받아 처리하는 사이 로그인이 바뀌면 이전 로그인의 알림으로 다시 받지 않는다', async () => {
    const a = tab();
    // 로그인 변경 때 캐시를 비우지 않는 QueryClient로, 동기화 자신의 확인만 본다.
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
    const session = createSession({ store: a.store, reissue: vi.fn() });
    const writes = createWriteSync({ queryClient, session, tabChannel: 'test:writes', readAfterWrite: { headers: HEADERS } });
    opened.push(writes);
    const fetches = vi.fn(async () => 'x');
    const view = watch(queryClient, { queryKey: ['managers'], meta: { writeSync: { otherTabWrites: true } }, queryFn: fetches, staleTime: Infinity });
    await settle();
    const cancel = queryClient.cancelQueries.bind(queryClient);
    const cancelled = vi.spyOn(queryClient, 'cancelQueries').mockImplementation(async (...args) => {
      session.start({ accessToken: 'next' });
      return cancel(...args);
    });
    await a.writes.write([['managers']], async () => 'ok');
    await vi.waitFor(() => expect(cancelled).toHaveBeenCalled());
    await settle();
    expect(fetches).toHaveBeenCalledTimes(1);
    view.stop();
  });

  it('로그인이 바뀌면 새 로그인의 채널로 옮겨 듣고, 이전 로그인의 채널은 듣지 않는다', async () => {
    const a = tab();
    const b = tab(a.store);
    const before = a.session.current()!.sessionId;
    a.session.start({ accessToken: 'next' });
    await settle();
    const fetches = vi.fn(async () => 'x');
    const view = watch(b.queryClient, { queryKey: ['managers'], meta: { writeSync: { otherTabWrites: true } }, queryFn: fetches, staleTime: Infinity });
    await settle();
    const stale = new BroadcastChannel(`test:writes:${before}`);
    stale.postMessage([['managers']]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    stale.close();
    expect(fetches).toHaveBeenCalledTimes(1);
    await a.writes.write([['managers']], async () => 'ok');
    await vi.waitFor(() => expect(fetches).toHaveBeenCalledTimes(2));
    view.stop();
  });
});

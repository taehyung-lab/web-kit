// 파일 책임: 세션 수명(세대·시작/종료·다른 탭 변경·재발급 단일 비행)의 관찰 결과를 검사한다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestFailure } from '../src/failure';
import { createSession, type ReissueEndCodes, type SessionChange, type SessionStore, type StoredSession } from '../src/session/session';

interface Credentials {
  readonly accessToken: string;
  readonly loginId: string;
}

/** 다른 탭을 흉내 내는 저장소. `external`로 다른 탭의 쓰기를 알린다. */
function memoryStore(initial: StoredSession<Credentials> | null = null) {
  let value = initial;
  const listeners = new Set<(next: StoredSession<Credentials> | null) => void>();
  const store: SessionStore<Credentials> = {
    read: () => value,
    write: (next) => {
      value = next;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    store,
    get value() {
      return value;
    },
    external(next: StoredSession<Credentials> | null) {
      value = next;
      for (const listener of listeners) listener(next);
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const origin = new RequestFailure({ kind: 'unauthorized', status: 401, code: '4002' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('시작·종료와 세대', () => {
  it('시작은 세대를 올리고 저장하며, 종료는 한 번만 알린다', () => {
    const memory = memoryStore();
    const session = createSession({ store: memory.store, reissue: vi.fn() });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    const before = session.generation();
    session.start({ accessToken: 't1', loginId: 'u' });
    expect(session.generation()).toBe(before + 1);
    expect(session.current()?.credentials.accessToken).toBe('t1');
    expect(memory.value?.credentials.accessToken).toBe('t1');
    session.end(origin);
    session.end(origin);
    expect(memory.value).toBeNull();
    expect(session.current()).toBeNull();
    expect(changes.map((change) => change.kind)).toEqual(['started', 'ended']);
    expect(changes[1]).toEqual({ kind: 'ended', by: 'local', cause: origin });
  });

  it('저장된 세션으로 시작한다', () => {
    const memory = memoryStore({ sessionId: 's', credentials: { accessToken: 't0', loginId: 'u' } });
    const session = createSession({ store: memory.store, reissue: vi.fn() });
    expect(session.current()?.credentials.accessToken).toBe('t0');
  });
});

describe('다른 탭의 변경', () => {
  it('같은 세션의 토큰 회전은 세대를 바꾸지 않는다', () => {
    const memory = memoryStore();
    const session = createSession({ store: memory.store, reissue: vi.fn() });
    session.start({ accessToken: 't1', loginId: 'u' });
    const generation = session.generation();
    const sessionId = memory.value!.sessionId;
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    memory.external({ sessionId, credentials: { accessToken: 't2', loginId: 'u' } });
    expect(session.generation()).toBe(generation);
    expect(session.current()?.credentials.accessToken).toBe('t2');
    expect(changes).toEqual([]);
  });

  it('다른 세션으로 바뀌거나 지워지면 세대를 올리고 알린다', () => {
    const memory = memoryStore();
    const session = createSession({ store: memory.store, reissue: vi.fn() });
    session.start({ accessToken: 't1', loginId: 'u' });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    const generation = session.generation();
    memory.external({ sessionId: 'other', credentials: { accessToken: 'x', loginId: 'v' } });
    expect(session.generation()).toBe(generation + 1);
    expect(session.current()?.credentials.loginId).toBe('v');
    memory.external(null);
    expect(session.generation()).toBe(generation + 2);
    expect(session.current()).toBeNull();
    expect(changes.map((change) => change.kind)).toEqual(['replaced', 'ended']);
    expect(changes[1]).toEqual({ kind: 'ended', by: 'other-tab' });
  });
});

describe('재발급', () => {
  it('같은 세대의 동시 재발급은 한 번만 나가고 같은 세션으로 저장한다', async () => {
    vi.stubGlobal('navigator', {});
    const memory = memoryStore();
    const pending = deferred<Credentials>();
    const reissue = vi.fn(() => pending.promise);
    const session = createSession({ store: memory.store, reissue });
    session.start({ accessToken: 't1', loginId: 'u' });
    const sessionId = memory.value!.sessionId;
    const generation = session.generation();
    const first = session.refresh(generation, 't1', origin);
    const second = session.refresh(generation, 't1', origin);
    pending.resolve({ accessToken: 't2', loginId: 'u' });
    await expect(first).resolves.toBe('t2');
    await expect(second).resolves.toBe('t2');
    expect(reissue).toHaveBeenCalledTimes(1);
    expect(reissue).toHaveBeenCalledWith({ accessToken: 't1', loginId: 'u' });
    expect(memory.value).toEqual({ sessionId, credentials: { accessToken: 't2', loginId: 'u' } });
    expect(session.generation()).toBe(generation);
  });

  it('요청이 쓴 토큰보다 새 토큰이 이미 있으면 재발급하지 않고 그것을 쓴다', async () => {
    const memory = memoryStore();
    const reissue = vi.fn();
    const session = createSession({ store: memory.store, reissue });
    session.start({ accessToken: 't1', loginId: 'u' });
    memory.external({ sessionId: memory.value!.sessionId, credentials: { accessToken: 't2', loginId: 'u' } });
    await expect(session.refresh(session.generation(), 't1', origin)).resolves.toBe('t2');
    expect(reissue).not.toHaveBeenCalled();
  });

  it('재발급이 401로 거절되면 원 요청 실패를 사유로 세션을 한 번 끝내고 대기자는 취소로 끝난다', async () => {
    const memory = memoryStore();
    const session = createSession({
      store: memory.store,
      reissue: async () => {
        throw new RequestFailure({ kind: 'unauthorized', status: 401 });
      },
    });
    session.start({ accessToken: 't1', loginId: 'u' });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    const generation = session.generation();
    const results = await Promise.allSettled([session.refresh(generation, 't1', origin), session.refresh(generation, 't1', origin)]);
    for (const result of results) {
      expect(result.status).toBe('rejected');
      expect((result as PromiseRejectedResult).reason).toMatchObject({ kind: 'cancelled' });
    }
    expect(changes).toEqual([{ kind: 'ended', by: 'server', cause: origin }]);
    expect(memory.value).toBeNull();
  });

  it('일시 실패는 세션을 유지하고 그 실패를 돌려준다', async () => {
    const memory = memoryStore();
    const transient = new RequestFailure({ kind: 'server-error', status: 503 });
    const session = createSession({
      store: memory.store,
      reissue: async () => {
        throw transient;
      },
    });
    session.start({ accessToken: 't1', loginId: 'u' });
    await expect(session.refresh(session.generation(), 't1', origin)).rejects.toBe(transient);
    expect(session.current()?.credentials.accessToken).toBe('t1');
  });

  it('재발급 자체의 403은 원 요청의 forbidden이 아니라 contract다', async () => {
    const memory = memoryStore();
    const session = createSession({
      store: memory.store,
      reissue: async () => {
        throw new RequestFailure({ kind: 'forbidden', status: 403, code: '3005' });
      },
    });
    session.start({ accessToken: 't1', loginId: 'u' });
    await expect(session.refresh(session.generation(), 't1', origin)).rejects.toMatchObject({
      kind: 'contract',
      status: 403,
      code: '3005',
    });
    expect(session.current()).not.toBeNull();
  });

  it('세대가 바뀐 뒤 도착한 재발급 결과는 저장·종료하지 않는다', async () => {
    const memory = memoryStore();
    const pending = deferred<Credentials>();
    const session = createSession({ store: memory.store, reissue: () => pending.promise });
    session.start({ accessToken: 't1', loginId: 'u' });
    const refresh = session.refresh(session.generation(), 't1', origin);
    session.start({ accessToken: 'n1', loginId: 'other' });
    pending.resolve({ accessToken: 't2', loginId: 'u' });
    await expect(refresh).rejects.toMatchObject({ kind: 'cancelled' });
    expect(session.current()?.credentials.accessToken).toBe('n1');
    expect(memory.value?.credentials.accessToken).toBe('n1');
  });

  it('지난 세대의 재발급 요청은 시작하지 않는다', async () => {
    const memory = memoryStore();
    const reissue = vi.fn();
    const session = createSession({ store: memory.store, reissue });
    session.start({ accessToken: 't1', loginId: 'u' });
    const old = session.generation();
    session.start({ accessToken: 'n1', loginId: 'u' });
    await expect(session.refresh(old, 't1', origin)).rejects.toMatchObject({ kind: 'cancelled' });
    expect(reissue).not.toHaveBeenCalled();
  });

  it('Web Locks가 있으면 그 안에서 저장값을 다시 읽어 다른 탭의 재발급 결과를 재사용한다', async () => {
    const memory = memoryStore();
    const reissue = vi.fn();
    const request = vi.fn(async (_name: string, task: () => Promise<unknown>) => {
      // 다른 탭이 lock을 먼저 잡고 회전을 끝냈다.
      memory.external({ sessionId: memory.value!.sessionId, credentials: { accessToken: 'tab2', loginId: 'u' } });
      return task();
    });
    vi.stubGlobal('navigator', { locks: { request } });
    const session = createSession({ store: memory.store, reissue });
    session.start({ accessToken: 't1', loginId: 'u' });
    await expect(session.refresh(session.generation(), 't1', origin)).resolves.toBe('tab2');
    expect(request).toHaveBeenCalledTimes(1);
    expect(reissue).not.toHaveBeenCalled();
  });

  it('원 요청 없이도 재발급할 수 있다', async () => {
    vi.stubGlobal('navigator', {});
    const memory = memoryStore();
    const session = createSession({ store: memory.store, reissue: async () => ({ accessToken: 't2', loginId: 'u' }) });
    session.start({ accessToken: 't1', loginId: 'u' });
    await expect(session.refresh(session.generation(), 't1')).resolves.toBe('t2');
  });

  it('재발급 실패도 결과 코드 표로 판정한다: 종료 행이면 그 실패를 사유로 끝낸다', async () => {
    vi.stubGlobal('navigator', {});
    const memory = memoryStore();
    const terminal = new RequestFailure({ kind: 'business', status: 200, code: 'E_ENDED', messageKey: 'sessionEnded', endsSession: true });
    const session = createSession({
      store: memory.store,
      reissue: async () => {
        throw terminal;
      },
    });
    session.start({ accessToken: 't1', loginId: 'u' });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    await expect(session.refresh(session.generation(), 't1', origin)).rejects.toMatchObject({ kind: 'cancelled' });
    expect(changes).toEqual([{ kind: 'ended', by: 'server', cause: terminal }]);
  });

  describe('재발급 응답 전용 종료 표(reissueEnd)', () => {
    const reissueEnd: ReissueEndCodes = { codes: { E_REPLACED: 'ended.replaced', E_REFRESH: 'ended.refresh' }, unauthorizedMessageKey: 'ended.expired' };
    async function endWith(thrown: RequestFailure, table: ReissueEndCodes = reissueEnd) {
      vi.stubGlobal('navigator', {});
      const memory = memoryStore();
      const session = createSession({
        store: memory.store,
        reissue: async () => {
          throw thrown;
        },
        reissueEnd: table,
      });
      session.start({ accessToken: 't1', loginId: 'u' });
      const changes: SessionChange[] = [];
      session.subscribe((change) => changes.push(change));
      const result = await session.refresh(session.generation(), 't1', origin).then(
        () => 'resolved',
        (reason: unknown) => reason,
      );
      return { session, changes, result };
    }

    it.each([
      ['HTTP 200 봉투의 코드', new RequestFailure({ kind: 'business', status: 200, code: 'E_REPLACED', requestId: 'r1' }), 'ended.replaced'],
      ['401과 함께 온 코드', new RequestFailure({ kind: 'unauthorized', status: 401, code: 'E_REFRESH' }), 'ended.refresh'],
      ['일반 표의 종료 행이어도 재발급 표의 문구가 앞선다', new RequestFailure({ kind: 'business', status: 200, code: 'E_REPLACED', messageKey: 'general', endsSession: true }), 'ended.replaced'],
      ['표에 없는 401', new RequestFailure({ kind: 'unauthorized', status: 401, code: 'OTHER' }), 'ended.expired'],
      ['코드 없는 401', new RequestFailure({ kind: 'unauthorized', status: 401 }), 'ended.expired'],
    ])('%s는 그 재발급 실패에 종료 문구 키를 실어 세션을 끝낸다', async (_name, thrown, messageKey) => {
      const { changes, result, session } = await endWith(thrown);
      expect(result).toMatchObject({ kind: 'cancelled' });
      expect(session.current()).toBeNull();
      expect(changes).toHaveLength(1);
      const change = changes[0] as Extract<SessionChange, { kind: 'ended' }>;
      expect(change).toMatchObject({ kind: 'ended', by: 'server' });
      expect(change.cause).toMatchObject({ kind: thrown.kind, status: thrown.status, code: thrown.code, requestId: thrown.requestId, messageKey, endsSession: true });
    });

    it('표에 없는 코드의 일시 실패는 세션을 유지하고 받은 실패를 그대로 돌려준다', async () => {
      const transient = new RequestFailure({ kind: 'server-error', status: 503, code: 'OTHER' });
      const { changes, result, session } = await endWith(transient);
      expect(result).toBe(transient);
      expect(changes).toEqual([]);
      expect(session.current()?.credentials.accessToken).toBe('t1');
    });

    it('표의 코드는 일시 실패 status로 와도 세션을 끝낸다', async () => {
      const { changes } = await endWith(new RequestFailure({ kind: 'server-error', status: 503, code: 'E_REFRESH' }));
      expect(changes).toMatchObject([{ kind: 'ended', by: 'server', cause: { messageKey: 'ended.refresh', endsSession: true } }]);
    });

    it('unauthorizedMessageKey를 생략하면 401은 기존처럼 원 요청 실패를 사유로 끝낸다', async () => {
      const { changes } = await endWith(new RequestFailure({ kind: 'unauthorized', status: 401 }), { codes: { E_REPLACED: 'ended.replaced' } });
      expect(changes).toEqual([{ kind: 'ended', by: 'server', cause: origin }]);
    });

    it('표 키는 객체 기본 속성 이름과 섞이지 않는다', async () => {
      const failure = new RequestFailure({ kind: 'business', status: 200, code: 'constructor' });
      const { changes, result } = await endWith(failure);
      expect(result).toBe(failure);
      expect(changes).toEqual([]);
    });
  });

  it('원 요청 없는 재발급의 401은 재발급 실패를 사유로 끝낸다', async () => {
    vi.stubGlobal('navigator', {});
    const memory = memoryStore();
    const rejected = new RequestFailure({ kind: 'unauthorized', status: 401 });
    const session = createSession({
      store: memory.store,
      reissue: async () => {
        throw rejected;
      },
    });
    session.start({ accessToken: 't1', loginId: 'u' });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    await expect(session.refresh(session.generation(), 't1')).rejects.toMatchObject({ kind: 'cancelled' });
    expect(changes).toEqual([{ kind: 'ended', by: 'server', cause: rejected }]);
  });
});

it.each([null, { sessionId: 'other', credentials: { accessToken: 'external', loginId: 'other' } }])(
  '이벤트보다 먼저 발견한 외부 세션 %j로 재발급을 취소한다',
  async (external) => {
    vi.stubGlobal('navigator', {});
    const memory = memoryStore();
    const reissue = vi.fn();
    const session = createSession({ store: memory.store, reissue });
    session.start({ accessToken: 'initial', loginId: 'one' });
    const generation = session.generation();
    memory.store.write(external);
    await expect(session.refresh(generation, 'initial')).rejects.toMatchObject({ kind: 'cancelled' });
    expect(reissue).not.toHaveBeenCalled();
    expect(session.current()).toEqual(external);
    session.dispose();
  },
);
it('늦은 재발급은 이벤트가 대기 중인 외부 계정을 덮지 않는다', async () => {
  vi.stubGlobal('navigator', {});
  const memory = memoryStore();
  const pending = deferred<Credentials>();
  const session = createSession({ store: memory.store, reissue: () => pending.promise });
  session.start({ accessToken: 'initial', loginId: 'one' });
  const refresh = session.refresh(session.generation(), 'initial');
  const other = { sessionId: 'other', credentials: { accessToken: 'external', loginId: 'other' } };
  memory.store.write(other);
  pending.resolve({ accessToken: 'late', loginId: 'one' });
  await expect(refresh).rejects.toMatchObject({ kind: 'cancelled' });
  expect(memory.value).toEqual(other);
  session.dispose();
});
it('dispose는 영속 로그아웃 없이 구독과 늦은 결과를 해제한다', async () => {
  vi.stubGlobal('navigator', {});
  const memory = memoryStore();
  const pending = deferred<Credentials>();
  const session = createSession({ store: memory.store, reissue: () => pending.promise });
  session.start({ accessToken: 'initial', loginId: 'one' });
  const saved = memory.value;
  const refresh = session.refresh(session.generation(), 'initial');
  const listener = vi.fn();
  session.subscribe(listener);
  session.dispose();
  session.dispose();
  pending.resolve({ accessToken: 'late', loginId: 'one' });
  await expect(refresh).rejects.toMatchObject({ kind: 'cancelled' });
  expect(memory.value).toEqual(saved);
  memory.external(null);
  expect(listener).not.toHaveBeenCalled();
  expect(session.current()).toBeNull();
});

it.each([
  new RequestFailure({ kind: 'unauthorized', status: 401 }),
  new RequestFailure({ kind: 'business', status: 200, endsSession: true }),
])('이전 재발급의 인증 실패는 이벤트 대기 중인 새 계정을 종료하지 않는다', async (failure) => {
  vi.stubGlobal('navigator', {});
  const memory = memoryStore();
  const pending = deferred<Credentials>();
  const session = createSession({ store: memory.store, reissue: () => pending.promise });
  session.start({ accessToken: 'initial', loginId: 'one' });
  const refresh = session.refresh(session.generation(), 'initial');
  const other = { sessionId: 'other', credentials: { accessToken: 'external', loginId: 'other' } };
  memory.store.write(other);
  pending.reject(failure);
  await expect(refresh).rejects.toMatchObject({ kind: 'cancelled' });
  expect(memory.value).toEqual(other);
  expect(session.current()).toEqual(other);
  session.dispose();
});

describe('종료는 이 탭이 아는 세션일 때만', () => {
  // 다른 탭이 저장소를 바꿨는데 그 알림(storage 이벤트)이 아직 이 탭에 오지 않은 순간이다.
  const other = { sessionId: 'other', credentials: { accessToken: 'external', loginId: 'other' } };

  it.each([
    ['유휴 만료', (session: ReturnType<typeof createSession<Credentials>>) => session.expireIdle()],
    ['로그아웃', (session: ReturnType<typeof createSession<Credentials>>) => session.end()],
    ['서버 종료', (session: ReturnType<typeof createSession<Credentials>>) => session.expire(origin)],
  ])('%s: 저장소가 다른 계정이면 그 계정을 지우지 않고 교체로 받아들이며 서버 로그아웃을 보내지 않는다', (_name, finish) => {
    const memory = memoryStore();
    const signOut = vi.fn(async () => undefined);
    const session = createSession({ store: memory.store, reissue: vi.fn(), signOut });
    session.start({ accessToken: 'mine', loginId: 'one' });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    memory.store.write(other);
    finish(session);
    expect(memory.value).toEqual(other);
    expect(session.current()).toEqual(other);
    expect(changes).toEqual([{ kind: 'replaced' }]);
    expect(signOut).not.toHaveBeenCalled();
    // 늦게 도착한 알림은 같은 세션이라 다시 알리지 않는다.
    memory.external(other);
    expect(changes).toEqual([{ kind: 'replaced' }]);
  });

  it('저장소가 비어 있으면(다른 탭 로그아웃·읽을 수 없는 저장소) 지킬 계정이 없으므로 이 탭의 종료로 끝내고 서버 로그아웃을 보낸다', () => {
    const memory = memoryStore();
    const signOut = vi.fn(async () => undefined);
    const session = createSession({ store: memory.store, reissue: vi.fn(), signOut });
    session.start({ accessToken: 'mine', loginId: 'one' });
    const changes: SessionChange[] = [];
    session.subscribe((change) => changes.push(change));
    memory.store.write(null);
    session.end();
    expect(changes).toEqual([{ kind: 'ended', by: 'local' }]);
    expect(signOut).toHaveBeenCalledWith({ accessToken: 'mine', loginId: 'one' });
  });

  it('저장소가 같은 세션(토큰만 회전)이면 그대로 끝내고 최신 토큰으로 서버 로그아웃을 보낸다', () => {
    const memory = memoryStore();
    const signOut = vi.fn(async () => undefined);
    const session = createSession({ store: memory.store, reissue: vi.fn(), signOut });
    session.start({ accessToken: 'mine', loginId: 'one' });
    const sessionId = memory.value!.sessionId;
    memory.store.write({ sessionId, credentials: { accessToken: 'rotated', loginId: 'one' } });
    session.expireIdle();
    expect(memory.value).toBeNull();
    expect(signOut).toHaveBeenCalledWith({ accessToken: 'rotated', loginId: 'one' });
  });
});

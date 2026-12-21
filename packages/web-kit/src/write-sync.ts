// 파일 책임: 업무 쓰기 뒤 조회를 다시 받는 공통 순서. 같은 탭의 다시 받기, 같은 로그인의 다른 탭 알림,
// 쓰기 뒤 첫 조회에 프로젝트 헤더 싣기(쓰기 DB에서 읽기 등)를 한 곳에서 한다.
//
// 값의 흐름(예: 소속그룹 수정)
//  1. write([['orgs']], 저장): 성공하면 ['orgs'] 아래 쓰기 번호를 올리고, 다른 탭에 키를 알리고, 같은 탭의 ['orgs'] 조회를 다시 받는다.
//  2. read(['orgs','list']): 그 조회가 확인한 번호가 쓰기 번호보다 작으면 이번 실행에 헤더를 싣고, 같은 로그인에서 성공하면 확인한다.
//  3. 로그인이 끝나거나 바뀌면 번호·확인을 모두 버린다.
import { hashKey, partialMatchKey, type Query, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { isRequestFailure } from './failure';
import type { Credentials, Session } from './session/session';

/**
 * 조회 meta의 `writeSync` 아래에 선언한다(`meta: { writeSync: { reads: [...] } }`). 다른 meta 이름과 섞이지 않게 한 이름 아래 둔다.
 * 업무 조회 입구가 붙이고 화면 코드는 적지 않는다.
 */
export interface WriteSyncMeta {
  /** 이 조회가 결과를 합쳐 읽는 다른 조회의 키. 그 키의 쓰기(같은 탭·다른 탭)에도 다시 받는다. */
  readonly reads?: readonly QueryKey[];
  /** 같은 로그인의 다른 탭에서 저장한 업무도 다시 받는다(여러 화면이 함께 쓰는 선택지 등). */
  readonly otherTabWrites?: true;
  /** 수정 원본. 이 조회를 보던 화면이 보낸 쓰기 뒤에는 다시 받지 않는다(저장하면 그 화면은 떠나고, 도착한 화면이 한 번 받는다). */
  readonly editSource?: true;
}

export interface WriteSyncOptions {
  /**
   * 확정 거절(반영 여부를 아는 실패) 뒤에도 keys를 다시 받아야 하는가. 실패의 뜻은 앱이 판정한다(키트는 세부 코드의 뜻을 모른다).
   * 예: 다른 탭에서 이미 지운 항목을 삭제해 "대상 없음"을 받으면 화면의 목록이 낡았으므로 다시 받는다.
   */
  readonly refreshWhenRejected?: (failure: unknown) => boolean;
}


export interface WriteSync {
  /**
   * 업무 쓰기. keys는 성공하면 다시 받을 업무 조회 키다([]는 다시 받을 조회가 없다).
   * 성공하면(쓰기를 시작한 로그인 그대로일 때) 표시 → 다른 탭 알림 → 화면에 없는 그 업무 캐시 버리기 → 진행 중인 옛 조회 끊기 → 다시 받기.
   * 반영 여부를 모르는 실패는 keys와 관계없이 모든 조회를 표시한다.
   * 확정 거절은 기본으로 아무것도 하지 않는다. options.refreshWhenRejected가 참이면(예: 바꾸려던 대상이 이미 없다는 거절)
   * 실패는 그대로 돌려주고, 이 탭에서만 keys를 표시하고 다시 받는다. 다시 받기를 기다리지 않고 다른 탭에는 알리지 않는다(이 탭이 본 거절일 뿐 새로 바꾼 것이 없다).
   */
  readonly write: <R>(keys: readonly QueryKey[], run: () => Promise<R>, options?: WriteSyncOptions) => Promise<R>;
  /** 조회 실행. 쓰기 뒤 이 조회가 처음 성공할 때까지 request에 readAfterWrite.headers를 넘긴다. */
  readonly read: <T>(
    context: { readonly queryKey: QueryKey; readonly signal: AbortSignal },
    request: (headers: Readonly<Record<string, string>> | undefined) => Promise<T>,
  ) => Promise<T>;
  /** write 밖에서 알게 된 결과 불명 쓰기(화면 수명의 실패 등). 안 보는 캐시를 버리고 모든 조회를 표시하며, 시작한 화면을 떠났으면 지금 화면도 다시 받는다. */
  readonly unknownWrite: (failure: object, where: { readonly here: boolean }) => void;
  /** 탭 통신과 세션 구독을 닫는다. */
  readonly dispose: () => void;
}

/** 조회 meta의 writeSync 표시. 모양이 다른 값은 표시가 없는 것으로 본다(판정 중 오류가 완료된 저장을 실패로 바꾸지 않게). */
function metaOf(query: Query): WriteSyncMeta {
  const declared: unknown = query.meta?.writeSync;
  if (typeof declared !== 'object' || declared === null) return {};
  const { reads, otherTabWrites, editSource } = declared as Record<string, unknown>;
  return {
    reads: Array.isArray(reads) ? reads.filter((key): key is QueryKey => Array.isArray(key)) : undefined,
    otherTabWrites: otherTabWrites === true ? true : undefined,
    editSource: editSource === true ? true : undefined,
  };
}

/** 이 조회가 written 아래 키를 읽는가(자기 키 또는 합쳐 읽는 키). */
function readsKey(query: Query, written: QueryKey): boolean {
  return partialMatchKey(query.queryKey, written) || readsOther(query, written);
}

function readsOther(query: Query, written: QueryKey): boolean {
  return metaOf(query).reads?.some((key) => partialMatchKey(key, written)) === true;
}

/**
 * 업무 쓰기 뒤 조회 동기화를 만든다.
 * tabChannel: 같은 로그인의 다른 탭에 알릴 BroadcastChannel 이름(키트가 로그인별로 나눈다). 없으면 알리지 않는다.
 * readAfterWrite.headers: 쓰기 뒤 첫 조회에 실을 헤더(서버 계약). 없으면 늘 헤더 없이 읽는다.
 */
export function createWriteSync<C extends Credentials>({
  queryClient,
  session,
  tabChannel,
  readAfterWrite,
}: {
  readonly queryClient: QueryClient;
  readonly session: Session<C>;
  readonly tabChannel?: string;
  readonly readAfterWrite?: { readonly headers: Readonly<Record<string, string>> };
}): WriteSync {
  // 쓰기 번호는 줄지 않는다. 그래서 이전 로그인에서 시작한 조회가 늦게 확인해도 새 로그인의 쓰기 번호보다 작아 새 쓰기를 덮지 않는다.
  let version = 0;
  /** 업무 키 → 그 키 아래 마지막 쓰기 번호. */
  const written = new Map<string, { readonly key: QueryKey; readonly version: number }>();
  /** 조회 키 → 헤더를 싣고 읽어 확인한 쓰기 번호. */
  const confirmed = new Map<string, number>();
  const markedFailures = new WeakSet<object>();

  function mark(key: QueryKey) {
    version += 1;
    written.set(hashKey(key), { key, version });
  }

  function markUnknown(failure: object) {
    if (markedFailures.has(failure)) return;
    markedFailures.add(failure);
    mark([]);
  }

  function pendingWrite(queryKey: QueryKey): number | undefined {
    let needed = 0;
    for (const entry of written.values()) if (entry.version > needed && partialMatchKey(queryKey, entry.key)) needed = entry.version;
    return needed > (confirmed.get(hashKey(queryKey)) ?? 0) ? needed : undefined;
  }

  // 다른 탭에는 업무 키만 보낸다. 조회 인자나 저장 결과는 각 탭이 서버에서 읽는다.
  let channel: BroadcastChannel | undefined;

  async function receive(source: BroadcastChannel, message: unknown) {
    if (source !== channel || !Array.isArray(message)) return;
    const keys = message.filter((key): key is QueryKey => Array.isArray(key));
    if (keys.length === 0) return;
    const filters = { predicate: (query: Query) => metaOf(query).otherTabWrites === true && keys.some((key) => readsKey(query, key)) };
    for (const query of queryClient.getQueryCache().findAll(filters)) mark(query.queryKey);
    await queryClient.cancelQueries(filters);
    if (source === channel) await queryClient.invalidateQueries(filters);
  }

  function followSession() {
    channel?.close();
    channel = undefined;
    const current = session.current();
    if (tabChannel === undefined || current === null || typeof globalThis.BroadcastChannel !== 'function') return;
    let connected: BroadcastChannel;
    try {
      connected = new globalThis.BroadcastChannel(`${tabChannel}:${current.sessionId}`);
    } catch {
      // 브라우저가 탭 통신을 막아도 같은 탭의 저장과 세션은 진행한다.
      return;
    }
    connected.onmessage = ({ data }: MessageEvent<unknown>) => void receive(connected, data);
    channel = connected;
  }

  function publish(keys: readonly QueryKey[]) {
    try {
      channel?.postMessage(keys);
    } catch {
      // 알림 실패가 서버에서 완료된 저장을 실패로 바꾸지 않는다.
    }
  }

  // 쓰기 표시·탭 통신은 그 로그인의 것이다. 정리 구독이라 앱의 종료 안내·이동보다 먼저 돈다.
  const unsubscribe = session.subscribe(() => {
    written.clear();
    confirmed.clear();
    followSession();
  }, 'cleanup');
  followSession();

  /** 쓰기를 보낼 때 수정 원본을 보던 화면은 저장 뒤 떠나므로, 그 화면만 보는 수정 원본은 다시 받지 않는다. */
  function stayingAfterWrite(): (query: Query) => boolean {
    const leaving = new Set(
      queryClient
        .getQueryCache()
        .findAll({ type: 'active', predicate: (query) => metaOf(query).editSource === true })
        .flatMap((query) => query.observers),
    );
    return (query) => metaOf(query).editSource !== true || !query.observers.every((observer) => leaving.has(observer));
  }

  async function refresh(keys: readonly QueryKey[], staying: (query: Query) => boolean) {
    await Promise.all(
      keys.map(async (queryKey) => {
        // 화면에 없는 저장 전 캐시는 버린다. 다음 화면이 저장 전 값을 먼저 보였다가 바꾸지 않고 처음처럼 받는다.
        queryClient.removeQueries({ queryKey, type: 'inactive' });
        // 끊는 이유: TanStack은 데이터가 없는 첫 조회를 무효화로 끊지 않아, 쓰기 전에 시작된 조회의 옛 응답이 결과가 된다.
        await queryClient.cancelQueries({ queryKey, predicate: staying });
        await queryClient.invalidateQueries({ queryKey, predicate: staying });
        await queryClient.invalidateQueries({ predicate: (query) => readsOther(query, queryKey) && staying(query) });
      }),
    );
  }

  return {
    async write(keys, run, options) {
      const startedIn = session.generation();
      const staying = stayingAfterWrite();
      let result;
      try {
        result = await run();
      } catch (error) {
        const sameLogin = startedIn === session.generation();
        if (sameLogin && isRequestFailure(error) && error.resultUnknown) markUnknown(error);
        else if (sameLogin && keys.length > 0 && options?.refreshWhenRejected?.(error) === true) {
          for (const key of keys) mark(key);
          void refresh(keys, staying);
        }
        throw error;
      }
      if (keys.length > 0 && startedIn === session.generation()) {
        for (const key of keys) mark(key);
        publish(keys);
        await refresh(keys, staying);
      }
      return result;
    },

    async read({ queryKey, signal }, request) {
      const needed = readAfterWrite === undefined ? undefined : pendingWrite(queryKey);
      if (needed === undefined) return request(undefined);
      const result = await request(readAfterWrite?.headers);
      if (!signal.aborted && needed > (confirmed.get(hashKey(queryKey)) ?? 0)) confirmed.set(hashKey(queryKey), needed);
      return result;
    },

    unknownWrite(failure, { here }) {
      queryClient.removeQueries({ type: 'inactive' });
      markUnknown(failure);
      if (!here) void refresh([[]], () => true);
    },

    dispose() {
      unsubscribe();
      channel?.close();
      channel = undefined;
    },
  };
}

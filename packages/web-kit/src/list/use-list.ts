/** 목록의 결과 출처·선택과 일괄 실행 수명을 소유한다. 검색(확정 조건·초안·선택지 확인)은 use-list-search.ts가 맡는다. */
// 파일 책임: 검색 하나 아래 결과 하나의 조회 상태, 이전 결과, 행 선택·일괄 작업 수명과 화면 진입 덮개를 소유한다.
// useList는 검색과 결과를 한 부품에서 함께 쓰는 보통 목록이다. 같은 검색 아래 결과만 바뀌는 화면은 useListSearch·useListResult를 나눠 쓴다.
import { hashKey, useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { isRequestFailure, RequestFailure } from '../failure';
import { useFullPageProgress } from '../full-page-progress';
import { useLifetime, type ActionDescription } from '../lifetime';
import { PAGE_QUERY_META } from '../page-query';
import type { FullSearch, SearchField } from '../search/fields';
import { isFiltered } from './filtered';
import { useListSearch, type ListSearch, type ListSearchOptions } from './use-list-search';

export type { DraftIssue, DraftCodec, KeywordInput, ListSearchOptions, ListSearch } from './use-list-search';

type AnyFields = Record<string, SearchField<any>>;

/** 조회 함수가 돌려주는 한 페이지. */
export interface ListPage<TRow> {
  readonly rows: readonly TRow[];
  readonly total: number;
}

/** 목록의 조회 상태. idle은 "조회 안 함" 하나이고 reason과 재개 수단을 함께 준다. */
export type ListStatus =
  | { readonly kind: 'idle'; readonly reason: 'not-searched' | 'cancelled'; readonly resume: () => void }
  /** 화면이 준 조회 조건(enabled: false)이 아직 충족되지 않았다. 재개는 그 조건이 맡는다. */
  | { readonly kind: 'idle'; readonly reason: 'not-ready' }
  | {
      readonly kind: 'idle';
      readonly reason: 'check-failed';
      readonly fields: readonly string[];
      readonly failure: unknown;
      readonly resume: () => void;
    }
  | { readonly kind: 'idle'; readonly reason: 'check-stuck'; readonly fields: readonly string[]; readonly resume: () => void }
  | { readonly kind: 'pending' }
  | { readonly kind: 'failed'; readonly failure: unknown; readonly retry: () => void }
  /** 결과 0건. filtered는 확정 조건에 실제로 거르는 값이 있는지다(조건 없이 0건과 조건에 맞는 것이 없는 0건을 가른다). */
  | { readonly kind: 'empty'; readonly filtered: boolean }
  | { readonly kind: 'rows' };

/** 검색 하나 아래 결과 하나의 선언. */
export interface ListResultOptions<
  F extends AnyFields,
  TRow,
  TError = Error,
  TKey extends QueryKey = QueryKey,
  TPage extends ListPage<TRow> = ListPage<TRow>,
> {
  /**
   * 'page'면 이 목록이 페이지 진입 조회다: 보여 줄 결과가 아직 없고 조회(주소 값 확인 조회 포함) 중인 동안 화면 전체 진행 덮개(registry FullPageProgress)를 띄운다.
   * 검색·페이지 이동은 이전 결과를 보인 채 다시 조회하므로 덮지 않는다. 같은 검색 아래 다른 결과가 이미 표시를 마쳤으면(결과 종류만 바뀜) 덮지 않는다.
   */
  readonly progress?: 'page';
  /**
   * 확정 검색 → 조회 옵션(TanStack queryOptions() 결과 그대로). enabled는 화면의 추가 조건이며 목록 조건과 함께 지킨다.
   * boolean false일 때만 상태가 not-ready다(함수형 enabled는 조회에는 적용되지만 상태로는 구별하지 않는다).
   */
  readonly query: (search: FullSearch<F>) => UseQueryOptions<TPage & ListPage<TRow>, TError, TPage & ListPage<TRow>, TKey>;
  readonly rowId: (row: TRow) => string;
  /** 행마다 업무상 고를 수 있는지. 없으면 모두 고를 수 있다. */
  readonly isRowSelectable?: (row: TRow) => boolean;
}

export interface ListOptions<
  F extends AnyFields,
  TRow,
  TError = Error,
  TKey extends QueryKey = QueryKey,
  D = FullSearch<F>,
  TPage extends ListPage<TRow> = ListPage<TRow>,
> extends ListSearchOptions<F, D>, ListResultOptions<F, TRow, TError, TKey, TPage> {}

/**
 * 목록 하나를 소유한다(검색과 결과를 한 부품에서). 조회는 모든 선택지 확인이 유효로 정착한 현재 URL 조건에서만 한다.
 * 현재 조건의 결과가 아닌 행은 읽기용으로만 내고 선택·일괄 작업 대상으로 내보내지 않는다.
 */
export function useList<
  F extends AnyFields,
  TRow,
  TError = Error,
  TKey extends QueryKey = QueryKey,
  D = FullSearch<F>,
  TPage extends ListPage<TRow> = ListPage<TRow>,
>(options: ListOptions<F, TRow, TError, TKey, D, TPage>) {
  return useListResult(useListSearch<F, D>(options), options);
}

/**
 * 검색 하나 아래 결과 하나. 결과 부품이 바뀌면(같은 검색의 다른 목록) 이전 결과의 행·선택·실행 중 작업은 그 부품과 함께 끝나고,
 * 새 결과는 검색의 확정 조건으로 처음부터 조회한다. 검색(초안·펼침·선택지 확인)은 검색을 가진 부품에 남는다.
 * 반환값은 검색과 결과를 합친 목록 모델이라 기존 목록 부품을 그대로 쓴다.
 */
export function useListResult<
  F extends AnyFields,
  TRow,
  TError = Error,
  TKey extends QueryKey = QueryKey,
  D = FullSearch<F>,
  TPage extends ListPage<TRow> = ListPage<TRow>,
>(search: ListSearch<F, D>, options: ListResultOptions<F, TRow, TError, TKey, TPage>) {
  const { connection } = search;
  const { definition, visit, urlKey, checks } = connection;
  const full = search.criteria;
  // 이 결과 부품 하나의 표시 번호(같은 자리에 새로 붙은 결과와 구별한다).
  const [owner] = useState<object>(() => ({}));

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // ── 조회 ──
  const declaredQuery = options.query(full);
  // 페이지의 주 목록 조회는 본문 조회다. 실행 수명이 이 표시로 실패가 난 자리를 구분한다.
  const screenQuery = options.progress === 'page' ? { ...declaredQuery, meta: { ...declaredQuery.meta, ...PAGE_QUERY_META } } : declaredQuery;
  const screenEnabled = screenQuery.enabled;
  const ready = screenEnabled !== false;
  const own = full.searched && checks.allValid && connection.missingRequired.length === 0;
  const enabled = own && ready;
  const query = useQuery({
    ...screenQuery,
    enabled: typeof screenEnabled === 'function' ? (current) => own && screenEnabled(current) : enabled,
  });
  const searchExecution = connection.execution;
  const startedExecution = useRef(0);
  const selectionLifetime = JSON.stringify([urlKey, connection.submits]);
  // 사용자 검색만 잠근다. 자동 재조회는 이 수명에 들어오지 않는다.
  useEffect(() => {
    if (!searchExecution || searchExecution.url !== urlKey || !enabled || startedExecution.current === searchExecution.id) return;
    startedExecution.current = searchExecution.id;
    void query.refetch({ cancelRefetch: false }).finally(() => {
      if (!mounted.current) return;
      connection.endExecution(searchExecution.id);
    });
  }, [searchExecution, urlKey, enabled]);
  const previous = useRef<TPage | undefined>(undefined);
  const resultCurrent = enabled && query.data !== undefined && !query.isPlaceholderData;
  // 반영 여부를 모르는 쓰기가 있었다면, 그 뒤에 서버에서 받은 행만 고르고 실행할 수 있다. 그 전에 받아 둔 행(다른 검색의 캐시 포함)은
  // 방문이 바뀌어도 읽기용이다. 실패 안내가 떠 있는 동안은 사용자가 다시 조회하고, 안내가 없으면(방문이 바뀜) 스스로 다시 받는다.
  const [uncertainAt, setUncertainAt] = useState<number>();
  const writeKnown = uncertainAt === undefined || query.dataUpdatedAt > uncertainAt;
  // 이 조건을 보기 시작하면서 조회가 나가면 받아 둔 행은 보여만 주고, 그 뒤 성공한 응답부터 고른다(실패는 확인이 아니다).
  // 시작할 때 한 번만 정하므로 보는 동안의 배경 재조회로는 잠그지 않는다. 방문이 바뀐 뒤 다시 받는 일은 실행 수명(lifetime.ts)이 맡는다.
  const entryKey = hashKey([screenQuery.queryKey, enabled]);
  const entry = useRef<{ readonly key: string; readonly after: number | undefined }>(undefined);
  if (entry.current?.key !== entryKey) entry.current = { key: entryKey, after: query.fetchStatus === 'idle' ? undefined : query.dataUpdatedAt };
  const { after } = entry.current;
  const trusted = writeKnown && (after === undefined || query.dataUpdatedAt > after);
  const isCurrent = resultCurrent && searchExecution === undefined;
  if (resultCurrent) previous.current = query.data;
  const page = isCurrent ? query.data : previous.current;
  const rows = page?.rows ?? [];
  const cancelled = isRequestFailure(query.error) && query.error.kind === 'cancelled';
  // 같은 조건 재조회·refresh는 진행 중인 요청이 있으면 그것에 합류한다(취소하고 다시 보내지 않는다).
  const refetch = () => void query.refetch({ cancelRefetch: false });
  // 검색의 같은 조건 확정(페이지·정렬 그대로 누름 등): 조회할 수 있으면 다시 읽고, 아니면 선택지 확인을 다시 시도한다.
  const seenRefresh = useRef(connection.refreshRequest);
  useEffect(() => {
    if (seenRefresh.current === connection.refreshRequest) return;
    seenRefresh.current = connection.refreshRequest;
    if (enabled && !connection.executionLocked()) refetch();
  }, [connection.refreshRequest]);

  // ── 선택 ──
  const isRowSelectable = options.isRowSelectable ?? (() => true);
  const allowed = isCurrent ? rows.filter(isRowSelectable).map(options.rowId) : [];
  const sourceKey = JSON.stringify(allowed);
  const [selection, setSelection] = useState(() => ({ lifetime: selectionLifetime, sourceKey, selected: new Set<string>() }));
  let selectionCurrent = selection;
  if (selection.lifetime !== selectionLifetime) selectionCurrent = { lifetime: selectionLifetime, sourceKey, selected: new Set() };
  else if (isCurrent && selection.sourceKey !== sourceKey)
    selectionCurrent = { lifetime: selectionLifetime, sourceKey, selected: new Set([...selection.selected].filter((id) => allowed.includes(id))) };
  if (selectionCurrent !== selection) setSelection(selectionCurrent);
  // 화면에 보이는 행 순서로 낸다(다운로드·일괄 작업 대상 순서).
  const selectedIds = isCurrent ? rows.map(options.rowId).filter((id) => selectionCurrent.selected.has(id)) : [];
  const [runningAction, setRunningAction] = useState(false);
  const actionLock = useRef(false);
  // 결과를 모르는 쓰기는 같은 화면에서 재전송하지 않는다. 명시적 재조회 성공만 이 잠금을 푼다.
  const [actionFailure, setActionFailure] = useState<RequestFailure>();
  const uncertainAction = useRef<RequestFailure | undefined>(undefined);
  // 결과 불명의 실패 안내(다시 조회 버튼)는 그 방문의 것이라 방문이 바뀌면 지운다. 행을 고를 수 있는지는 위 writeKnown이 따로 지킨다.
  const [lockVisit, setLockVisit] = useState(visit);
  if (lockVisit !== visit) {
    setLockVisit(visit);
    uncertainAction.current = undefined;
    setActionFailure(undefined);
  }
  const awaitingFresh = enabled && !writeKnown && actionFailure === undefined && !query.isFetching && !query.isError;
  useEffect(() => {
    if (awaitingFresh) void query.refetch();
  }, [awaitingFresh, query]);
  const recoveryLock = useRef(false);
  // QueryObserver.refetch는 완료 시 다른 조회의 결과를 돌려줄 수 있다. 왕복 이동도 새 복구 문맥이다.
  const recoveryKey = hashKey([selectionLifetime, screenQuery.queryKey, enabled]);
  const recoveryScope = useRef({ key: recoveryKey });
  if (recoveryScope.current.key !== recoveryKey) recoveryScope.current = { key: recoveryKey };
  const [recoveringAction, setRecoveringAction] = useState(false);
  async function recoverAction() {
    if (!enabled || connection.executionLocked() || recoveryLock.current || actionLock.current || uncertainAction.current === undefined) return false;
    recoveryLock.current = true;
    setRecoveringAction(true);
    const failure = uncertainAction.current;
    const scope = recoveryScope.current;
    try {
      const result = await query.refetch({ cancelRefetch: true });
      if (result.isSuccess && mounted.current && recoveryScope.current === scope && uncertainAction.current === failure) {
        uncertainAction.current = undefined;
        setActionFailure(undefined);
        setSelection((prev) => ({ ...prev, selected: new Set() }));
        return true;
      }
      return false;
    } finally {
      recoveryLock.current = false;
      if (mounted.current) setRecoveringAction(false);
    }
  }
  const actionLifetime = useRef<string | undefined>(undefined);

  /** 현재 조건의 선택 가능한 행에만 반영한다. */
  function toggle(ids: readonly string[], on: boolean) {
    if (connection.executionLocked() || uncertainAction.current || !isCurrent || !trusted) return;
    if (actionLock.current && actionLifetime.current === selectionLifetime) return;
    setSelection((prev) => {
      if (prev.lifetime !== selectionLifetime) return prev;
      const next = new Set(prev.selected);
      for (const id of ids) {
        if (!allowed.includes(id)) continue;
        if (on) next.add(id);
        else next.delete(id);
      }
      return { ...prev, selected: next };
    });
  }

  const executionLifetime = useLifetime();

  /**
   * 시작 순간의 선택 ID로 실행하고, 같은 선택 수명일 때만 성공 뒤 선택을 비운다.
   * 실행 수명(lifetime.ts)을 따른다: 실행 중 방문이 바뀌면 action은 끝까지 가지만 결과는 화면에 전달하지 않고 undefined로 끝난다
   * (실패는 앱에 알린다). 같은 방문의 실패를 앱이 직접 알렸으면('handled') 던지지 않고 undefined로 끝나 선택이 남는다.
   * 반영 여부를 모르는 실패는 앱이 알렸어도 던지고 재조회 전까지 잠근다.
   */
  async function run<T extends { readonly completedIds: readonly string[] }>(
    action: (ids: readonly string[]) => Promise<T>,
    description?: ActionDescription,
  ): Promise<T | undefined> {
    if (actionLock.current || connection.executionLocked() || !isCurrent || selectedIds.length === 0) return undefined;
    if (uncertainAction.current) throw uncertainAction.current;
    if (!trusted) return undefined;
    actionLock.current = true;
    actionLifetime.current = selectionLifetime;
    setRunningAction(true);
    const ids = selectedIds;
    const lifetime = selectionLifetime;
    const execution = executionLifetime.begin('action', description);
    try {
      const result = await action(ids);
      // completedIds는 업무 결과이고, 선택 수명 적용은 이 module이 맡는다.
      const completed = typeof result === 'object' && result !== null && 'completedIds' in result ? result.completedIds : undefined;
      if (!Array.isArray(completed) || completed.some((id) => typeof id !== 'string' || !ids.includes(id)))
        throw new RequestFailure({ kind: 'contract', resultUnknown: true });
      if (mounted.current)
        setSelection((prev) =>
          prev.lifetime === lifetime ? { ...prev, selected: new Set([...prev.selected].filter((id) => !completed.includes(id))) } : prev,
        );
      return execution.here() ? result : undefined;
    } catch (failure) {
      const here = execution.here();
      const answer = execution.fail(failure, mounted.current && here);
      const unknown = isRequestFailure(failure) && failure.resultUnknown;
      if (unknown && mounted.current) setUncertainAt(Date.now());
      // 방문이 바뀌었으면 실패 안내는 남기지 않는다(실패는 위에서 앱에 알렸다). 받아 둔 행은 다시 받을 때까지 고를 수 없다.
      if (!here) {
        return undefined;
      }
      if (isRequestFailure(failure) && failure.resultUnknown) {
        uncertainAction.current = failure;
        if (mounted.current) setActionFailure(failure);
      } else if (answer === 'handled' && mounted.current) return undefined;
      throw failure;
    } finally {
      actionLock.current = false;
      if (mounted.current) setRunningAction(false);
    }
  }

  // ── 상태 ──
  const { failed, unrecoverable, running, allValid } = checks;
  let status: ListStatus;
  if (!full.searched) status = { kind: 'idle', reason: 'not-searched', resume: search.submit };
  else if (connection.missingRequired.length > 0) status = { kind: 'idle', reason: 'not-ready' };
  else if (unrecoverable.length > 0) status = { kind: 'idle', reason: 'check-stuck', fields: unrecoverable, resume: connection.retryChecks };
  else if (failed.length > 0)
    status = {
      kind: 'idle',
      reason: 'check-failed',
      fields: failed.map((item) => item.field),
      failure: failed[0]!.failure,
      resume: connection.retryChecks,
    };
  else if (!allValid) status = { kind: 'pending' };
  else if (!ready && query.data === undefined) status = { kind: 'idle', reason: 'not-ready' };
  else if (query.data !== undefined) status = query.data.rows.length === 0 ? { kind: 'empty', filtered: isFiltered(definition, full) } : { kind: 'rows' };
  else if (query.isError)
    status = cancelled ? { kind: 'idle', reason: 'cancelled', resume: refetch } : { kind: 'failed', failure: query.error, retry: refetch };
  else status = { kind: 'pending' };
  // 페이지 진입 조회: 보여 줄 결과가 아직 없고 실제로 받고 있는 동안만 덮는다(이전 결과가 있으면 덮지 않는다).
  // 같은 검색이나 표시 범위(ListDisplayScope) 아래 다른 결과가 이미 표시를 마쳤으면 이 결과는 화면 진입이 아니다(결과 자리의 진행 표시만 보인다).
  const enteredBefore = connection.displayedBy();
  const entering = enteredBefore === undefined || enteredBefore === owner;
  useFullPageProgress('loading', options.progress === 'page' && entering && page === undefined && status.kind === 'pending' && (running || query.isFetching));
  const settled = status.kind !== 'pending';
  useEffect(() => {
    if (settled) connection.markDisplayed(owner);
  }, [settled]);

  const { connection: _connection, ...searchModel } = search;
  return {
    ...searchModel,
    /** 행 식별. 표가 같은 규칙을 다시 받지 않도록 낸다. */
    rowId: options.rowId,
    /** 업무상 선택할 수 있는 행인지(isRowSelectable을 선언했을 때만). 표의 선택 칸 표시가 이것을 읽는다. */
    isRowSelectable: options.isRowSelectable,
    status,
    /** 보여 줄 행. isCurrent가 false면 이전 조건이거나 사용자 검색 응답 대기 중인 읽기용 결과다. */
    rows,
    total: page?.total ?? 0,
    /** 보여 주는 행이 속한 응답 전체(목록 외 필드 포함). isCurrent가 false면 실행에 쓸 수 없는 읽기용 응답이다. */
    page,
    isCurrent,
    /** 현재 조건 결과를 다시 읽는 중. */
    isFetching: query.isFetching,
    /** 현재 결과가 있는 상태의 재조회 실패(취소 제외). */
    failure: resultCurrent && query.isError && !cancelled ? query.error : undefined,
    /** 현재 조건을 다시 읽는다(결과가 있는 상태의 재조회 실패 뒤 다시 시도 등). */
    refresh: refetch,
    selection: {
      selectedIds,
      canSelect: (id: string) => !actionFailure && trusted && allowed.includes(id),
      canSelectPage: !actionFailure && trusted && allowed.length > 0,
      isChecked: (id: string) => selectedIds.includes(id),
      isAllChecked: allowed.length > 0 && selectedIds.length === allowed.length,
      isMixed: selectedIds.length > 0 && selectedIds.length < allowed.length,
      toggleRow: (id: string, on: boolean) => toggle([id], on),
      togglePage: (on: boolean) => toggle(allowed, on),
      clear: () => setSelection((prev) => ({ ...prev, selected: new Set() })),
      run,
      isRunning: runningAction,
      failure: actionFailure,
      isRecovering: recoveringAction,
      recover: recoverAction,
    },
  };
}

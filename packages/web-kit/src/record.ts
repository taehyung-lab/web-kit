// 파일 책임: 상세·수정 원본 단건 조회를 네 내용 상태(대기·없음·실패·준비됨)로 판정한다. 화면은 다시 판정하지 않는다.
import { keepPreviousData, useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { isRequestFailure, type RequestFailure } from './failure';
import { useFullPageProgress } from './full-page-progress';
import { useDisplayRecord } from './page-display-scope';
import { PAGE_QUERY_META } from './page-query';

/** 준비됨에만 딸리는 갱신 사실. 갱신 실패는 내용을 지우지 않는다. */
export interface RecordRefresh {
  readonly refreshing: boolean;
  /** 마지막 재조회 실패. 없으면 undefined. */
  readonly failure: unknown;
  readonly retry: () => void;
}

export type RecordState<T> =
  | { readonly kind: 'pending' }
  /**
   * 확인된 not-found 또는 이 레코드 조회 자체의 forbidden. 표시 방식은 프로젝트가 failure.kind로 정한다.
   * wasReady: 이 화면에서 이 식별의 내용이 한 번이라도 준비됐었나(false면 진입 때 없음). 어디에 보일지는 프로젝트가 정한다.
   */
  | { readonly kind: 'missing'; readonly failure: RequestFailure; readonly wasReady: boolean }
  | { readonly kind: 'failed'; readonly failure: unknown; readonly retry: () => void }
  | { readonly kind: 'ready'; readonly data: T; readonly refresh: RecordRefresh };

/** 이 조회의 실패가 내용을 숨겨야 하는 확인된 사실인가. */
function hidesContent(error: unknown): error is RequestFailure {
  return isRequestFailure(error) && (error.kind === 'not-found' || error.kind === 'forbidden');
}

/** 취소는 실패가 아니다(화면 이탈·새 실행·세션 전환). */
function failureOf(error: unknown): unknown {
  return isRequestFailure(error) && error.kind === 'cancelled' ? undefined : (error ?? undefined);
}

/**
 * 단건 조회를 판정한다. identity는 레코드 식별이고, queryKey의 나머지(언어 등)와 구분한다.
 * 식별이 바뀌면 이전 내용을 보이지 않는다. 식별이 같고 key만 바뀌면 내용을 유지한 채 갱신 중으로 둔다.
 * 숨김 근거는 이 조회의 실패뿐이다. 다른 요청(보조 선택지·저장)의 실패는 여기에 들어오지 않는다.
 * `progress: 'page'`는 이 조회가 페이지 진입 조회라는 선언이다. 보일 내용이 없고 조회 중인 동안 화면 전체 진행 덮개(registry FullPageProgress)를 띄운다.
 * 표시 범위(PageDisplayScope) 안에서는 앞선 본문(목록·단건)이 표시를 마친 뒤 다시 덮지 않는다.
 * 언어 전환·재조회(내용 있음), 실패·취소·비활성은 덮지 않는다. 대화창 안 조회는 선언하지 않는다.
 * 이 선언이 있는 조회는 본문 조회로 표시되어, 실행 수명(lifetime.ts)이 실패가 난 자리를 page로 앱에 알린다.
 */
export function useRecord<TQueryFnData, TError = unknown, TData = TQueryFnData, TQueryKey extends QueryKey = QueryKey>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
  identity: unknown,
  declaration?: { readonly progress?: 'page'; readonly initialData?: 'require-fresh' },
): RecordState<TData> {
  const requireFresh = declaration?.initialData === 'require-fresh';
  const client = useQueryClient();
  const hash = requireFresh ? client.defaultQueryOptions(options).queryHash : undefined;

  // 캐시 쓰기·실패도 조회 결과를 바꿀 수 있다. 이번 식별에서 실제 요청이 성공한 경우만 연다.
  // useQuery가 조회를 시작하기 전에 구독하고 첫 성공 뒤에는 일반 갱신 규칙을 따른다.
  const [confirmed, setConfirmed] = useState<{ identity: unknown }>();
  const waiting = requireFresh && (!confirmed || !Object.is(confirmed.identity, identity));
  useEffect(() => {
    if (!waiting || hash === undefined) return;
    setConfirmed(undefined);
    return client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.query.queryHash !== hash) return;
      if (event.action.type === 'success' && !event.action.manual) setConfirmed({ identity });
    });
  }, [client, hash, identity, waiting]);

  // 내용이 마지막으로 준비됐던 식별. 이 화면에서 이 식별의 내용이 준비된 적이 있는가를 이것 하나로 본다.
  const readyFor = useRef<{ readonly identity: unknown } | undefined>(undefined);
  const wasReady = !waiting && readyFor.current !== undefined && Object.is(readyFor.current.identity, identity);
  const query = useQuery({
    ...options,
    // 캐시가 남은 경우와 데이터 없이 실패한 경우 모두 이번 진입의 요청을 시작한다.
    ...(requireFresh ? { staleTime: 0, refetchOnMount: 'always' as const, retryOnMount: true } : {}),
    ...(declaration?.progress === 'page' ? { meta: { ...options.meta, ...PAGE_QUERY_META } } : {}),
    // 마지막으로 준비된 내용이 같은 식별일 때만(언어 등 key의 나머지만 바뀜) 이전 내용을 이어 보인다.
    // 다른 식별의 내용은 다시 그려져도 보이지 않는다. 화면이 넘긴 값은 쓰지 않는다.
    placeholderData: wasReady ? keepPreviousData : undefined,
  });
  const hasData = !waiting && query.data !== undefined && !query.isPlaceholderData;
  useEffect(() => {
    if (hasData) readyFor.current = { identity };
  }, [hasData, identity]);
  // 진행 중인 요청이 있으면 그것에 합류한다(취소하고 다시 보내지 않는다).
  const retry = () => {
    void query.refetch({ cancelRefetch: false });
  };
  const state = recordState();
  // 표시 범위(PageDisplayScope) 아래 본문이 이미 표시를 마쳤으면 이 단건은 화면 진입이 아니다(이 자리의 대기 표시만 보인다).
  const displayed = useDisplayRecord();
  const page = declaration?.progress === 'page';
  useFullPageProgress('loading', page && displayed?.current === undefined && (waiting || query.data === undefined) && query.isFetching);
  const settled = page && state.kind !== 'pending';
  useEffect(() => {
    if (settled && displayed) displayed.current ??= {};
  }, [settled, displayed]);
  return state;

  function recordState(): RecordState<TData> {
    // 이전 방문의 오류는 이번 조회의 결과가 아니다.
    if (waiting && (!query.isFetchedAfterMount || query.isFetching)) return { kind: 'pending' };
    if (hidesContent(query.error)) return { kind: 'missing', failure: query.error, wasReady: wasReady || hasData };
    const failure = failureOf(query.error);
    if (!waiting && query.data !== undefined) return { kind: 'ready', data: query.data, refresh: { refreshing: query.isFetching, failure, retry } };
    if (failure !== undefined) return { kind: 'failed', failure, retry };
    return { kind: 'pending' };
  }
}

export { maskText } from './masking';

export { useRetryFocus } from './retry-focus';

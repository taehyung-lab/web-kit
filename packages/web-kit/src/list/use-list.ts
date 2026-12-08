/** 목록의 확정 조건·초안·결과 출처·선택과 일괄 실행 수명을 소유한다. */
// 파일 책임: 목록 화면 하나의 검색 초안·확정(기간 검증·추가된 키워드), 선택지 확인, 조회 상태, 이전 결과, 정렬 전이,
// 행 선택·일괄 작업 수명을 소유한다. 화면 부품을 바꾸거나 숨겨도 검색 직전 보장이 남도록 UI가 아닌 여기서 한다.
import { hashKey, useQueries, useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { isRequestFailure, RequestFailure } from '../failure';
import { useFullPageProgress } from '../full-page-progress';
import { useLifetime, useVisit, type ActionDescription } from '../lifetime';
import { PAGE_QUERY_META } from '../page-query';
import { validateDateRange } from '../date-range';
import { sameSearchValue, type FullSearch, type SearchDefinition, type SearchField, type UrlSearch } from '../search/fields';
import { keywordLimitIssues } from '../search/filter-layout';
import { addKeyword, nextSort, type Keyword } from '../search/interactions';
import { isFiltered } from './filtered';

type AnyFields = Record<string, SearchField<any>>;

/** 조회 함수가 돌려주는 한 페이지. */
export interface ListPage<TRow> {
  readonly rows: readonly TRow[];
  readonly total: number;
}

/** 확정을 막는 직접 입력 오류. 문구는 화면이 code로 고른다. */
export interface DraftIssue {
  readonly field: string;
  readonly code: string;
  readonly message?: string;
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

/** URL과 모양이 다른 입력 초안(기간 preset 등)의 변환. from은 확정 검색 → 초안, to는 초안 → 확정할 필터 값. */
export interface DraftCodec<F extends AnyFields, D> {
  readonly from: (search: FullSearch<F>) => D;
  readonly to: (draft: D) => Partial<FullSearch<F>>;
}

export interface ListOptions<
  F extends AnyFields,
  TRow,
  TError = Error,
  TKey extends QueryKey = QueryKey,
  D = FullSearch<F>,
  TPage extends ListPage<TRow> = ListPage<TRow>,
> {
  readonly definition: SearchDefinition<F>;
  /**
   * 'page'면 이 목록이 페이지 진입 조회다: 보여 줄 결과가 아직 없고 조회(주소 값 확인 조회 포함) 중인 동안 화면 전체 진행 덮개(registry FullPageProgress)를 띄운다.
   * 검색·페이지 이동은 이전 결과를 보인 채 다시 조회하므로 덮지 않는다.
   */
  readonly progress?: 'page';
  /** 주소 검색값: route가 검증한 현재 URL 값(Route.useSearch(), 정규 URL 표현). 기본값을 채워 확정 조건(criteria)으로 읽는 일은 목록이 한다. */
  readonly urlSearch: UrlSearch;
  /** URL 이동. 값은 정규 URL(encode 적용 뒤)이다. 확정은 push, 복구는 replace로 부른다. */
  readonly navigate: (next: UrlSearch, options: { readonly replace: boolean }) => void;
  /**
   * 확정 검색 → 조회 옵션(TanStack queryOptions() 결과 그대로). enabled는 화면의 추가 조건이며 목록 조건과 함께 지킨다.
   * boolean false일 때만 상태가 not-ready다(함수형 enabled는 조회에는 적용되지만 상태로는 구별하지 않는다).
   */
  readonly query: (search: FullSearch<F>) => UseQueryOptions<TPage & ListPage<TRow>, TError, TPage & ListPage<TRow>, TKey>;
  readonly rowId: (row: TRow) => string;
  /** 행마다 업무상 고를 수 있는지. 없으면 모두 고를 수 있다. */
  readonly isRowSelectable?: (row: TRow) => boolean;
  /** 초안 모양이 URL 값과 다를 때만 선언한다. 없으면 초안은 검색 값 그대로다. */
  readonly draft?: DraftCodec<F, D>;
  /** 검색 확정 직전의 직접 입력 검증(제품의 기간 한도 등). 초안 모양을 받는다. */
  readonly validateDraft?: (draft: NoInfer<D>) => readonly DraftIssue[];
  /**
   * 직접 입력하는 기간 쌍 [시작 필드, 끝 필드](초안 키). 검색 직전 한쪽만·없는 날짜·역순이면 그 쌍만 기본값으로 돌리고
   * 나머지 조건으로 검색한다(주소의 잘못된 값과 같은 규칙). 입력 UI와 무관하게 지킨다.
   * 보통 definition.periods(검색 키)에 선언한다. 여기 명시하면 definition.periods 대신 이 초안 키를 쓴다.
   */
  readonly periods?: readonly (readonly [NoInfer<keyof D & string>, NoInfer<keyof D & string>])[];
}

/** 키워드 필드 하나의 입력 중 상태. 검색은 추가된 값만 사용한다. */
export interface KeywordInput {
  readonly choice: string;
  readonly text: string;
  readonly setChoice: (choice: string) => void;
  readonly setText: (text: string) => void;
  /** 입력 중 글자를 칩으로 추가한다(trim·같은 대상 중복 제거). */
  readonly add: () => void;
  /** 여러 글자를 한 번의 초안 갱신으로 추가한다. 구분 규칙은 UI가 정한다. */
  readonly addMany: (texts: readonly string[]) => void;
}

/** 입력 중 글자. 초안과 같은 수명이라 페이지·정렬 이동에는 남고 필터 교체·초기화에는 지워진다. */
type PendingKeywords = Readonly<Record<string, { readonly choice: string; readonly text: string }>>;

/** 선택지 확인 하나의 판정. kept는 배열 값 중 선택지에 있는 항목이다. */
type OptionValidationResult = {
  readonly field: string;
  readonly key: string;
  readonly status: 'running' | 'valid' | 'invalid' | 'failed';
  readonly failure?: unknown;
  readonly refetch?: () => Promise<unknown>;
  readonly validSelectedValues?: readonly unknown[];
};

/** 확인할 값이 없는(빈) 필드는 확인하지 않는다. */
function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** codec의 정리 전후에 달라진 경로만 초안에 적용해 관련 없는 직접 입력을 보존한다. */
function applyCodecDelta(current: unknown, before: unknown, after: unknown): unknown {
  if (sameSearchValue(before, after)) return current;
  const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!object(current) || !object(before) || !object(after)) return after;
  const result = { ...current };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (sameSearchValue(before[key], after[key])) continue;
    if (!(key in after)) delete result[key];
    else result[key] = applyCodecDelta(current[key], before[key], after[key]);
  }
  return result;
}

/**
 * 목록 하나를 소유한다. 조회는 모든 선택지 확인이 유효로 정착한 현재 URL 조건에서만 한다.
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
  const { definition } = options;
  const latest = useRef(options);
  latest.current = options;
  // 보기 값(page·size·sort·order)을 뺀 필터 부분. 초안 수명은 이것을 따른다.
  const viewKeys: readonly string[] = Object.values(definition.view);
  const filterOf = (value: Readonly<Record<string, unknown>>) =>
    Object.fromEntries(Object.entries(value).filter(([key]) => !viewKeys.includes(key)));
  // 기간 선택의 기준일은 새 방문(메뉴 등으로 다시 들어옴)·주소의 검색 조건 변경·검색 제출·초기화 때 새로 잡는다.
  // 페이지·정렬 이동과 다시 그리기는 같은 날짜를 써서 자정을 지나도 화면 표시·조회·다운로드의 날짜가 어긋나지 않는다.
  const periodToday = definition.periodChoices[0]?.today;
  const visit = useVisit();
  const urlRead = definition.read(options.urlSearch);
  const entryKey = JSON.stringify([visit, filterOf(urlRead as Readonly<Record<string, unknown>>)]);
  const asOf = useRef<{ key: string; day: string | undefined } | undefined>(undefined);
  if (asOf.current?.key !== entryKey) asOf.current = { key: entryKey, day: periodToday?.() };
  const full = definition.resolve(urlRead, { today: asOf.current.day });
  const current = definition.canonical(full);
  const urlKey = JSON.stringify(current);
  const values = full as Record<string, unknown>;
  const filterKey = JSON.stringify(filterOf(current));
  const codec = (options.draft ?? {
    from: (search: FullSearch<F>) => search,
    to: (draft: FullSearch<F>) => filterOf(draft),
  }) as DraftCodec<F, D>;

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // ── 선택지 확인 ──
  // 확인은 필터 UI와 같은 선택지 query의 observer다. 선택지가 도착하면(필터 쪽 재시도 포함) 그 자리에서 판정한다.
  const checked = Object.entries(definition.fields).flatMap(([field, spec]) => {
    if (spec.check === undefined || isEmpty(values[field])) return [];
    const parents = Object.fromEntries((spec.check.parents ?? []).map((name) => [name, values[name]]));
    return [{ field, check: spec.check, parents, key: JSON.stringify([field, values[field], parents]) }];
  });
  const optionResults = useQueries({ queries: checked.map((item) => item.check.options(item.parents) as UseQueryOptions) });
  const optionValidationResults: readonly OptionValidationResult[] = checked.map((item, index) => {
    const result = optionResults[index]!;
    if (result.data === undefined)
      return {
        field: item.field,
        key: item.key,
        status: result.isError ? 'failed' : 'running',
        failure: result.error,
        refetch: result.refetch,
      };
    const allowed = item.check.allowed(result.data);
    const listed = (one: unknown) => allowed.some((option) => sameSearchValue(option, one));
    const value = values[item.field];
    // 배열은 선택지에 있는 항목만 남긴다(고정 목록의 항목 복구와 같은 규칙). 남는 항목이 없으면 기본값이다.
    const validSelectedValues = Array.isArray(value) ? value.filter(listed) : listed(value) ? [value] : [];
    const valid = Array.isArray(value) ? validSelectedValues.length === value.length : validSelectedValues.length === 1;
    return { field: item.field, key: item.key, status: valid ? 'valid' : 'invalid', validSelectedValues: Array.isArray(value) ? validSelectedValues : undefined };
  });
  const [, setRetryTick] = useState(0);
  const recovered = useRef(new Set<string>());
  const lastRecovery = useRef<string | undefined>(undefined);
  const running = optionValidationResults.some((item) => item.status === 'running');
  const failed = optionValidationResults.filter((item) => item.status === 'failed');
  const invalid = optionValidationResults.filter((item) => item.status === 'invalid');
  const unrecoverableSelections = invalid.filter(
    (item) => sameSearchValue(values[item.field], definition.fields[item.field]!.default) || recovered.current.has(item.key),
  );
  const allValid = !running && failed.length === 0 && invalid.length === 0;

  /** 무효 필드만 고쳐 replace 한 번. 배열은 남은 항목으로, 남은 항목이 없거나 단일 값이면 그 필드와 묶음을 기본값으로. 정착한 뒤에만 한다. */
  useEffect(() => {
    if (running || invalid.length === 0 || unrecoverableSelections.length > 0) return;
    const recovery = invalid.map((item) => item.key).join('|');
    if (lastRecovery.current === recovery) return;
    lastRecovery.current = recovery;
    const { definition: def } = latest.current;
    const next: Record<string, unknown> = { ...values };
    for (const item of invalid) {
      recovered.current.add(item.key);
      if (item.validSelectedValues !== undefined && item.validSelectedValues.length > 0) {
        next[item.field] = item.validSelectedValues;
        continue;
      }
      const members = def.groups.find((group) => group.fields.includes(item.field))?.fields ?? [item.field];
      for (const name of members) next[name] = def.fields[name]!.default;
    }
    const repaired = def.canonical(next as FullSearch<F>);
    // 선택지 복구로 주소가 정리돼도 같은 사용자 검색의 응답을 기다린다.
    setSearchExecution((execution) => execution && { ...execution, url: JSON.stringify(repaired) });
    latest.current.navigate(repaired, { replace: true });
  });

  /** 실패한 선택지를 다시 받고, 멈춘 복구를 다시 허용한다. */
  function retryChecks() {
    recovered.current.clear();
    lastRecovery.current = undefined;
    for (const item of failed) void item.refetch?.();
    setRetryTick((tick) => tick + 1);
  }

  // ── 조회 ──
  const declaredQuery = options.query(full);
  // 페이지의 주 목록 조회는 본문 조회다. 실행 수명이 이 표시로 실패가 난 자리를 구분한다.
  const screenQuery = options.progress === 'page' ? { ...declaredQuery, meta: { ...declaredQuery.meta, ...PAGE_QUERY_META } } : declaredQuery;
  const screenEnabled = screenQuery.enabled;
  const ready = screenEnabled !== false;
  /** 선언된 필수 조건을 URL 조회와 검색 확정에 똑같이 적용한다. */
  function requiredIssues(input: Readonly<Record<string, unknown>>): readonly DraftIssue[] {
    return Object.entries(definition.fields).flatMap(([field, spec]) =>
      spec.required !== undefined && spec.required.when?.(input) !== false && isEmpty(input[field])
        ? [{ field, code: 'required', message: spec.required.message }] : []);
  }
  const missingRequired = requiredIssues(full);
  const own = full.searched && allValid && missingRequired.length === 0;
  const enabled = own && ready;
  const query = useQuery({
    ...screenQuery,
    enabled: typeof screenEnabled === 'function' ? (current) => own && screenEnabled(current) : enabled,
  });
  const [searchExecution, setSearchExecution] = useState<{ id: number; url: string }>();
  const executionId = useRef(0);
  const executionLock = useRef(false);
  const startedExecution = useRef(0);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const selectionLifetime = JSON.stringify([urlKey, selectionVersion]);
  // 사용자 검색만 잠근다. 자동 재조회는 이 수명에 들어오지 않는다.
  useEffect(() => {
    if (!searchExecution || searchExecution.url !== urlKey || !enabled || startedExecution.current === searchExecution.id) return;
    startedExecution.current = searchExecution.id;
    void query.refetch({ cancelRefetch: false }).finally(() => {
      if (executionId.current !== searchExecution.id || !mounted.current) return;
      executionLock.current = false;
      setSearchExecution(undefined);
    });
  }, [searchExecution, urlKey, enabled]);
  const previous = useRef<TPage | undefined>(undefined);
  const resultCurrent = enabled && query.data !== undefined && !query.isPlaceholderData;
  // 반영 여부를 모르는 쓰기가 있었다면, 그 뒤에 서버에서 받은 행만 고르고 실행할 수 있다. 그 전에 받아 둔 행(다른 검색의 캐시 포함)은
  // 방문이 바뀌어도 읽기용이다. 실패 안내가 떠 있는 동안은 사용자가 다시 조회하고, 안내가 없으면(방문이 바뀜) 스스로 다시 받는다.
  const [uncertainAt, setUncertainAt] = useState<number>();
  const trusted = uncertainAt === undefined || query.dataUpdatedAt > uncertainAt;
  const isCurrent = resultCurrent && searchExecution === undefined;
  if (resultCurrent) previous.current = query.data;
  const page = isCurrent ? query.data : previous.current;
  const rows = page?.rows ?? [];
  const cancelled = isRequestFailure(query.error) && query.error.kind === 'cancelled';
  // 같은 조건 재조회·refresh는 진행 중인 요청이 있으면 그것에 합류한다(취소하고 다시 보내지 않는다).
  const refetch = () => void query.refetch({ cancelRefetch: false });

  // ── 초안과 확정 ──
  const submittedInputs = useRef<{ key: string; inputs: PendingKeywords } | undefined>(undefined);
  // 초안은 주소의 검색 조건과 기간 기준일이 같을 때만 이어 쓴다. 기준일이 바뀌면(새 방문·제출·초기화) 기본 기간의
  // 입력칸 날짜도 조회와 같은 오늘 기준으로 다시 계산한다. 직접 고른 기간은 주소에 날짜가 있어 그대로다.
  const draftKeyOf = () => JSON.stringify([filterKey, asOf.current?.day]);
  const fresh = () => ({ key: draftKeyOf(), draft: codec.from(full), issues: [] as readonly DraftIssue[], inputs: submittedInputs.current?.key === filterKey ? submittedInputs.current.inputs : {} as PendingKeywords });
  const [draftState, setDraftState] = useState(fresh);
  const [resetVersion, setResetVersion] = useState(0);
  const [submitVersion, setSubmitVersion] = useState(0);
  const draftCurrent = draftState.key === draftKeyOf() ? draftState : fresh();
  if (draftCurrent !== draftState) {
    submittedInputs.current = undefined;
    setDraftState(draftCurrent);
  }
  // 같은 이벤트 안의 patchDraft → submit도 최신 초안을 보게 한다.
  const draftLatest = useRef(draftCurrent);
  draftLatest.current = draftCurrent;
  function setDraft(next: typeof draftCurrent) {
    draftLatest.current = next;
    setDraftState(next);
  }

  /** 선언한 첫 진입 상태. 기본 기간은 지금 기준일의 날짜로 계산한다. */
  function initialSearch(): FullSearch<F> {
    return definition.resolve({ searched: definition.defaults.searched } as never, { today: asOf.current?.day });
  }

  /** 같은 조건이면 다시 조회, 다르면 URL push. */
  function commit(next: FullSearch<F>) {
    recovered.current.clear();
    lastRecovery.current = undefined;
    const sparse = definition.canonical(next);
    if (sameSearchValue(sparse, current)) {
      if (enabled && !executionLock.current) refetch();
      else retryChecks();
      return;
    }
    latest.current.navigate(sparse, { replace: false });
  }

  const keys = definition.view;
  const firstPage = () => (keys.page in definition.fields ? { [keys.page]: definition.fields[keys.page]!.default } : {});

  /** 맞지 않는 기간 쌍(한쪽만·없는 날짜·역순)을 기본값으로 돌린다. 주소의 잘못된 값처럼 그 쌍만 바뀐다. */
  function withValidPeriods(draft: D): D {
    // 검색 선언의 키는 codec 변환 뒤 값에서 확인한다. 바뀐 날짜와 연결된 초안만 되돌려 다른 입력을 보존한다.
    if (latest.current.periods === undefined) {
      if (!definition.periods?.length) return draft;
      const search = { ...full, ...codec.to(draft) };
      let next = search;
      for (const [from, to] of definition.periods ?? []) {
        if (validateDateRange(search[from] as string | undefined, search[to] as string | undefined) === undefined) continue;
        const initial = initialSearch() as Record<string, unknown>;
        const mode = definition.periodChoices.find((period) => period.from === from)?.mode;
        next = { ...next, [from]: initial[from], [to]: initial[to], ...(mode === undefined ? {} : { [mode]: 'default' }) };
      }
      return next === search ? draft : applyCodecDelta(draft, codec.from(search), codec.from(next)) as D;
    }
    const values = draft as Record<string, unknown>;
    let defaults: Record<string, unknown> | undefined;
    let next = values;
    for (const [from, to] of latest.current.periods ?? []) {
      if (validateDateRange(values[from] as string | undefined, values[to] as string | undefined) === undefined) continue;
      defaults ??= codec.from(initialSearch()) as Record<string, unknown>;
      const mode = definition.periodChoices.find((period) => period.from === from)?.mode;
      next = { ...next, [from]: defaults[from], [to]: defaults[to], ...(mode === undefined || !(mode in defaults) ? {} : { [mode]: defaults[mode] }) };
    }
    return next as D;
  }

  /**
   * 선언 정책이 미추가 검색어 포함(pending: include)이면 입력 중 글자를 같은 구분 규칙으로 칩에 더하고 입력을 비운다.
   * 화면의 [추가]·Enter와 같은 addKeyword 규칙(trim·같은 대상 중복 제거)을 쓴다.
   */
  function withPendingKeywords(state: typeof draftCurrent): typeof draftCurrent {
    let next = state;
    for (const [name, entry] of Object.entries(definition.meta ?? {})) {
      if (entry.kind !== 'keywords' || entry.pending !== 'include') continue;
      const pending = next.inputs[name];
      if (pending === undefined || pending.text.trim() === '') continue;
      const target = entry.targets.includes(pending.choice) ? pending.choice : entry.targets[0];
      if (target === undefined) continue;
      const texts = entry.split === undefined ? [pending.text] : pending.text.split(entry.split);
      const draft = next.draft as Record<string, unknown>;
      const items = texts.reduce((items, text) => addKeyword(items, target, text), (draft[name] as readonly Keyword[] | undefined) ?? []);
      next = { ...next, draft: { ...draft, [name]: items } as D, inputs: { ...next.inputs, [name]: { choice: target, text: '' } } };
    }
    return next;
  }

  /** 추가된 키워드와 기간을 정리·검증한 뒤 첫 페이지로 확정한다. 보기 상태(size·sort·order)는 지금 값 그대로다. */
  function submit() {
    setSubmitVersion((version) => version + 1);
    const merged = withPendingKeywords(draftLatest.current);
    const draft = withValidPeriods(merged.draft);
    const criteria = { ...full, ...codec.to(draft) };
    const issues = [...requiredIssues(criteria), ...keywordLimitIssues(definition.meta ?? {}, criteria), ...(latest.current.validateDraft?.(draft) ?? [])];
    setDraft({ ...merged, draft, issues });
    if (issues.length > 0) return;
    // 입력 오류로 멈춘 제출은 초안을 지키도록 기준일은 통과한 뒤에 새로 잡는다.
    asOf.current = { key: entryKey, day: periodToday?.() };
    const next = definition.resolve({ ...criteria, ...firstPage(), searched: true } as never, { today: asOf.current?.day });
    // 새 기준일로 다시 계산된 값(기본 기간의 날짜)만 초안에 옮기고 입력 그대로의 값은 둔다. 비동기 주소 이동 전 렌더도 이 초안을 쓴다.
    setDraft({ key: draftKeyOf(), draft: applyCodecDelta(draft, codec.from(criteria as FullSearch<F>), codec.from(next)) as D, issues, inputs: merged.inputs });
    // 비동기 Router 이동이 현재 URL로 한 번 더 렌더해도 입력을 지우지 않는다.
    const nextFilterKey = JSON.stringify(filterOf(definition.canonical(next)));
    submittedInputs.current = nextFilterKey === filterKey ? undefined : { key: nextFilterKey, inputs: merged.inputs };
    executionLock.current = true;
    setSelectionVersion((version) => version + 1);
    setSearchExecution({ id: ++executionId.current, url: JSON.stringify(definition.canonical(next)) });
    commit(next);
  }

  /** 키워드 필드 하나의 입력 중 상태. choices는 고를 수 있는 검색 대상이고 첫 항목이 기본이다. */
  function keywordInput(name: keyof D & string, choices: readonly string[]): KeywordInput {
    const saved = draftCurrent.inputs[name];
    const choice = saved !== undefined && choices.includes(saved.choice) ? saved.choice : (choices[0] ?? '');
    const text = saved?.text ?? '';
    const put = (next: { choice: string; text: string }) =>
      setDraft({ ...draftLatest.current, inputs: { ...draftLatest.current.inputs, [name]: next } });
    /** UI가 나눈 글자를 현재 초안에 한 번에 추가하고 입력만 비운다. */
    const addMany = (texts: readonly string[]) => {
      const state = draftLatest.current;
      const target = state.inputs[name]?.choice ?? choice;
      if (target === '') return;
      const items = ((state.draft as Record<string, unknown>)[name] as readonly Keyword[] | undefined) ?? [];
      const next = texts.reduce((items, text) => addKeyword(items, target, text), items);
      setDraft({ ...state, draft: { ...state.draft, [name]: next }, inputs: { ...state.inputs, [name]: { choice: target, text: '' } } });
    };
    return {
      choice, text,
      setChoice: (value) => put({ choice: value, text: draftLatest.current.inputs[name]?.text ?? '' }),
      setText: (value) => put({ choice: draftLatest.current.inputs[name]?.choice ?? choice, text: value }),
      add: () => addMany([draftLatest.current.inputs[name]?.text ?? '']),
      addMany,
    };
  }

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
  // 결과 불명의 실패 안내(다시 조회 버튼)는 그 방문의 것이라 방문이 바뀌면 지운다. 행을 고를 수 있는지는 위 trusted가 따로 지킨다.
  const [lockVisit, setLockVisit] = useState(visit);
  if (lockVisit !== visit) {
    setLockVisit(visit);
    uncertainAction.current = undefined;
    setActionFailure(undefined);
  }
  const awaitingFresh = enabled && !trusted && actionFailure === undefined && !query.isFetching && !query.isError;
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
    if (!enabled || executionLock.current || recoveryLock.current || actionLock.current || uncertainAction.current === undefined) return false;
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
    if (executionLock.current || uncertainAction.current || !isCurrent || !trusted) return;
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
    if (actionLock.current || executionLock.current || !isCurrent || selectedIds.length === 0) return undefined;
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
  let status: ListStatus;
  if (!full.searched) status = { kind: 'idle', reason: 'not-searched', resume: submit };
  else if (missingRequired.length > 0) status = { kind: 'idle', reason: 'not-ready' };
  else if (unrecoverableSelections.length > 0) status = { kind: 'idle', reason: 'check-stuck', fields: unrecoverableSelections.map((item) => item.field), resume: retryChecks };
  else if (failed.length > 0)
    status = {
      kind: 'idle',
      reason: 'check-failed',
      fields: failed.map((item) => item.field),
      failure: failed[0]!.failure,
      resume: retryChecks,
    };
  else if (!allValid) status = { kind: 'pending' };
  else if (!ready && query.data === undefined) status = { kind: 'idle', reason: 'not-ready' };
  else if (query.data !== undefined) status = query.data.rows.length === 0 ? { kind: 'empty', filtered: isFiltered(definition, full) } : { kind: 'rows' };
  else if (query.isError)
    status = cancelled ? { kind: 'idle', reason: 'cancelled', resume: refetch } : { kind: 'failed', failure: query.error, retry: refetch };
  else status = { kind: 'pending' };
  // 페이지 진입 조회: 보여 줄 결과가 아직 없고 실제로 받고 있는 동안만 덮는다(이전 결과가 있으면 덮지 않는다).
  useFullPageProgress('loading', options.progress === 'page' && page === undefined && status.kind === 'pending' && (running || query.isFetching));

  return {
    /** 확정 조건: 현재 주소 검색값(urlSearch)을 기본값으로 채운 값. 조회·다운로드가 쓴다. */
    criteria: full,
    defaults: definition.defaults,
    view: definition.view,
    /** listSearch로 선언한 칸 종류 정보. 화면 부품이 name으로 주소 키·선택지를 읽는다. */
    meta: definition.meta,
    /** 행 식별. 표가 같은 규칙을 다시 받지 않도록 낸다. */
    rowId: options.rowId,
    /** 업무상 선택할 수 있는 행인지(isRowSelectable을 선언했을 때만). 표의 선택 칸 표시가 이것을 읽는다. */
    isRowSelectable: options.isRowSelectable,
    checks: Object.fromEntries(Object.entries(definition.fields).map(([name, field]) => [name, field.check])),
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
    resetVersion,
    submitVersion,
    draft: draftCurrent.draft,
    draftSearch: { ...full, ...codec.to(draftCurrent.draft) },
    issues: draftCurrent.issues,
    required: (name: string) => {
      const rule = definition.fields[name]?.required;
      return rule !== undefined && rule.when?.({ ...full, ...codec.to(draftCurrent.draft) }) !== false;
    },
    blockedReason: requiredIssues({ ...full, ...codec.to(draftCurrent.draft) })[0]?.message,
    patchDraft: (patch: Partial<D>) => {
      const previous = draftLatest.current;
      const draft = { ...previous.draft, ...patch } as D;
      const old = { ...full, ...codec.to(previous.draft) } as Record<string, unknown>;
      const next = { ...full, ...codec.to(draft) } as Record<string, unknown>;
      const before = codec.from({ ...next } as FullSearch<F>);
      const changed = new Set(Object.keys(definition.fields).filter((key) => !sameSearchValue(old[key], next[key])));
      // 상위에서 하위로 전파한다. 순환 선언도 같은 필드를 한 번만 정리하므로 멈춘다.
      let again = true;
      while (again) {
        again = false;
        for (const [name, spec] of Object.entries(definition.fields)) {
          if (changed.has(name) || !spec.check?.parents?.some((parent) => changed.has(parent))) continue;
          next[name] = spec.default;
          changed.add(name);
          again = true;
        }
      }
      const cleaned = applyCodecDelta(draft, before, codec.from(next as FullSearch<F>)) as D;
      setDraft({ ...previous, draft: cleaned, issues: previous.issues.filter((issue) => !changed.has(issue.field)) });
    },
    submit,
    /** 선언한 기본값(첫 진입 상태)으로 되돌린다. */
    reset: () => {
      submittedInputs.current = undefined;
      setResetVersion((version) => version + 1);
      asOf.current = { key: entryKey, day: periodToday?.() };
      const initial = initialSearch();
      setDraft({ key: draftKeyOf(), draft: codec.from(initial), issues: [], inputs: {} });
      commit(initial);
    },
    keywordInput,
    /** 현재 조건을 다시 읽는다(결과가 있는 상태의 재조회 실패 뒤 다시 시도 등). */
    refresh: refetch,
    goToPage: (value: number) => commit({ ...full, [keys.page]: value }),
    setSize: (value: number) => commit({ ...full, ...firstPage(), [keys.size]: value }),
    setSort: (sort: string, order: 'asc' | 'desc') => commit({ ...full, ...firstPage(), [keys.sort]: sort, [keys.order]: order }),
    /** 머리글 정렬: 같은 열은 방향을 바꾸고 새 열은 선언한 첫 방향(sortFirst)이다. */
    toggleSort: (sort: string) => {
      const next = nextSort(
        { sort: String(values[keys.sort] ?? ''), order: values[keys.order] === 'asc' ? 'asc' : 'desc' },
        sort,
        definition.sortFirst,
      );
      commit({ ...full, ...firstPage(), [keys.sort]: next.sort, [keys.order]: next.order });
    },
    selection: {
      selectedIds,
      canSelect: (id: string) => !actionFailure && trusted && allowed.includes(id),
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

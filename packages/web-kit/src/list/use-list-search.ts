/** 목록의 검색 수명: 확정 조건·초안·선택지 확인·주소 확정을 소유한다. 결과(조회·행·선택·일괄 실행)는 use-list.ts의 useListResult가 맡는다. */
// 파일 책임: 목록 검색 하나의 확정 조건(주소 값 → 기본값 채움)·기준일, 선택지 확인과 주소 복구, 초안·키워드 입력·검색 확정·초기화,
// 페이지·정렬 확정을 소유한다. 같은 검색 아래 결과가 바뀌어도(같은 조건의 다른 목록) 이 수명은 이어진다.
// 검색 확정이 결과에 알릴 일(사용자 검색 실행·같은 조건 재조회 요청·첫 표시)은 connection으로 결과에 넘긴다.
import { useQueries, type UseQueryOptions } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useVisit } from '../lifetime';
import { validateDateRange } from '../date-range';
import { sameSearchValue, type FullSearch, type SearchDefinition, type SearchField, type UrlSearch } from '../search/fields';
import { keywordLimitIssues } from '../search/filter-layout';
import { addKeyword, nextSort, type Keyword } from '../search/interactions';
import { useDisplayRecord } from '../page-display-scope';

type AnyFields = Record<string, SearchField<any>>;

/** 확정을 막는 직접 입력 오류. 문구는 화면이 code로 고른다. */
export interface DraftIssue {
  readonly field: string;
  readonly code: string;
  readonly message?: string;
}

/** URL과 모양이 다른 입력 초안(기간 preset 등)의 변환. from은 확정 검색 → 초안, to는 초안 → 확정할 필터 값. */
export interface DraftCodec<F extends AnyFields, D> {
  readonly from: (search: FullSearch<F>) => D;
  readonly to: (draft: D) => Partial<FullSearch<F>>;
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

export interface ListSearchOptions<F extends AnyFields, D = FullSearch<F>> {
  /**
   * 검색 선언. 같은 검색 아래 결과 종류가 바뀌면(예: 같은 조건의 다른 목록) 다른 선언을 줄 수 있다.
   * 선언의 모양(칸·기본값·칸 종류)이 바뀌면 확정하지 않은 초안·입력 중 글자는 새 선언의 확정 조건에서 다시 만든다. 초기화 번호(resetVersion)는 그대로다.
   */
  readonly definition: SearchDefinition<F>;
  /** 같은 검색 틀에서 초안을 공유할 대상. 바뀌면 확정 조건으로 돌아가며 펼침과 결과 표시 이력은 유지한다. */
  readonly draftScope?: string;
  /** 주소 검색값: route가 검증한 현재 URL 값(정규 URL 표현). 기본값을 채워 확정 조건(criteria)으로 읽는 일은 검색이 한다. */
  readonly urlSearch: UrlSearch;
  /** URL 이동. 값은 정규 URL(encode 적용 뒤)이다. 확정은 push, 복구는 replace로 부른다. */
  readonly navigate: (next: UrlSearch, options: { readonly replace: boolean }) => void;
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

/** 사용자 검색 한 번. 결과가 이 검색의 응답을 받을 때까지 이전 결과를 읽기용으로 둔다. */
export interface SearchExecution {
  readonly id: number;
  /** 이 검색이 확정한 조건(정규 문자열). 결과가 이 조건의 응답을 받으면 끝난다. */
  readonly url: string;
  /** 검색을 누른 때의 조건. 주소가 이것도 url도 아닌 곳으로 옮기면(탭 전환·뒤로 가기) 이 검색은 끝난 것으로 본다. */
  readonly from: string;
}

/**
 * 검색 → 결과 연결. useListResult만 읽는다(화면은 쓰지 않는다).
 * 검색은 결과가 없어도(결과 부품이 아직 없거나 바뀌는 중) 확정·주소 이동을 하고, 결과는 붙을 때 지금 실행을 이어받는다.
 */
export interface ListSearchConnection<F extends AnyFields> {
  readonly definition: SearchDefinition<F>;
  readonly visit: number;
  /** 정규 확정 조건의 문자열(결과·선택 수명의 기준). */
  readonly urlKey: string;
  /** 선택지 확인: 진행 중·실패·무효·복구 불가. */
  readonly checks: {
    readonly running: boolean;
    readonly failed: readonly { readonly field: string; readonly failure?: unknown }[];
    readonly unrecoverable: readonly string[];
    readonly allValid: boolean;
  };
  readonly retryChecks: () => void;
  /** 확정 조건에 빠진 필수 값. */
  readonly missingRequired: readonly DraftIssue[];
  /** 사용자 검색 실행(없으면 undefined). 결과가 응답을 받으면 endExecution으로 끝낸다. */
  readonly execution: SearchExecution | undefined;
  readonly executionLocked: () => boolean;
  readonly endExecution: (id: number) => void;
  /** 확정 성공 횟수. 선택 수명이 이 값으로 새로 시작한다. */
  readonly submits: number;
  /** 같은 조건 재조회 요청 번호. 결과가 바뀌면(이전 값과 다르면) 재조회한다. 붙기 전의 요청은 새 결과가 어차피 처음 조회하므로 버린다. */
  readonly refreshRequest: number;
  /**
   * 화면 진입 표시: 이 검색(PageDisplayScope 안이면 그 범위) 아래 결과 하나가 처음 표시(결과·0건·실패)를 마치면 그 결과의 표시 번호를 남긴다.
   * 다른 결과가 이어 붙으면 그 결과는 진입이 아니라 화면 전체를 덮지 않는다.
   */
  readonly displayedBy: () => object | undefined;
  readonly markDisplayed: (owner: object) => void;
}

const declarationKeys = new WeakMap<object, string>();
/**
 * 검색 선언의 모양(칸 이름·기본값·칸 종류 정보). 초안은 이 모양에 속한다: 화면이 다시 그릴 때마다 같은 선언을 새로 만들어도
 * 이어 쓰고, 다른 모양의 선언(같은 검색 아래 다른 목록)으로 바뀌면 새로 만든다.
 */
function declarationKey(definition: SearchDefinition<any>): string {
  let key = declarationKeys.get(definition);
  if (key === undefined) {
    key = JSON.stringify([Object.keys(definition.fields), definition.defaults, definition.meta ?? null]);
    declarationKeys.set(definition, key);
  }
  return key;
}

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
 * 목록 검색 하나를 소유한다. 결과(useListResult)와 나눠 쓰면 결과가 바뀌어도 검색 영역(초안·펼침·선택지 확인)이 이어진다.
 * 결과와 함께 한 부품에서 쓰려면 useList를 쓴다(같은 동작).
 */
export function useListSearch<F extends AnyFields, D = FullSearch<F>>(options: ListSearchOptions<F, D>) {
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

  // ── 사용자 검색 실행 ──
  const [searchExecution, setSearchExecution] = useState<SearchExecution>();
  const executionId = useRef(0);
  const executionLock = useRef(false);
  const [submits, setSubmits] = useState(0);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const own = useRef<object | undefined>(undefined);
  const displayed = useDisplayRecord() ?? own;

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

  // 검색을 누른 뒤 주소가 그 검색의 시작도 목표도 아닌 곳으로 옮겨 가면(결과 종류 전환·뒤로 가기), 그 검색의 응답을 기다릴 결과가 없다.
  // 그 검색을 끝내 지금 조건의 결과를 바로 현재 결과로 쓰게 한다. 결과가 바뀌는 사이(결과 없음)에도 검색이 끝을 정한다.
  useEffect(() => {
    if (searchExecution === undefined || urlKey === searchExecution.from || urlKey === searchExecution.url) return;
    if (executionId.current === searchExecution.id) executionLock.current = false;
    setSearchExecution(undefined);
  }, [urlKey, searchExecution]);

  /** 실패한 선택지를 다시 받고, 멈춘 복구를 다시 허용한다. */
  function retryChecks() {
    recovered.current.clear();
    lastRecovery.current = undefined;
    for (const item of failed) void item.refetch?.();
    setRetryTick((tick) => tick + 1);
  }

  /** 선언된 필수 조건을 URL 조회와 검색 확정에 똑같이 적용한다. */
  function requiredIssues(input: Readonly<Record<string, unknown>>): readonly DraftIssue[] {
    return Object.entries(definition.fields).flatMap(([field, spec]) =>
      spec.required !== undefined && spec.required.when?.(input) !== false && isEmpty(input[field])
        ? [{ field, code: 'required', message: spec.required.message }] : []);
  }
  const missingRequired = requiredIssues(full);

  // ── 초안과 확정 ──
  const submittedInputs = useRef<{ key: string; inputs: PendingKeywords } | undefined>(undefined);
  // 초안은 같은 검색 선언에서 주소의 검색 조건과 기간 기준일이 같을 때만 이어 쓴다. 기준일이 바뀌면(새 방문·제출·초기화) 기본 기간의
  // 입력칸 날짜도 조회와 같은 오늘 기준으로 다시 계산한다. 직접 고른 기간은 주소에 날짜가 있어 그대로다.
  // 선언이 바뀌면(같은 검색 아래 다른 목록) 확정하지 않은 입력은 새 선언의 확정 조건에서 다시 만든다.
  const declaration = JSON.stringify([declarationKey(definition), options.draftScope]);
  const draftKeyOf = () => JSON.stringify([filterKey, asOf.current?.day]);
  const fresh = () => ({
    key: draftKeyOf(),
    declaration,
    draft: codec.from(full),
    issues: [] as readonly DraftIssue[],
    inputs: submittedInputs.current?.key === filterKey ? submittedInputs.current.inputs : {} as PendingKeywords,
  });
  const [draftState, setDraftState] = useState(fresh);
  const [resetVersion, setResetVersion] = useState(0);
  const [submitVersion, setSubmitVersion] = useState(0);
  if (draftState.declaration !== declaration) submittedInputs.current = undefined;
  const draftCurrent = draftState.key === draftKeyOf() && draftState.declaration === declaration ? draftState : fresh();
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

  /** 같은 조건이면 결과에 재조회를 요청하고(사용자 검색 중이거나 선택지 확인이 막혔으면 확인을 다시 한다), 다르면 URL push. */
  function commit(next: FullSearch<F>) {
    recovered.current.clear();
    lastRecovery.current = undefined;
    const sparse = definition.canonical(next);
    if (sameSearchValue(sparse, current)) {
      // 선택지 확인이 막혀 있으면 검색이 다시 확인한다(결과가 없어도). 조회할 수 있으면 결과에 다시 읽기를 요청한다.
      if (executionLock.current || !allValid) retryChecks();
      else setRefreshRequest((request) => request + 1);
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
    setDraft({ key: draftKeyOf(), declaration, draft: applyCodecDelta(draft, codec.from(criteria as FullSearch<F>), codec.from(next)) as D, issues, inputs: merged.inputs });
    // 비동기 Router 이동이 현재 URL로 한 번 더 렌더해도 입력을 지우지 않는다.
    const nextFilterKey = JSON.stringify(filterOf(definition.canonical(next)));
    submittedInputs.current = nextFilterKey === filterKey ? undefined : { key: nextFilterKey, inputs: merged.inputs };
    executionLock.current = true;
    setSubmits((count) => count + 1);
    setSearchExecution({ id: ++executionId.current, url: JSON.stringify(definition.canonical(next)), from: urlKey });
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

  const connection: ListSearchConnection<F> = {
    definition,
    visit,
    urlKey,
    checks: {
      running,
      failed: failed.map((item) => ({ field: item.field, failure: item.failure })),
      unrecoverable: unrecoverableSelections.map((item) => item.field),
      allValid,
    },
    retryChecks,
    missingRequired,
    execution: searchExecution,
    executionLocked: () => executionLock.current,
    endExecution: (id) => {
      if (executionId.current !== id) return;
      executionLock.current = false;
      setSearchExecution(undefined);
    },
    submits,
    refreshRequest,
    displayedBy: () => displayed.current,
    markDisplayed: (owner) => {
      displayed.current ??= owner;
    },
  };

  return {
    /** 확정 조건: 현재 주소 검색값(urlSearch)을 기본값으로 채운 값. 조회·다운로드가 쓴다. */
    criteria: full,
    defaults: definition.defaults,
    view: definition.view,
    /** listSearch로 선언한 칸 종류 정보. 화면 부품이 name으로 주소 키·선택지를 읽는다. */
    meta: definition.meta,
    checks: Object.fromEntries(Object.entries(definition.fields).map(([name, field]) => [name, field.check])),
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
      setDraft({ key: draftKeyOf(), declaration, draft: codec.from(initial), issues: [], inputs: {} });
      commit(initial);
    },
    keywordInput,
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
    /** useListResult만 읽는 검색 → 결과 연결. */
    connection,
  };
}

export type ListSearch<F extends AnyFields = AnyFields, D = FullSearch<F>> = ReturnType<typeof useListSearch<F, D>>;

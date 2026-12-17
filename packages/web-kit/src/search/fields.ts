// 파일 책임: 목록 URL 검색 선언 하나에서 필드별 복구·기본값·정규 URL·route 연결(validateSearch·진입 주소 교정)을 만든다.
import type { FetchQueryOptions } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { treeLeaves, type CheckboxTreeNode } from '../checkbox-tree';
import type { SortFirst } from './interactions';
import { periodUrl, settlePeriod, type DefaultPeriod, type PeriodMode, type TodayClock } from './period-choice';
import type { ListSearch, SearchMeta } from './list-search';

type StandardResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly unknown[] };

/** 필드 값 검증. zod 4 등 Standard Schema 구현이면 되고 동기 검증만 쓴다. `.catch`는 두지 않는다. */
export interface FieldSchema<T> {
  readonly '~standard': {
    readonly validate: (value: unknown) => StandardResult<T> | Promise<StandardResult<T>>;
    readonly types?: { readonly output: T } | undefined;
  };
}

/**
 * 서버 선택지에서 고르는 필드의 확인. 선택지에 없는 값은 버린다: 단일 값은 그 필드(와 묶음)를 기본값으로, 배열은 없는 항목만 빼고
 * 남는 항목이 없으면 기본값으로. 확인은 그 선택지 query의 observer라서 필터 UI와 같은 queryOptions를 주면 요청과 상태를 함께 쓴다.
 * 상위 필드 값이 바뀌면 그 값의 선택지로 다시 확인한다.
 */
export interface FieldCheck<TData = any> {
  readonly parents?: readonly string[];
  /** 상위 필드 값 → 선택지 조회(TanStack queryOptions() 결과 그대로). */
  readonly options: (parents: Readonly<Record<string, unknown>>) => FetchQueryOptions<TData, any, TData, any>;
  /** 선택지 응답 → 이 필드가 가질 수 있는 값. 필드 값과 같은 타입으로 낸다. */
  readonly allowed: (data: TData) => readonly unknown[];
  /** 같은 선택지 응답을 칸 표시용 트리로 바꾼다. */
  readonly tree?: (data: TData) => readonly CheckboxTreeNode[];
}

export interface SearchField<T> {
  /** URL 값 → 필드 값. URL 표현을 읽는 곳도 여기다. */
  readonly schema: FieldSchema<T>;
  /** 제품이 정한 기본값. 키트는 제한하지 않는다. */
  readonly default: T | undefined;
  /** 필드 값 → URL 값. 없으면 값 그대로 쓴다(router의 기본 직렬화). */
  readonly encode?: (value: T) => unknown;
  readonly check?: FieldCheck;
  /** 필수 조건과 빈 값 안내. 문구는 소비 프로젝트가 제공한다. */
  readonly required?: { readonly when?: (values: Readonly<Record<string, unknown>>) => boolean; readonly message: string };

}

/** 함께 맞아야 할 필드 묶음. 한 필드라도 못 읽거나 valid가 거짓이면 묶음 전체를 기본값으로 돌린다. */
export interface SearchGroup<K extends string = string> {
  readonly fields: readonly K[];
  readonly valid?: (values: Readonly<Partial<Record<K, unknown>>>) => boolean;
}

/** URL에 쓰는 값(encode 적용 뒤). route search와 navigate가 이 모양을 주고받는다. */
export type UrlSearch = Readonly<Record<string, unknown>>;

type AnyFields = Record<string, SearchField<any>>;
type Output<F> = F extends SearchField<infer T> ? (F['default'] extends undefined ? T | undefined : T) : never;

/** 화면이 쓰는 전체 검색 값. 첫 진입 미조회가 아니면 searched는 늘 true다. */
export type FullSearch<F extends AnyFields> = { readonly [K in keyof F]: Output<F[K]> } & {
  readonly searched: boolean;
};
/** URL에 남는 값. 기본값과 같은 필드는 없다. */
export type SparseSearch<F extends AnyFields> = { readonly [K in keyof F]?: Output<F[K]> } & {
  readonly searched?: true;
};

/** 보기 상태 필드 이름. URL key는 제품 계약이라 선언을 따른다. */
export interface ViewKeys {
  readonly page: string;
  readonly size: string;
  readonly sort: string;
  readonly order: string;
}

/** 기간 선택(period-choice.ts)이 읽고 쓰는 필드와 선언. */
export interface PeriodChoiceSpec {
  readonly from: string;
  readonly to: string;
  readonly mode: string;
  readonly defaultPeriod?: DefaultPeriod;
  readonly today: TodayClock;
}

/** resolve에 넘기는 목록 진입 시점. 같은 화면이 한 날짜로 조회·표시하도록 호출자가 고정한 오늘을 준다. */
export interface ResolveContext {
  readonly today?: string;
}

export interface SearchDefinition<F extends AnyFields> {
  readonly fields: F;
  readonly view: ViewKeys;
  /** 처음 누른 머리글의 정렬 방향(화면 값). */
  readonly sortFirst: SortFirst;
  readonly groups: readonly SearchGroup[];
  /** 검색 제출 때 정리할 기간 쌍(검색 필드 키). URL의 묶음 복구는 groups가 별도로 맡는다. */
  readonly periods?: readonly (readonly [string, string])[];
  /** 기간 선택(기본 기간·전체·직접 범위)을 쓰는 칸. 날짜는 선택에서 계산해 채운다. */
  readonly periodChoices: readonly PeriodChoiceSpec[];
  readonly gated: boolean;
  readonly defaults: FullSearch<F>;
  /**
   * route validateSearch: 정규 URL 표현을 낸다(틀린 필드·묶음은 기본값, 기본값과 같은 값은 생략, encode 적용).
   * Router는 이 값을 그대로 URL로 쓰므로 정규형이 아닌 URL은 이동 때 정규형으로 바뀌고, 다시 넣어도 같다.
   */
  readonly validateSearch: (raw: Record<string, unknown>) => UrlSearch;
  /**
   * route beforeLoad: 진입 주소가 정규형이 아니면 정규형으로 replace한다. Router는 validateSearch 결과를 이동 때만 URL로
   * 쓰고 처음 진입한 주소는 고치지 않으므로 이 단계가 필요하다. 정규형은 다시 넣어도 같아서 반복되지 않는다.
   */
  readonly beforeLoad: (args: { readonly location: { readonly pathname: string; readonly search: unknown } }) => void;
  /** URL 값 → 필드 값. 필드별로 읽고 틀린 필드(와 그 묶음)는 버린다. useList가 쓴다. */
  readonly read: (url: UrlSearch) => SparseSearch<F>;
  /** 빠진 필드를 기본값으로 채우고, 기간은 선택에서 날짜를 계산한다. 오늘은 context가 없으면 지금이다. */
  readonly resolve: (sparse: SparseSearch<F>, context?: ResolveContext) => FullSearch<F>;
  /** 전체 값 → URL 값. 기본값과 같은 필드를 생략하고 encode를 적용한다. 검색 전이면 빈 URL이다. */
  readonly canonical: (full: FullSearch<F>) => UrlSearch;
  /** listSearch로 선언했을 때 칸 이름별 종류 정보. 화면 부품이 주소 키·선택지를 여기서 읽는다. */
  readonly meta?: SearchMeta;
}

function periodMode(value: unknown): PeriodMode | undefined {
  return value === 'default' || value === 'all' || value === 'range' ? value : undefined;
}

/** JSON으로 오가는 값의 깊은 비교. */
export function sameSearchValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right))
    return left.length === right.length && left.every((value, index) => sameSearchValue(value, right[index]));
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = Object.keys(a).filter((key) => a[key] !== undefined);
  return (
    keys.length === Object.keys(b).filter((key) => b[key] !== undefined).length &&
    keys.every((key) => sameSearchValue(a[key], b[key]))
  );
}

/** 필드 하나를 동기 검증한다. 실패·비동기 schema는 읽지 못한 값이다. */
function readField(schema: FieldSchema<unknown>, value: unknown): { ok: true; value: unknown } | { ok: false } {
  const result = schema['~standard'].validate(value);
  if (result instanceof Promise) throw new Error('search field schema must be synchronous');
  return result.issues === undefined ? { ok: true, value: result.value } : { ok: false };
}

/** 목록 URL 검색을 선언한다. 필드마다 schema·기본값, 함께 맞아야 할 필드 묶음, 첫 진입 미조회 여부. */
export function defineSearch<const F extends AnyFields>(spec: {
  readonly fields: F;
  readonly groups?: readonly SearchGroup<keyof F & string>[];
  /** 검색 제출 때 한쪽만·없는 날짜·역순이면 두 필드를 기본값으로 돌린다. URL 읽기는 바꾸지 않는다. */
  readonly periods?: readonly (readonly [keyof F & string, keyof F & string])[];
  readonly periodChoices?: readonly PeriodChoiceSpec[];
  readonly gated?: boolean;
  /** 페이지·크기·정렬 필드 이름. 생략하면 page·size·sort·order. */
  readonly view?: Partial<Record<keyof ViewKeys, keyof F & string>>;
  /** 처음 누른 머리글의 정렬 방향. 생략하면 지금 방향을 유지한다. */
  readonly sortFirst?: SortFirst;
}): SearchDefinition<F> {
  const keys = Object.keys(spec.fields);
  const groups = spec.groups ?? [];
  const gated = spec.gated === true;
  const periodChoices = spec.periodChoices ?? [];
  const defaults = {
    ...Object.fromEntries(keys.map((key) => [key, spec.fields[key]!.default])),
    searched: !gated,
  } as FullSearch<F>;

  function read(raw: UrlSearch): SparseSearch<F> {
    const read: Record<string, unknown> = {};
    const failed = new Set<string>();
    for (const key of keys) {
      if (raw[key] === undefined) continue;
      const result = readField(spec.fields[key]!.schema, raw[key]);
      if (result.ok) read[key] = result.value;
      else failed.add(key);
    }
    for (const group of groups) {
      const values = Object.fromEntries(group.fields.map((key) => [key, read[key]])) as Partial<Record<keyof F & string, unknown>>;
      if (group.fields.some((key) => failed.has(key)) || group.valid?.(values) === false)
        for (const key of group.fields) delete read[key];
    }
    if (gated && (raw['searched'] === true || Object.keys(read).length > 0)) read['searched'] = true;
    return read as SparseSearch<F>;
  }

  function resolve(sparse: SparseSearch<F>, context?: ResolveContext): FullSearch<F> {
    const values = sparse as Record<string, unknown>;
    const resolved: Record<string, unknown> = {
      ...Object.fromEntries(keys.map((key) => [key, values[key] ?? spec.fields[key]!.default])),
      searched: !gated || values['searched'] === true,
    };
    for (const period of periodChoices) {
      const settled = settlePeriod(
        { mode: periodMode(values[period.mode]), from: values[period.from] as string | undefined, to: values[period.to] as string | undefined },
        period.defaultPeriod,
        context?.today ?? period.today(),
      );
      resolved[period.mode] = settled.mode;
      resolved[period.from] = settled.from;
      resolved[period.to] = settled.to;
    }
    return resolved as FullSearch<F>;
  }

  /** 정규 URL 표현. 다시 넣어도 같다. */
  function validateSearch(raw: UrlSearch): UrlSearch {
    return canonical(resolve(read(raw)));
  }

  function canonical(full: FullSearch<F>): UrlSearch {
    if (gated && !full.searched) return {};
    const values = full as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    const periodKeys = new Set(periodChoices.flatMap((period) => [period.from, period.to, period.mode]));
    for (const period of periodChoices) {
      const url = periodUrl(
        { mode: periodMode(values[period.mode]), from: values[period.from] as string | undefined, to: values[period.to] as string | undefined },
        period.defaultPeriod !== undefined,
      );
      if (url.mode !== undefined) result[period.mode] = url.mode;
      if (url.from !== undefined) result[period.from] = url.from;
      if (url.to !== undefined) result[period.to] = url.to;
    }
    for (const key of keys) {
      if (periodKeys.has(key)) continue;
      const value = values[key];
      const field = spec.fields[key]!;
      if (value === undefined || sameSearchValue(value, field.default)) continue;
      result[key] = field.encode === undefined ? value : field.encode(value);
    }
    if (gated) result['searched'] = true;
    return result;
  }

  return {
    fields: spec.fields,
    view: { page: 'page', size: 'size', sort: 'sort', order: 'order', ...spec.view },
    sortFirst: spec.sortFirst ?? 'current',
    groups,
    periods: spec.periods,
    periodChoices,
    gated,
    defaults,
    validateSearch,
    beforeLoad: ({ location }) => correctAddress(location, validateSearch),
    read,
    resolve,
    canonical,
  };
}

function correctAddress(location: { readonly pathname: string; readonly search: unknown }, validate: SearchRoute['validateSearch']) {
  const raw = (typeof location.search === 'object' && location.search !== null ? location.search : {}) as UrlSearch;
  const next = validate(raw);
  if (!sameSearchValue(raw, next)) throw redirect({ to: location.pathname, search: next as never, replace: true });
}

/**
 * route 연결. guard(권한 확인 등)는 주소 교정보다 먼저 실행해 거부된 진입에서 주소를 바꾸지 않는다.
 * remountDeps: 목록의 검색 조건은 그 화면의 상태(useList)라 검색이 바뀌어도 같은 화면 부품을 이어 쓴다. 경로 값(params)이
 * 바뀌면 다른 목록이라 새로 그린다. 앱이 router `defaultRemountDeps`로 "주소가 바뀌면 새로 그린다"를 정해도 목록은 이 값이 앞선다.
 */
export interface SearchRoute {
  readonly validateSearch: (raw: Record<string, unknown>) => UrlSearch;
  readonly beforeLoad: (args: { readonly location: { readonly pathname: string; readonly search: unknown } }) => void;
  readonly remountDeps: (args: { readonly params: unknown; readonly search?: UrlSearch }) => unknown;
}

/** listSearch 선언을 주소에 연결한 검색. useList의 definition으로 쓰고 route는 route()를 펼친다. */
export interface ConnectedSearch<F extends AnyFields, M extends SearchMeta = SearchMeta> extends SearchDefinition<F> {
  readonly meta: M;
  readonly route: (options?: { readonly guard?: () => void }) => SearchRoute;
}

type ServerChoiceKeys<M> = { [K in keyof M]: M[K] extends { kind: 'serverChoices' } ? K : never }[keyof M];
/**
 * connectSearch에 주는 선택지 확인. tree(칸에 보일 선택지)만 주면 허용 값은 그 트리의 끝 항목(treeLeaves)이다.
 * allowed는 표시하지 않는 값까지 허용하거나 표시 없이 확인만 할 때 준다. 둘 다 주면 allowed가 허용 값이다.
 */
export type SearchCheck<TData = any> = Omit<FieldCheck<TData>, 'allowed' | 'tree'> &
  (
    | { readonly allowed: (data: TData) => readonly unknown[]; readonly tree?: (data: TData) => readonly CheckboxTreeNode[] }
    | { readonly allowed?: undefined; readonly tree: (data: TData) => readonly CheckboxTreeNode[] }
  );
type Checks<F> = { readonly [K in keyof F]?: SearchCheck };

/** 허용 값이 빠진 확인을 tree의 끝 항목으로 채운다. */
function fieldCheck(key: string, check: SearchCheck): FieldCheck {
  if (check.allowed !== undefined) return check as FieldCheck;
  const tree = check.tree as ((data: unknown) => readonly CheckboxTreeNode[]) | undefined;
  if (tree === undefined) throw new Error(`connectSearch: check "${key}" needs tree or allowed`);
  return { ...check, tree, allowed: (data) => treeLeaves(tree(data)) };
}
interface ConnectionOptions<F, S> {
  readonly checks?: Checks<F>;
  readonly initialSearch?: 'immediate' | 'manual';
  /** 검색 칸과 겹치지 않는 주소 키만 읽어 정규형으로 돌려준다. */
  readonly scope?: (raw: UrlSearch) => S;
}

/**
 * listSearch 선언을 주소(Router)에 연결한다. 엔진은 defineSearch와 같다. checks는 서버 선택지 확인으로,
 * 선택지 query가 실행 층(api)에 있으므로 순수 선언 밖에서 붙인다.
 */
export function connectSearch<F extends AnyFields, M extends SearchMeta, S extends object = UrlSearch>(
  search: ListSearch<F, M>,
  ...args: [ServerChoiceKeys<NoInfer<M>>] extends [never]
    ? [options?: ConnectionOptions<F, S>]
    : [options: ConnectionOptions<F, S> & { readonly checks: Record<ServerChoiceKeys<NoInfer<M>>, SearchCheck> }]
): ConnectedSearch<F, M> & { readonly split: (raw: UrlSearch) => { scope: S | undefined; listSearch: UrlSearch } } {
  const options: ConnectionOptions<F, S> = args[0] ?? {};
  const fields = { ...search.fields } as Record<string, SearchField<any>>;
  for (const [key, check] of Object.entries(options.checks ?? {})) {
    if (!(key in fields)) throw new Error(`connectSearch: unknown check field "${key}"`);
    if (check !== undefined) fields[key] = { ...fields[key]!, check: fieldCheck(key, check as SearchCheck) };
  }
  const definition = defineSearch({
    ...search, fields: fields as F,
    ...(options.initialSearch && { gated: options.initialSearch === 'manual' }),
  });
  const readScope = (raw: UrlSearch) => {
    const scope = options.scope?.(raw);
    for (const key of Object.keys(scope ?? {})) {
      if (key === 'searched' || Object.hasOwn(fields, key)) throw new Error(`connectSearch: scope overlaps search field "${key}"`);
    }
    return scope;
  };
  // 선언된 칸만 읽으므로 범위만 든 주소는 검색 전 상태다.
  const split = (raw: UrlSearch) => ({ scope: readScope(raw), listSearch: definition.validateSearch(raw) });
  const validateAddress = (raw: UrlSearch) => ({ ...readScope(raw), ...definition.validateSearch(raw) });
  return {
    ...definition,
    meta: search.meta,
    split,
    route: ({ guard } = {}) => ({
      validateSearch: validateAddress,
      beforeLoad: ({ location }) => {
        guard?.();
        correctAddress(location, validateAddress);
      },
      remountDeps: ({ params, search }) => options.scope ? { params, scope: readScope(search ?? {}) } : params,
    }),
  };
}

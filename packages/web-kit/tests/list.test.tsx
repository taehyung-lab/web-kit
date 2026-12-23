// @vitest-environment jsdom
// 파일 책임: useList의 검색 확정·조회·이전 결과·조회 보류·선택지 확인·선택·일괄 작업을 관찰 결과로 검사한다.
import { act, cleanup, render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, queryOptions, useQuery } from '@tanstack/react-query';
import { StrictMode, useState, type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { RequestFailure } from '../src/failure';
import { defineSearch, type FieldCheck, type SparseSearch } from '../src/search/fields';
import { useList, type ListPage } from '../src/list/use-list';
import { listViewBinding, useBulkConfirmation } from '../src/list/list-binding';
import { createLifetime, LifetimeProvider } from '../src/lifetime';

interface Row {
  readonly id: string;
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

function makeDefinition(options: { gated?: boolean; check?: FieldCheck; codeDefault?: string; childCheck?: FieldCheck } = {}) {
  return defineSearch({
    fields: {
      page: { schema: z.number().int().min(1), default: 1 },
      size: { schema: z.number().int(), default: 20 },
      q: { schema: z.string(), default: '' },
      code: { schema: z.string(), default: options.codeDefault ?? '', ...(options.check ? { check: options.check } : {}) },
      child: { schema: z.string(), default: '', ...(options.childCheck ? { check: options.childCheck } : {}) },
    },
    gated: options.gated,
  });
}
type Definition = ReturnType<typeof makeDefinition>;

let latest!: ReturnType<typeof useList<Definition['fields'], Row>>;
let navigations: { next: unknown; replace: boolean }[] = [];
let setUrl!: (next: SparseSearch<Definition['fields']>) => void;

/** 같은 목록 hook의 상태를 시험 화면 또는 직접 관찰에 제공한다. */
function Harness(props: {
  definition: Definition;
  initial: Record<string, unknown>;
  fetchRows: (search: unknown) => Promise<ListPage<Row>>;
  validateDraft?: (draft: { q: string }) => readonly { field: string; code: string }[];
  ready?: boolean;
  renderResult?: (model: typeof latest) => ReactNode;
}) {
  const [search, setSearch] = useState(() => props.definition.validateSearch(props.initial));
  setUrl = (next) => setSearch(props.definition.validateSearch(next as Record<string, unknown>));
  latest = useList({
    definition: props.definition,
    urlSearch: search,
    navigate: (next, options) => {
      navigations.push({ next, replace: options.replace });
      setSearch(props.definition.validateSearch(next as Record<string, unknown>));
    },
    query: (full) => ({ queryKey: ['rows', full], queryFn: () => props.fetchRows(full), enabled: props.ready ?? true }),
    rowId: (row) => row.id,
    isRowSelectable: (row) => row.id !== 'locked',
    validateDraft: props.validateDraft,
  });
  return props.renderResult?.(latest) ?? null;
}

let client!: QueryClient;
function mount(props: Parameters<typeof Harness>[0]) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(<Harness {...props} />, { wrapper });
}

/** 렌더 결과가 몇 틱 연속 바뀌지 않을 때까지 기다린다. 고정 틱 수에 기대지 않는다. */
async function flush() {
  await act(async () => {
    let stable = 0;
    for (let tick = 0; tick < 200 && stable < 3; tick += 1) {
      const previous = latest;
      await new Promise((resolve) => setTimeout(resolve, 0));
      stable = latest === previous ? stable + 1 : 0;
    }
  });
}

const page = (...ids: string[]): ListPage<Row> => ({ rows: ids.map((id) => ({ id })), total: ids.length });

afterEach(() => {
  cleanup();
  navigations = [];
});

it('L1 진입 즉시 조회하고 결과를 현재 조건의 행으로 낸다', async () => {
  const fetchRows = vi.fn(async () => page('1', '2'));
  mount({ definition: makeDefinition(), initial: { page: 2 }, fetchRows });
  await flush();
  await flush();
  expect(fetchRows).toHaveBeenCalledWith(expect.objectContaining({ page: 2, size: 20, q: '' }));
  expect(latest.status.kind).toBe('rows');
  expect(latest.isCurrent).toBe(true);
  expect(latest.rows.map((row) => row.id)).toEqual(['1', '2']);
});

it('L2 다른 조건 확정은 1페이지로 URL push, 보기 상태(size)는 유지한다', async () => {
  mount({ definition: makeDefinition(), initial: { page: 3, size: 50 }, fetchRows: async () => page('1') });
  await flush();
  act(() => latest.patchDraft({ q: 'kim' }));
  act(() => latest.submit());
  expect(navigations).toEqual([{ next: { q: 'kim', size: 50 }, replace: false }]);
});

it('L3 같은 조건 확정은 URL을 바꾸지 않고 다시 조회한다', async () => {
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  await act(async () => latest.submit());
  await flush();
  expect(navigations).toEqual([]);
  expect(fetchRows).toHaveBeenCalledTimes(2);
});

it('L4 직접 입력 검증 실패는 확정을 막고 오류를 낸다', async () => {
  mount({
    definition: makeDefinition(),
    initial: {},
    fetchRows: async () => page('1'),
    validateDraft: (draft) => (draft.q === 'bad' ? [{ field: 'q', code: 'invalid' }] : []),
  });
  await flush();
  act(() => latest.patchDraft({ q: 'bad' }));
  act(() => latest.submit());
  expect(navigations).toEqual([]);
  expect(latest.issues).toEqual([{ field: 'q', code: 'invalid' }]);
});

it('L5 새 조건 대기·실패 중 이전 행은 읽기용이고 선택할 수 없다', async () => {
  const second = deferred<ListPage<Row>>();
  const fetchRows = vi.fn().mockResolvedValueOnce(page('1', '2')).mockReturnValueOnce(second.promise);
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  expect(latest.selection.selectedIds).toEqual(['1']);
  act(() => latest.goToPage(2));
  expect(latest.status.kind).toBe('pending');
  expect(latest.isCurrent).toBe(false);
  expect(latest.rows.map((row) => row.id)).toEqual(['1', '2']);
  expect(latest.selection.selectedIds).toEqual([]);
  act(() => latest.selection.toggleRow('2', true));
  expect(latest.selection.selectedIds).toEqual([]);
  await act(async () => second.reject(new RequestFailure({ kind: 'server-error', status: 500 })));
  await flush();
  expect(latest.status.kind).toBe('failed');
  expect(latest.isCurrent).toBe(false);
  expect(latest.rows.map((row) => row.id)).toEqual(['1', '2']);
});

it('L6 첫 진입 미조회는 조회 0회인 조회 안 함 상태이고 재개하면 검색한다', async () => {
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ gated: true }), initial: {}, fetchRows });
  await flush();
  expect(fetchRows).not.toHaveBeenCalled();
  expect(latest.status).toMatchObject({ kind: 'idle', reason: 'not-searched' });
  act(() => (latest.status as { resume: () => void }).resume());
  await flush();
  expect(navigations).toEqual([{ next: { searched: true }, replace: false }]);
  expect(fetchRows).toHaveBeenCalledTimes(1);
});

/** 선택지 조회 하나를 확인으로 선언한다. key는 상위 값마다 다르다. */
function optionsCheck(
  fetch: (parents: Record<string, unknown>) => Promise<readonly string[]>,
  options: { parents?: string[] } = {},
): FieldCheck<readonly string[]> {
  return {
    parents: options.parents,
    options: (parents) => ({ queryKey: ['options', parents], queryFn: () => fetch(parents) }),
    allowed: (data) => data,
  };
}

it('L7 확인 대상 값이 있으면 선택지가 올 때까지 조회하지 않는다', async () => {
  const options = deferred<readonly string[]>();
  const fetchOptions = vi.fn(() => options.promise);
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ check: optionsCheck(fetchOptions) }), initial: { code: 'A' }, fetchRows });
  await flush();
  expect(fetchOptions).toHaveBeenCalledTimes(1);
  expect(fetchRows).not.toHaveBeenCalled();
  expect(latest.status.kind).toBe('pending');
  await act(async () => options.resolve(['A', 'B']));
  await flush();
  expect(navigations).toEqual([]);
  expect(fetchRows).toHaveBeenCalledTimes(1);
});

it('L8 선택지에 없는 값은 그 필드만 기본값으로 replace 한 번 하고 조회한다', async () => {
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ check: optionsCheck(async () => ['A']) }), initial: { code: 'gone', q: 'kim' }, fetchRows });
  await flush();
  await flush();
  expect(navigations).toEqual([{ next: { q: 'kim' }, replace: true }]);
  expect(fetchRows).toHaveBeenCalledTimes(1);
  expect(fetchRows).toHaveBeenCalledWith(expect.objectContaining({ q: 'kim', code: '' }));
});

it('L8b 배열 값은 선택지에 있는 항목만 남기고, 남는 항목이 없으면 기본값이 된다', async () => {
  const definition = defineSearch({
    fields: {
      codes: { schema: z.array(z.string()), default: [] as string[], check: optionsCheck(async () => ['A', 'B']) },
      q: { schema: z.string(), default: '' },
    },
  });
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: definition as never, initial: { codes: ['A', 'X'], q: 'kim' }, fetchRows });
  await flush();
  await flush();
  expect(navigations).toEqual([{ next: { codes: ['A'], q: 'kim' }, replace: true }]);
  expect(fetchRows).toHaveBeenCalledTimes(1);
  expect(fetchRows).toHaveBeenCalledWith(expect.objectContaining({ codes: ['A'] }));

  cleanup();
  navigations = [];
  mount({ definition: definition as never, initial: { codes: ['X', 'Y'], q: 'kim' }, fetchRows });
  await flush();
  await flush();
  expect(navigations).toEqual([{ next: { q: 'kim' }, replace: true }]);
});

it('L8c 확인은 필터 UI와 같은 Query 캐시를 읽는다(이미 받은 선택지는 다시 요청하지 않는다)', async () => {
  const fetchOptions = vi.fn(async () => ['A'] as const);
  const check = optionsCheck(fetchOptions);
  const fetchRows = vi.fn(async () => page('1'));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  await client.query(check.options({}));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  render(<Harness definition={makeDefinition({ check })} initial={{ code: 'A' }} fetchRows={fetchRows} />, { wrapper });
  await flush();
  expect(fetchOptions).toHaveBeenCalledTimes(1);
  expect(fetchRows).toHaveBeenCalledTimes(1);
});

it('L8d 필터 UI가 선택지를 다시 받아 성공하면 보류가 풀린다', async () => {
  let fail = true;
  const fetchOptions = vi.fn(async () => {
    if (fail) throw new RequestFailure({ kind: 'network' });
    return ['A'];
  });
  const check = optionsCheck(fetchOptions);
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ check }), initial: { code: 'A' }, fetchRows });
  await flush();
  expect(latest.status).toMatchObject({ kind: 'idle', reason: 'check-failed' });
  fail = false;
  // 목록의 resume이 아니라 같은 선택지 query를 다른 곳(필터의 다시 시도)이 다시 받는다.
  await act(async () => client.refetchQueries({ queryKey: check.options({}).queryKey }));
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(1);
  expect(latest.status.kind).toBe('rows');
});

it('L8e StrictMode 재마운트로 선택지 조회가 다시 시작돼도 판정이 끝난다', async () => {
  const fetchOptions = vi.fn(async (_parents: Record<string, unknown>) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return ['A'];
  });
  const check = optionsCheck(fetchOptions);
  const fetchRows = vi.fn(async () => page('1'));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  /** 같은 선택지를 그리는 필터 UI. 신호를 쓰는 조회라 observer가 빠지면 Query가 취소한다. */
  function Filter() {
    useQuery({ ...check.options({}), queryFn: ({ signal }) => (void signal, fetchOptions({})) });
    return null;
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </StrictMode>
  );
  render(
    <>
      <Filter />
      <Harness definition={makeDefinition({ check })} initial={{ code: 'A' }} fetchRows={fetchRows} />
    </>,
    { wrapper },
  );
  await act(async () => {
    await vi.waitFor(() => expect(latest.status.kind).toBe('rows'));
  });
  expect(navigations).toEqual([]);
});

it('L9 선택지 조회 실패는 URL을 유지한 채 조회를 보류하고, 재개하면 다시 확인한다', async () => {
  let fail = true;
  const fetchOptions = vi.fn(async () => {
    if (fail) throw new RequestFailure({ kind: 'network' });
    return ['A'];
  });
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ check: optionsCheck(fetchOptions) }), initial: { code: 'A' }, fetchRows });
  await flush();
  expect(latest.status).toMatchObject({ kind: 'idle', reason: 'check-failed', fields: ['code'] });
  expect(navigations).toEqual([]);
  expect(fetchRows).not.toHaveBeenCalled();
  fail = false;
  act(() => (latest.status as { resume: () => void }).resume());
  await flush();
  await flush();
  expect(fetchOptions).toHaveBeenCalledTimes(2);
  expect(fetchRows).toHaveBeenCalledTimes(1);
});

it('L10 값만 바뀌면 받은 선택지로 다시 판정하고 선택지를 다시 요청하지 않는다', async () => {
  const fetchOptions = vi.fn(async () => ['A']);
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ check: optionsCheck(fetchOptions) }), initial: { code: 'A' }, fetchRows });
  await flush();
  expect(navigations).toEqual([]);
  act(() => setUrl({ code: 'B', q: 'kim' }));
  await flush();
  await flush();
  expect(navigations).toEqual([{ next: { q: 'kim' }, replace: true }]);
  expect(fetchOptions).toHaveBeenCalledTimes(1);
});

it('L11 기본값도 선택지에 없으면 자동 복구를 멈추고 조회를 보류한다', async () => {
  const fetchRows = vi.fn(async () => page('1'));
  mount({
    definition: makeDefinition({ check: optionsCheck(async () => ['A']), codeDefault: 'X' }),
    initial: { code: 'Y' },
    fetchRows,
  });
  for (let i = 0; i < 4; i += 1) await flush();
  expect(navigations).toEqual([{ next: {}, replace: true }]);
  expect(latest.status).toMatchObject({ kind: 'idle', reason: 'check-stuck', fields: ['code'] });
  expect(fetchRows).not.toHaveBeenCalled();
});

it('L12 상위 필드 값이 바뀌면 하위 선택지를 새 상위 값으로 다시 읽는다', async () => {
  const fetchOptions = vi.fn(async (_parents: Record<string, unknown>) => ['c']);
  mount({
    definition: makeDefinition({ childCheck: optionsCheck(fetchOptions, { parents: ['code'] }) }),
    initial: { code: 'A', child: 'c' },
    fetchRows: async () => page('1'),
  });
  await flush();
  act(() => setUrl({ code: 'B', child: 'c' }));
  await flush();
  expect(fetchOptions.mock.calls.map((args) => args[0])).toEqual([{ code: 'A' }, { code: 'B' }]);
});

// 같은 ID의 재등장을 보여 선택 수명 초기화와 행 교집합 정리를 구별한다.
it('L13 검색 변경 뒤 같은 ID가 다시 나와도 선택을 비우고 일괄 요청을 보내지 않는다', async () => {
  const fetchRows = vi.fn()
    .mockResolvedValueOnce(page('1', '2', 'locked'))
    .mockResolvedValueOnce(page('2'))
    .mockResolvedValue(page('2'));
  const bulkRequest = vi.fn(async (_ids: readonly string[]) => ({ completedIds: ['2'] }));
  mount({ definition: makeDefinition(), initial: {}, fetchRows, renderResult: (model) => (
    <section>
      <input aria-label="검색어" value={String(model.draft.q ?? '')} onChange={(event) => model.patchDraft({ q: event.target.value })} />
      <button onClick={() => void model.submit()}>검색</button>
      <button onClick={() => model.selection.togglePage(true)}>전체 선택</button>
      <output aria-label="현재 결과">{model.isCurrent ? '현재' : '이전'}</output>
      <output aria-label="선택 수">{model.selection.selectedIds.length}</output>
      {model.rows.map((row) => <input key={row.id} type="checkbox" aria-label={`행 ${row.id}`} checked={model.selection.selectedIds.includes(row.id)} readOnly />)}
      <button onClick={() => void model.selection.run(bulkRequest)}>일괄 실행</button>
    </section>
  ) });
  await flush();
  fireEvent.click(screen.getByRole('button', { name: '전체 선택' }));
  expect(screen.getByLabelText('선택 수').textContent).toBe('2');
  expect((screen.getByLabelText('행 locked') as HTMLInputElement).checked).toBe(false);
  // 사용자 검색은 같은 조건이어도 새 선택 수명을 시작한다.
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await flush();
  expect(screen.getByLabelText('선택 수').textContent).toBe('0');
  expect((screen.getByLabelText('행 2') as HTMLInputElement).checked).toBe(false);
  fireEvent.change(screen.getByLabelText('검색어'), { target: { value: 'other' } });
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await flush();
  expect(fetchRows).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'other' }));
  expect(screen.getByLabelText('현재 결과').textContent).toBe('현재');
  expect((screen.getByLabelText('행 2') as HTMLInputElement).checked).toBe(false);
  expect(screen.getByLabelText('선택 수').textContent).toBe('0');
  fireEvent.click(screen.getByRole('button', { name: '일괄 실행' }));
  await flush();
  expect(bulkRequest).not.toHaveBeenCalled();
});

it('L14 일괄 작업은 시작 순간의 선택 ID로 실행하고, 같은 선택 수명일 때만 성공 후 선택을 비운다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2', '3') });
  await act(async () => {
    await vi.waitFor(() => expect(latest.status.kind).toBe('rows'));
  });
  act(() => {
    latest.selection.toggleRow('1', true);
    latest.selection.toggleRow('2', true);
  });
  const work = deferred<{ completedIds: readonly string[]; details: string }>();
  const action = vi.fn((_ids: readonly string[]) => work.promise);
  let result!: Promise<{ completedIds: readonly string[]; details: string } | undefined>;
  act(() => {
    result = latest.selection.run(action);
  });
  act(() => latest.selection.toggleRow('3', true));
  expect(action).toHaveBeenCalledWith(['1', '2']);
  await act(async () => work.resolve({ completedIds: ['1', '2'], details: 'done' }));
  await expect(result).resolves.toEqual({ completedIds: ['1', '2'], details: 'done' });
  expect(latest.selection.selectedIds).toEqual([]);

  act(() => latest.selection.toggleRow('1', true));
  const second = deferred<{ completedIds: readonly string[] }>();
  act(() => void latest.selection.run(() => second.promise));
  act(() => latest.patchDraft({ q: 'other' }));
  act(() => latest.submit());
  await act(async () => {
    await vi.waitFor(() => expect(latest.status.kind === 'rows' && latest.isCurrent).toBe(true));
  });
  act(() => latest.selection.toggleRow('3', true));
  await act(async () => second.resolve({ completedIds: ['1'] }));
  expect(latest.selection.selectedIds).toEqual(['3']);
});

it('L15 취소된 조회는 실패가 아니라 조회 안 함이고 재개할 수 있다', async () => {
  const fetchRows = vi
    .fn()
    .mockRejectedValueOnce(new RequestFailure({ kind: 'cancelled' }))
    .mockResolvedValue(page('1'));
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  expect(latest.status).toMatchObject({ kind: 'idle', reason: 'cancelled' });
  await act(async () => (latest.status as { resume: () => void }).resume());
  await flush();
  expect(latest.status.kind).toBe('rows');
});

it('L16 같은 URL이라도 캐시가 비워져 다시 받는 중이면 이전 행·선택을 일괄 대상으로 내지 않는다', async () => {
  const again = deferred<ListPage<Row>>();
  const fetchRows = vi.fn().mockResolvedValueOnce(page('1', '2')).mockReturnValueOnce(again.promise);
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  act(() => client.clear());
  act(() => latest.patchDraft({ q: 'typing' }));
  await flush();
  expect(latest.isCurrent).toBe(false);
  expect(latest.rows.map((row) => row.id)).toEqual(['1', '2']);
  expect(latest.selection.selectedIds).toEqual([]);
  act(() => latest.selection.togglePage(true));
  await act(async () => again.resolve(page('1', '2')));
  await flush();
  expect(latest.selection.selectedIds).toEqual(['1']);
});

it('L17 같은 이벤트에서 초안을 바꾸고 바로 확정해도 바뀐 값으로 확정한다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1') });
  await flush();
  act(() => {
    latest.patchDraft({ q: 'typed' });
    latest.submit();
  });
  await flush();
  expect(navigations.at(-1)?.next).toMatchObject({ q: 'typed' });
});

it('L18 화면이 준 조회 조건(enabled)을 함께 지킨다. 준비 전에는 조회하지 않고 not-ready다', async () => {
  const fetchRows = vi.fn(async () => page('1'));
  const view = mount({ definition: makeDefinition(), initial: {}, fetchRows, ready: false });
  await flush();
  expect(fetchRows).not.toHaveBeenCalled();
  expect(latest.status).toMatchObject({ kind: 'idle', reason: 'not-ready' });
  view.rerender(<Harness definition={makeDefinition()} initial={{}} fetchRows={fetchRows} ready />);
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(1);
  expect(latest.status.kind).toBe('rows');
});

it('L19 보기 키 이름은 선언을 따른다(pageSize)', async () => {
  const definition = defineSearch({
    fields: {
      page: { schema: z.number().int().min(1), default: 1 },
      pageSize: { schema: z.number().int(), default: 20 },
      q: { schema: z.string(), default: '' },
    },
    view: { size: 'pageSize' },
  });
  let current!: ReturnType<typeof useList<typeof definition.fields, Row>>;
  function Sized() {
    const [search, setSearch] = useState(() => definition.validateSearch({ page: 3 }));
    current = useList({
      definition,
      urlSearch: search,
      navigate: (next) => {
        navigations.push({ next, replace: false });
        setSearch(definition.validateSearch(next as Record<string, unknown>));
      },
      query: (full) => ({ queryKey: ['sized', full], queryFn: async () => page('1') }),
      rowId: (row) => row.id,
    });
    return null;
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Sized />
    </QueryClientProvider>,
  );
  act(() => current.setSize(50));
  expect(navigations.at(-1)?.next).toEqual({ pageSize: 50 });
});

it('L20 TanStack queryOptions() 결과(튜플 key·DataTag)를 그대로 query로 넘긴다', () => {
  // 타입 검사가 본체다.
  const definition = makeDefinition();
  function Typed() {
    const [search] = useState(() => definition.validateSearch({}));
    useList({
      definition,
      urlSearch: search,
      navigate: () => undefined,
      query: (full) => queryOptions({ queryKey: ['typed', full.q] as const, queryFn: async () => page('1') }),
      rowId: (row) => row.id,
    });
    return null;
  }
  expect(Typed).toBeTypeOf('function');
});

it('L21 초안 모양이 URL과 달라도(기간 preset) 변환으로 다루고, 확정은 to(초안)이다', async () => {
  const definition = defineSearch({
    fields: {
      page: { schema: z.number().int().min(1), default: 1 },
      from: { schema: z.string(), default: '' },
      to: { schema: z.string(), default: '' },
    },
  });
  type Draft = { readonly preset: 'ALL' | 'TODAY' | 'CUSTOM'; readonly from: string; readonly to: string };
  let current!: ReturnType<typeof useList<typeof definition.fields, Row, Error, readonly unknown[], Draft>>;
  function Period() {
    const [search, setSearch] = useState(() => definition.validateSearch({ from: '2026-10-01', to: '2026-10-23' }));
    current = useList({
      definition,
      urlSearch: search,
      navigate: (next) => {
        navigations.push({ next, replace: false });
        setSearch(definition.validateSearch(next as Record<string, unknown>));
      },
      query: (full) => ({ queryKey: ['period', full], queryFn: async () => page('1') }),
      rowId: (row) => row.id,
      // 날짜가 있으면 사용자가 고른 범위(CUSTOM)로 연다. preset은 URL에 없다.
      draft: {
        from: (full): Draft => ({ preset: full.from === '' ? 'ALL' : 'CUSTOM', from: full.from, to: full.to }),
        to: (draft) => (draft.preset === 'TODAY' ? { from: '2026-10-23', to: '2026-10-23' } : { from: draft.from, to: draft.to }),
      },
      validateDraft: (draft) => (draft.preset === 'CUSTOM' && draft.from > draft.to ? [{ field: 'from', code: 'reversed' }] : []),
    });
    return null;
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Period />
    </QueryClientProvider>,
  );
  expect(current.draft).toEqual({ preset: 'CUSTOM', from: '2026-10-01', to: '2026-10-23' });
  act(() => {
    current.patchDraft({ preset: 'TODAY' });
    current.submit();
  });
  expect(navigations.at(-1)?.next).toEqual({ from: '2026-10-23', to: '2026-10-23' });
  expect(current.draft).toEqual({ preset: 'CUSTOM', from: '2026-10-23', to: '2026-10-23' });
  act(() => {
    current.patchDraft({ preset: 'CUSTOM', from: '2026-10-30', to: '2026-10-01' });
    current.submit();
  });
  expect(current.issues).toEqual([{ field: 'from', code: 'reversed' }]);
  expect(navigations).toHaveLength(1);
});

it('L22 페이지·크기 같은 보기 값만 바뀌면 고치던 필터 초안을 유지하고, 확정 때 현재 보기 값을 쓴다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1') });
  await flush();
  act(() => latest.patchDraft({ q: 'typing' }));
  act(() => latest.setSize(50));
  await flush();
  expect(latest.draft.q).toBe('typing');
  act(() => latest.submit());
  expect(navigations.at(-1)?.next).toEqual({ q: 'typing', size: 50 });
});

it('L23 현재 결과가 있는 상태의 재조회 실패는 refresh로 다시 읽는다', async () => {
  let fail = false;
  const fetchRows = vi.fn(async () => {
    if (fail) throw new RequestFailure({ kind: 'server-error', status: 500 });
    return page('1');
  });
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  fail = true;
  await act(async () => {
    await client.refetchQueries();
  });
  await flush();
  expect(latest.failure).toMatchObject({ kind: 'server-error' });
  fail = false;
  act(() => latest.refresh());
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(3);
  expect(latest.failure).toBeUndefined();
});

it('L24 목록 응답에 다른 필드가 함께 있으면 page로 그대로 노출한다', async () => {
  interface CountedPage extends ListPage<Row> {
    readonly counts: { readonly open: number };
  }
  const definition = makeDefinition();
  let current!: ReturnType<
    typeof useList<typeof definition.fields, Row, Error, readonly unknown[], ReturnType<typeof definition.resolve>, CountedPage>
  >;
  function Counted() {
    const [search] = useState(() => definition.validateSearch({}));
    current = useList({
      definition,
      urlSearch: search,
      navigate: () => undefined,
      query: () =>
        queryOptions({
          queryKey: ['counted'] as const,
          queryFn: async (): Promise<CountedPage> => ({ ...page('1'), counts: { open: 3 } }),
        }),
      rowId: (row) => row.id,
    });
    return null;
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Counted />
    </QueryClientProvider>,
  );
  await act(async () => {
    await vi.waitFor(() => expect(current.page?.counts.open).toBe(3));
  });
  expect(current.rows.map((row) => row.id)).toEqual(['1']);
});

it('L25 일괄 작업 실행 중 다시 run을 부르면 두 번째 작업은 실행하지 않는다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2') });
  await act(async () => {
    await vi.waitFor(() => expect(latest.status.kind).toBe('rows'));
  });
  act(() => latest.selection.toggleRow('1', true));
  const work = deferred<{ completedIds: readonly string[]; details: string }>();
  const first = vi.fn(() => work.promise);
  const second = vi.fn(async () => ({ completedIds: [], details: 'second' }));
  let again!: Promise<{ completedIds: readonly string[]; details: string } | undefined>;
  act(() => {
    void latest.selection.run(first);
    again = latest.selection.run(second);
  });
  await expect(again).resolves.toBeUndefined();
  expect(second).not.toHaveBeenCalled();
  await act(async () => work.resolve({ completedIds: ['1'], details: 'done' }));
  expect(first).toHaveBeenCalledTimes(1);
});

it('L26 같은 조건 재조회와 refresh는 진행 중인 요청에 합류한다(취소하고 다시 보내지 않는다)', async () => {
  const slow = deferred<ListPage<Row>>();
  const fetchRows = vi.fn().mockResolvedValueOnce(page('1')).mockReturnValueOnce(slow.promise).mockResolvedValue(page('1'));
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await act(async () => {
    await vi.waitFor(() => expect(latest.status.kind).toBe('rows'));
  });
  act(() => latest.refresh());
  act(() => latest.submit());
  act(() => latest.refresh());
  await act(async () => slow.resolve(page('1')));
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(2);
});

it('L31 부분 성공은 실제 완료 ID만 선택에서 빼고 0건 성공은 유지한다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2') });
  await flush();
  act(() => latest.selection.togglePage(true));
  await act(async () => {
    await latest.selection.run(async () => ({ completedIds: [] as string[] }));
  });
  expect(latest.selection.selectedIds).toEqual(['1', '2']);
  await act(async () => {
    await latest.selection.run(async () => ({ completedIds: ['1'] }));
  });
  expect(latest.selection.selectedIds).toEqual(['2']);
});
it('L32 실행 snapshot 밖 성공 ID를 반환하면 선택을 보존하고 오류로 처리한다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2') });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  await act(async () => {
    await expect(latest.selection.run(async () => ({ completedIds: ['2'] }))).rejects.toMatchObject({ kind: 'contract', resultUnknown: true });
  });
  expect(latest.selection.selectedIds).toEqual(['1']);
});

it('L33 성공 ID 없는 런타임 결과는 전체 성공으로 처리하지 않는다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1') });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  await act(async () => {
    // JavaScript 소비자의 잘못된 결과도 선택 삭제로 이어지지 않아야 한다.
    // @ts-expect-error 완료 ID는 공개 타입에서도 필수다.
    await expect(latest.selection.run(async () => ({ count: 0 }))).rejects.toMatchObject({ kind: 'contract', resultUnknown: true });
  });
  expect(latest.selection.selectedIds).toEqual(['1']);
});

it('L34 늦게 도착한 이전 조건 응답은 현재 결과·선택·상태를 덮지 않는다', async () => {
  const first = deferred<ListPage<Row>>();
  const fetchRows = vi.fn((search: unknown) => ((search as { page: number }).page === 1 ? first.promise : Promise.resolve(page('p2'))));
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  act(() => latest.goToPage(2));
  await flush();
  act(() => latest.selection.toggleRow('p2', true));
  await act(async () => first.resolve(page('late')));
  await flush();
  expect(latest.rows.map((row) => row.id)).toEqual(['p2']);
  expect(latest.isCurrent).toBe(true);
  expect(latest.status.kind).toBe('rows');
  expect(latest.selection.selectedIds).toEqual(['p2']);
});

/** 키워드·기간 필드를 가진 목록. 입력 중 키워드와 기간 선언을 검사한다. */
function KeywordHarness(props: { onSearch: (search: unknown) => void; delayed?: boolean; definitionPeriods?: boolean }) {
  const definition = props.definitionPeriods ? keywordPeriodDefinition : keywordDefinition;
  const [search, setSearch] = useState(() => definition.validateSearch({}));
  keywordLatest = useList({
    definition,
    urlSearch: search,
    navigate: (next) => {
      const apply = () => setSearch(definition.validateSearch(next as Record<string, unknown>));
      if (props.delayed) setTimeout(apply, 0);
      else apply();
    },
    query: (full) => ({
      queryKey: ['kw', full],
      queryFn: async () => {
        props.onSearch(full);
        return page('1');
      },
    }),
    rowId: (row) => row.id,
    periods: props.definitionPeriods ? undefined : [['from', 'to']],
  });
  return null;
}
const keywordDefinition = defineSearch({
  fields: {
    page: { schema: z.number().int().min(1), default: 1 },
    size: { schema: z.number().int(), default: 20 },
    words: { schema: z.array(z.object({ field: z.string(), value: z.string() })), default: [] },
    q: { schema: z.string(), default: '' },
    from: { schema: z.string(), default: undefined },
    to: { schema: z.string(), default: undefined },
  },
});
const keywordPeriodDefinition = defineSearch({ fields: keywordDefinition.fields, periods: [['from', 'to']] });
let keywordLatest!: ReturnType<typeof useList<(typeof keywordDefinition)['fields'], Row>>;
function mountKeywords(delayed = false, definitionPeriods = false) {
  const searches: unknown[] = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <KeywordHarness delayed={delayed} definitionPeriods={definitionPeriods} onSearch={(search) => searches.push(search)} />
    </QueryClientProvider>,
  );
  return searches;
}

it('L35 입력 중 키워드는 페이지 이동에는 남고 필터 교체에는 지워지며, 추가하지 않은 글자는 검색에서 제외한다', async () => {
  const searches = mountKeywords();
  await act(async () => {});
  act(() => keywordLatest.keywordInput('words', ['name', 'phone']).setChoice('phone'));
  act(() => keywordLatest.keywordInput('words', ['name', 'phone']).setText(' 010 '));
  act(() => keywordLatest.goToPage(2));
  expect(keywordLatest.keywordInput('words', ['name', 'phone'])).toMatchObject({ choice: 'phone', text: ' 010 ' });
  act(() => keywordLatest.patchDraft({ q: 'x' }));
  act(() => keywordLatest.submit());
  await act(async () => {});
  expect(searches.at(-1)).toMatchObject({ words: [], q: 'x', page: 1 });
  expect(keywordLatest.keywordInput('words', ['name', 'phone']).text).toBe(' 010 ');
  act(() => keywordLatest.keywordInput('words', ['name']).setText('typed'));
  act(() => keywordLatest.reset());
  expect(keywordLatest.keywordInput('words', ['name']).text).toBe('');
});

it.each([false, true])('L36 기간 선언은 UI 없이도 한쪽만·없는 날짜·역순인 기간만 기본값으로 돌리고 나머지 조건으로 검색한다 (검색 선언: %s)', async (definitionPeriods) => {
  const searches = mountKeywords(false, definitionPeriods);
  await act(async () => {});
  for (const [from, to] of [
    ['2026-01-02', undefined],
    ['2026-02-30', '2026-03-01'],
    ['2026-03-02', '2026-03-01'],
  ] as const) {
    act(() => keywordLatest.patchDraft({ from, to, q: from }));
    act(() => keywordLatest.submit());
    await act(async () => {});
    expect(searches.at(-1)).toMatchObject({ q: from, from: undefined, to: undefined });
    expect(keywordLatest.issues).toEqual([]);
    expect(keywordLatest.draft).toMatchObject({ q: from, from: undefined, to: undefined });
  }
  act(() => keywordLatest.patchDraft({ from: '2026-03-01', to: '2026-03-02' }));
  act(() => keywordLatest.submit());
  await act(async () => {});
  expect(searches.at(-1)).toMatchObject({ from: '2026-03-01', to: '2026-03-02' });
});

it('L37 선택 ID는 화면에 보이는 행 순서다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2', '3') });
  await flush();
  act(() => latest.selection.toggleRow('3', true));
  act(() => latest.selection.toggleRow('1', true));
  expect(latest.selection.selectedIds).toEqual(['1', '3']);
});

it('필수 필터는 직접 진입·검색·직접 submit에서도 빈 요청을 보내지 않고 조건을 채우면 조회한다', async () => {
  const base = makeDefinition();
  const definition = defineSearch({ fields: { ...base.fields, q: { ...base.fields.q, required: { message: '검색어를 입력해 주세요.' } } } });
  const fetchRows = vi.fn(async () => page('one'));
  mount({ definition, initial: {}, fetchRows });
  await flush();
  expect(fetchRows).not.toHaveBeenCalled();
  expect(latest.blockedReason).toBe('검색어를 입력해 주세요.');
  act(() => latest.submit());
  await flush();
  expect(fetchRows).not.toHaveBeenCalled();
  act(() => { latest.patchDraft({ q: 'ready' }); latest.submit(); });
  await flush();
  expect(fetchRows).toHaveBeenCalledWith(expect.objectContaining({ q: 'ready' }));
});
it('상위 초안을 바꾸면 하위와 그 후손 값이 즉시 정리된다', async () => {
  const childCheck = { parents: ['code'], options: () => queryOptions({ queryKey: ['child-options'], queryFn: async () => ['old'] }), allowed: (data: string[]) => data };
  const fetchRows = vi.fn(async () => page('one'));
  mount({ definition: makeDefinition({ childCheck }), initial: { code: 'A', child: 'old' }, fetchRows });
  await flush();
  act(() => latest.patchDraft({ code: 'B' }));
  expect(latest.draft.child).toBe('');
});

it('초안 키가 다른 codec에서도 하위만 정리하고 다른 입력은 보존한다', async () => {
  const definition = makeDefinition({ childCheck: { parents: ['code'], options: () => queryOptions({ queryKey: ['mapped-child'], queryFn: async () => ['old'] }), allowed: (data: string[]) => data } });
  let mapped!: ReturnType<typeof useList<Definition['fields'], Row, Error, readonly string[], { parent: string; childValue: string; note: string }>>;
  /** 확정 검색과 다른 이름을 쓰는 소비자의 연결을 재현한다. */
  function Mapped() {
    mapped = useList({ definition, urlSearch: { code: 'A', child: 'old' }, navigate: () => undefined,
      query: () => ({queryKey: ['mapped-rows'], queryFn: async () => page('one')}), rowId: (row: Row) => row.id,
      draft: { from: (value) => ({parent: value.code, childValue: value.child, note: value.q}), to: (draft) => ({code: draft.parent, child: draft.childValue, q: draft.note}) },
    });
    return null;
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><Mapped /></QueryClientProvider>);
  act(() => mapped.patchDraft({ note: 'keep me', parent: 'B' }));
  expect(mapped.draft).toEqual({parent:'B', childValue:'', note:'keep me'});
});

// 사용자 실행과 자동 재조회를 같은 URL에서 구별한다.
it('S1 같은 조건 검색은 응답까지 run·체크를 막고 실패 뒤 다시 허용한다', async () => {
  const pending = deferred<ListPage<Row>>();
  const fetchRows = vi.fn().mockResolvedValueOnce(page('1', '2')).mockReturnValueOnce(pending.promise);
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  act(() => latest.submit());
  expect(latest.rows.map(row => row.id)).toEqual(['1', '2']);
  expect(latest.isCurrent).toBe(false);
  act(() => latest.selection.togglePage(true));
  const run = vi.fn(async () => ({ completedIds: [] }));
  await act(async () => { await latest.selection.run(run); });
  expect(run).not.toHaveBeenCalled();
  await act(async () => pending.reject(Error('search failed')));
  await flush();
  expect(latest.isCurrent).toBe(true);
  expect(latest.failure).toEqual(Error('search failed'));
  act(() => latest.selection.toggleRow('1', true));
  await act(async () => { await latest.selection.run(run); });
  expect(run).toHaveBeenCalledWith(['1']);
});
it('S2 배경 재조회는 남은 행 선택을 유지하고 사라진 행만 뺀다', async () => {
  const pending = deferred<ListPage<Row>>();
  mount({ definition: makeDefinition(), initial: {}, fetchRows: vi.fn().mockResolvedValueOnce(page('1', '2')).mockReturnValueOnce(pending.promise) });
  await flush();
  act(() => latest.selection.togglePage(true));
  act(() => { void client.invalidateQueries(); });
  await flush();
  expect(latest.isCurrent).toBe(true);
  expect(latest.selection.selectedIds).toEqual(['1', '2']);
  await act(async () => pending.resolve(page('2')));
  await flush();
  expect(latest.selection.selectedIds).toEqual(['2']);
});
it('S2 같은 조건 검색 뒤 이전 run의 completedIds는 새 선택을 지우지 않는다', async () => {
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2') });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  const pending = deferred<{ completedIds: string[] }>();
  act(() => { void latest.selection.run(() => pending.promise); });
  act(() => latest.submit());
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  expect(latest.selection.selectedIds).toEqual(['1']);
  await act(async () => pending.resolve({ completedIds: ['1'] }));
  expect(latest.selection.selectedIds).toEqual(['1']);
});

it('S1 선택지 확인이 검색 URL을 복구한 뒤에도 응답을 받으면 잠금을 푼다', async () => {
  const fetchRows = vi.fn(async () => page('1'));
  mount({ definition: makeDefinition({ check: optionsCheck(async () => ['A']) }), initial: {}, fetchRows });
  await flush();
  act(() => latest.patchDraft({ code: 'gone' }));
  act(() => latest.submit());
  await flush();
  await flush();
  expect(latest.criteria.code).toBe('');
  expect(fetchRows).toHaveBeenCalled();
  expect(latest.isCurrent).toBe(true);
});

it('K1 필수 검색어는 추가 전에는 막히며 같은 이벤트의 추가·검색은 최신 칩을 요청한다', async () => {
  const definition = defineSearch({ fields: { ...keywordDefinition.fields, words: { ...keywordDefinition.fields.words, required: { message: '검색어 추가 필요' } } } });
  let current!: ReturnType<typeof useList<typeof definition.fields, Row>>;
  const fetch = vi.fn(async (_full: unknown) => page('1'));
  /** 칩을 직접 추가하는 소비자의 이벤트 연결을 재현한다. */
  function RequiredWords() {
    const [url, setUrl] = useState({});
    current = useList({ definition, urlSearch: url, navigate: setUrl, query: (full) => ({ queryKey: ['required-words', full], queryFn: () => fetch(full) }), rowId: (row) => row.id });
    return null;
  }
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><RequiredWords /></QueryClientProvider>);
  act(() => current.keywordInput('words', ['name']).setText('pending'));
  expect(current.blockedReason).toBe('검색어 추가 필요');
  act(() => current.submit());
  expect(fetch).not.toHaveBeenCalled();
  act(() => { current.keywordInput('words', ['name']).addMany(['a', 'b', 'a']); current.submit(); });
  await act(async () => {});
  expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ words: [{ field: 'name', value: 'a' }, { field: 'name', value: 'b' }] }));
});

it('K1 Router처럼 URL 반영이 늦어도 검색 뒤 입력 중 글자를 유지한다', async () => {
  const searches = mountKeywords(true);
  await act(async () => {});
  act(() => keywordLatest.keywordInput('words', ['name']).setText('pending'));
  act(() => { keywordLatest.patchDraft({ q: 'next' }); keywordLatest.submit(); });
  await waitFor(() => expect(searches.at(-1)).toMatchObject({ q: 'next' }));
  expect(keywordLatest.keywordInput('words', ['name']).text).toBe('pending');
});


it('bulk confirmation fixes both ids and choice, preserving failed rows after partial success', async () => {
  let binding!: ReturnType<typeof useBulkConfirmation<unknown, string>>;
  let changeValue!: (value: string) => void;
  const run = vi.fn(async (_ids: readonly string[], _value?: string) => ({ completedIds: ['1'] }));
  const check = vi.fn(() => undefined);
  function Bulk({ model }: { model: typeof latest }) {
    const [value, setValue] = useState('inactive');
    changeValue = setValue;
    binding = useBulkConfirmation({ model, run, refusalReason: check, choice: value });
    return null;
  }
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2'), renderResult: model => <Bulk model={model} /> });
  await flush();
  act(() => latest.selection.togglePage(true));
  act(() => binding.open());
  act(() => changeValue('active'));
  await act(async () => { await binding.confirm(); });
  expect(run).toHaveBeenCalledWith(['1', '2'], 'inactive');
  expect(check).toHaveBeenLastCalledWith(['1', '2'], 'inactive');
  expect(latest.selection.selectedIds).toEqual(['2']);
});

it('bulk confirmation hands onCompleted the ids it requested, the ids the run completed, and the run details', async () => {
  let binding!: ReturnType<typeof useBulkConfirmation<{ reason: string }, string>>;
  const run = vi.fn(async (_ids: readonly string[], _choice?: string) => ({ completedIds: ['1'], details: { reason: 'locked row' } }));
  const onCompleted = vi.fn();
  function Bulk({ model }: { model: typeof latest }) {
    binding = useBulkConfirmation({ model, run, choice: 'inactive', onCompleted });
    return null;
  }
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2'), renderResult: model => <Bulk model={model} /> });
  await flush();
  act(() => latest.selection.togglePage(true));
  act(() => binding.open());
  await act(async () => { await binding.confirm(); });
  // 요청 건수는 업무가 따로 싣지 않아도 확인창에 고정한 행에서 온다.
  expect(onCompleted).toHaveBeenCalledWith({ requestedIds: ['1', '2'], completedIds: ['1'], details: { reason: 'locked row' } });
});

it('bulk confirmation rejects changed selection before running a captured choice', async () => {
  let binding!: ReturnType<typeof useBulkConfirmation<unknown, string>>;
  const run = vi.fn(async () => ({ completedIds: ['1'] }));
  function Bulk({ model }: { model: typeof latest }) {
    binding = useBulkConfirmation({ model, run, choice: 'inactive' });
    return null;
  }
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2'), renderResult: model => <Bulk model={model} /> });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  act(() => binding.open());
  act(() => latest.selection.toggleRow('2', true));
  await act(async () => { await binding.confirm(); });
  expect(run).not.toHaveBeenCalled();
  expect(binding.pending).toBeUndefined();
});


it.each([false, true])('검색 선언 기간은 codec의 검색 키로 복구하고 직접 입력을 보존한다 (초안 기간 우선: %s)', async (override) => {
  const definition = defineSearch({
    fields: {
      from: { schema: z.string(), default: '2026-01-01' },
      to: { schema: z.string(), default: '2026-01-31' },
      q: { schema: z.string(), default: '' },
    },
    periods: [['from', 'to']],
  });
  type Draft = { range: { start: string; end: string }; text: string; local: string };
  let current!: ReturnType<typeof useList<typeof definition.fields, Row, Error, readonly unknown[], Draft>>;
  const navigate = vi.fn();
  const validateDraft = vi.fn(() => []);
  function Period() {
    current = useList({
      definition,
      urlSearch: { from: '2026-03-01', to: '2026-03-31' },
      navigate,
      query: (full) => ({ queryKey: ['period-codec', full], queryFn: async () => page('1') }),
      rowId: (row) => row.id,
      draft: {
        from: (full): Draft => ({ range: { start: full.from, end: full.to }, text: full.q, local: '' }),
        to: (draft) => ({ from: draft.range.start, to: draft.range.end, q: draft.text.trim() }),
      },
      // 빈 배열도 명시한 초안 기간이다. definition의 검색 키를 다시 적용하지 않는다.
      periods: override ? [] : undefined,
      validateDraft,
    });
    return null;
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><Period /></QueryClientProvider>);
  act(() => {
    current.patchDraft({ range: { start: '2026-04-01', end: '' }, text: '  keep  ', local: 'unsaved' });
    current.submit();
  });
  const range = override ? { start: '2026-04-01', end: '' } : { start: '2026-01-01', end: '2026-01-31' };
  expect(current.draft).toEqual({ range, text: '  keep  ', local: 'unsaved' });
  expect(validateDraft).toHaveBeenLastCalledWith(current.draft);
  expect(navigate).toHaveBeenLastCalledWith(override ? { from: '2026-04-01', to: '', q: 'keep' } : { q: 'keep' }, { replace: false });
  await act(async () => {});
});


it('L 결과 불확실 쓰기는 직접 재실행·선택 변경을 막고 재조회 성공 뒤 새 선택만 허용한다', async () => {
  const fetchRows = vi.fn(async () => page('1', '2'));
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  const failure = new RequestFailure({ kind: 'contract', resultUnknown: true });
  const action = vi.fn(async () => { throw failure; });
  await act(async () => { await expect(latest.selection.run(action)).rejects.toBe(failure); });
  await act(async () => { await expect(latest.selection.run(action)).rejects.toBe(failure); });
  expect(action).toHaveBeenCalledTimes(1);
  act(() => latest.selection.toggleRow('2', true));
  expect(latest.selection.selectedIds).toEqual(['1']);
  expect(latest.selection.canSelect('1')).toBe(false);
  fetchRows.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { expect(await latest.selection.recover()).toBe(false); });
  expect(latest.selection.failure).toBe(failure);
  await act(async () => { expect(await latest.selection.recover()).toBe(true); });
  expect(latest.selection.failure).toBeUndefined();
  expect(latest.selection.selectedIds).toEqual([]);
  // 다시 받은 행이 화면에 반영된 뒤 고른다(사용자는 갱신된 화면을 보고 누른다).
  await waitFor(() => expect(latest.selection.canSelect('2')).toBe(true));
  act(() => latest.selection.toggleRow('2', true));
  const next = vi.fn(async (ids: readonly string[]) => ({ completedIds: ids }));
  await act(async () => { await latest.selection.run(next); });
  expect(next).toHaveBeenCalledWith(['2']);
});


it.each([
  ['success', false], ['failure', false], ['success', true], ['failure', true],
] as const)('L 이전 조회의 복구 %s는 이동(왕복=%s) 뒤 잠금을 풀지 않는다', async (outcome, roundTrip) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['recovery', 'B'], page('1'));
  const oldRecovery = deferred<ListPage<Row>>();
  const nextQuery = deferred<ListPage<Row>>();
  let aCalls = 0;
  let bCalls = 0;
  const definition = defineSearch({ fields: { q: { schema: z.string(), default: 'A' } } });
  const { result } = renderHook(() => {
    const [url, move] = useState({ q: 'A' });
    return { move, list: useList({
      definition, urlSearch: url, navigate: (next) => move({ q: String(next.q ?? 'A') }),
      query: ({ q }) => ({ queryKey: ['recovery', q], queryFn: () => q === 'A'
        ? (++aCalls === 2 ? oldRecovery.promise : Promise.resolve(page('1')))
        : (++bCalls === 1 ? nextQuery.promise : Promise.resolve(page('1'))), staleTime: 0 }),
      rowId: (row: Row) => row.id,
    }) };
  }, { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> });
  await waitFor(() => expect(result.current.list.isCurrent).toBe(true));
  act(() => result.current.list.selection.toggleRow('1', true));
  const failure = new RequestFailure({ kind: 'contract', resultUnknown: true });
  await act(async () => { await expect(result.current.list.selection.run(async () => { throw failure; })).rejects.toBe(failure); });
  let recovery!: Promise<boolean>;
  act(() => { recovery = result.current.list.selection.recover(); });
  await waitFor(() => expect(aCalls).toBe(2));
  act(() => result.current.move({ q: 'B' }));
  await waitFor(() => expect(bCalls).toBe(1));
  if (roundTrip) act(() => result.current.move({ q: 'A' }));
  await act(async () => {
    if (outcome === 'success') oldRecovery.resolve(page('1'));
    else oldRecovery.reject(new Error('recovery failed'));
    expect(await recovery).toBe(false);
  });
  expect(result.current.list.selection.failure).toBe(failure);
  if (!roundTrip) expect(queryClient.getQueryState(['recovery', 'B'])?.fetchStatus).toBe('fetching');
  await act(async () => { nextQuery.reject(new Error('new query failed')); });
  // 이동이 끝난 현재 문맥에서 새로 성공한 복구만 재개한다.
  await act(async () => { expect(await result.current.list.selection.recover()).toBe(true); });
  expect(result.current.list.selection.failure).toBeUndefined();
  expect(result.current.list.selection.selectedIds).toEqual([]);
  queryClient.clear();
});

it('bulk confirmation reports refusals as values: an empty selection is unavailable (not locked) and refused on open; dismiss clears the refusal and an open confirmation', async () => {
  let binding!: ReturnType<typeof useBulkConfirmation<unknown, string>>;
  const run = vi.fn(async (ids: readonly string[]) => ({ completedIds: ids }));
  const check = vi.fn<(ids: readonly string[]) => string | undefined>(() => 'blocked by business');
  function Bulk({ model }: { model: typeof latest }) {
    binding = useBulkConfirmation({ model, run, refusalReason: check });
    return null;
  }
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2'), renderResult: model => <Bulk model={model} /> });
  await flush();
  // 고른 행이 없는 것은 잠금이 아니라 거절될 이유다. 잠글지 알릴지는 UI가 고른다.
  expect(binding.locked).toBe(false);
  expect(binding.unavailable).toBe('no-selection');
  act(() => binding.open());
  expect(binding.refusal).toEqual({ reason: 'no-selection' });
  expect(binding.failure).toBeUndefined();
  expect(binding.pending).toBeUndefined();
  expect(check).not.toHaveBeenCalled();
  act(() => binding.dismiss());
  expect(binding.refusal).toBeUndefined();

  // 실행 직전의 업무 거절을 확인(dismiss)하면 열려 있던 확인도 닫힌다.
  check.mockReturnValueOnce(undefined);
  act(() => latest.selection.toggleRow('1', true));
  expect(binding.unavailable).toBeUndefined();
  act(() => binding.open());
  expect(binding.pending?.ids).toEqual(['1']);
  await act(async () => { await binding.confirm(); });
  expect(binding.refusal).toEqual({ reason: 'refused', message: 'blocked by business' });
  expect(binding.failure).toBeUndefined();
  act(() => binding.dismiss());
  expect(binding.refusal).toBeUndefined();
  expect(binding.pending).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

it('bulk confirmation keeps an execution failure apart from refusals', async () => {
  let binding!: ReturnType<typeof useBulkConfirmation<unknown, string>>;
  const failure = new Error('server down');
  function Bulk({ model }: { model: typeof latest }) {
    binding = useBulkConfirmation({ model, run: async () => { throw failure; } });
    return null;
  }
  mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1'), renderResult: model => <Bulk model={model} /> });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  act(() => binding.open());
  await act(async () => { await binding.confirm(); });
  expect(binding.failure).toBe(failure);
  expect(binding.refusal).toBeUndefined();
});

it('실행 수명을 연결하지 않은 앱: 일괄 작업 중 부품이 내려가도 실패는 호출자에게 그대로 던져진다', async () => {
  const view = mount({ definition: makeDefinition(), initial: {}, fetchRows: async () => page('1', '2') });
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  const failure = new RequestFailure({ kind: 'server-error' });
  let reject!: (reason: unknown) => void;
  const running = latest.selection.run(() => new Promise<{ completedIds: string[] }>((_, fail) => { reject = fail; }));
  view.unmount();
  reject(failure);
  await expect(running).rejects.toBe(failure);
});

it('선택 실행에 넘긴 작업 설명은 방문이 바뀐 뒤 끝난 실패의 알림에 실린다', async () => {
  const reports: unknown[] = [];
  const lifetime = createLifetime({ onFailure: (_failure, report) => { reports.push(report); return 'local'; } });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  render(
    <QueryClientProvider client={client}>
      <LifetimeProvider lifetime={lifetime}>
        <Harness definition={makeDefinition()} initial={{}} fetchRows={async () => page('1', '2')} />
      </LifetimeProvider>
    </QueryClientProvider>,
  );
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  const action = { label: '사용상태 변경' };
  let reject!: (reason: unknown) => void;
  let running!: Promise<unknown>;
  act(() => {
    running = latest.selection.run(() => new Promise<{ completedIds: string[] }>((_, fail) => { reject = fail; }), action);
  });
  act(() => lifetime.leave());
  await act(async () => {
    reject(new RequestFailure({ kind: 'server-error' }));
    await running.catch(() => undefined);
  });
  expect(reports).toEqual([{ place: 'action', here: false, action }]);
});

it('결과 불명 뒤에는 그 뒤에 서버에서 받은 행만 고를 수 있다: 방문이 바뀌면 실패 안내는 지워지고, 스스로 다시 받아 답이 온 뒤에 풀린다', async () => {
  const lifetime = createLifetime();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  let release: (() => void) | undefined;
  const fetchRows = vi.fn(async () => page('1', '2'));
  render(
    <QueryClientProvider client={client}>
      <LifetimeProvider lifetime={lifetime}>
        <Harness definition={makeDefinition()} initial={{}} fetchRows={fetchRows} />
      </LifetimeProvider>
    </QueryClientProvider>,
  );
  await flush();
  act(() => latest.selection.toggleRow('1', true));
  const failure = new RequestFailure({ kind: 'contract', resultUnknown: true });
  await act(async () => { await expect(latest.selection.run(async () => { throw failure; })).rejects.toBe(failure); });
  expect(latest.selection.failure).toBe(failure);
  expect(fetchRows).toHaveBeenCalledTimes(1);
  fetchRows.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(page('1', '2')); }));
  act(() => lifetime.leave());
  expect(latest.selection.failure).toBeUndefined();
  await waitFor(() => expect(fetchRows).toHaveBeenCalledTimes(2));
  // 서버가 답하기 전: 받아 둔 행은 고를 수 없다.
  act(() => latest.selection.toggleRow('2', true));
  expect(latest.selection.selectedIds).not.toContain('2');
  await act(async () => { release?.(); });
  await flush();
  act(() => latest.selection.toggleRow('2', true));
  expect(latest.selection.selectedIds).toContain('2');
});

/** 조회 기록을 남긴 채 화면만 새로 연다(다른 화면에 갔다 돌아옴). */
async function reopen(fetchRows: () => Promise<ListPage<Row>>, staleTime = 0) {
  const definition = makeDefinition();
  const first = mount({ definition, initial: {}, fetchRows: async () => page('1', '2') });
  await flush();
  first.unmount();
  client.setDefaultOptions({ queries: { retry: false, staleTime } });
  const { queryKey, state } = client.getQueryCache().getAll()[0]!;
  client.setQueryData(queryKey, state.data, { updatedAt: Date.now() - 1_000 });
  render(
    <QueryClientProvider client={client}>
      <Harness definition={definition} initial={{}} fetchRows={fetchRows}
        renderResult={(model) => {
          const action = useBulkConfirmation({ model, run: async (ids) => ({ completedIds: ids }) });
          bulk = action;
          return null;
        }} />
    </QueryClientProvider>,
  );
}
let bulk!: ReturnType<typeof useBulkConfirmation>;
const pick = (id: string) => {
  act(() => latest.selection.toggleRow(id, true));
  return latest.selection.selectedIds.includes(id);
};

it('다시 연 목록의 받아 둔 행은 보이지만 최신 응답이 성공할 때까지 고를 수 없고, 실패해도 풀리지 않는다', async () => {
  const answers = [deferred<ListPage<Row>>(), deferred<ListPage<Row>>()];
  let sent = 0;
  const fetchRows = vi.fn(() => answers[sent++]!.promise);
  await reopen(fetchRows);
  await flush();
  expect(latest.rows.map((row) => row.id)).toEqual(['1', '2']);
  expect(latest.isCurrent).toBe(true);
  expect(latest.selection.canSelect('1')).toBe(false);
  expect(listViewBinding(latest).locked).toBe(true);
  expect(pick('1')).toBe(false);
  const failure = new RequestFailure({ kind: 'server-error', status: 500 });
  await act(async () => answers[0]!.reject(failure));
  await flush();
  expect(latest.status.kind).toBe('rows');
  expect(latest.failure).toBe(failure);
  expect(pick('1')).toBe(false);
  // 스스로 되풀이해 보내지 않고 사용자의 다시 시도를 기다린다.
  expect(fetchRows).toHaveBeenCalledTimes(1);
  act(() => latest.refresh());
  await flush();
  expect(pick('1')).toBe(false);
  await act(async () => answers[1]!.resolve(page('1', '3')));
  await flush();
  expect(latest.failure).toBeUndefined();
  expect(listViewBinding(latest).locked).toBe(false);
  expect(pick('1')).toBe(true);
  expect(fetchRows).toHaveBeenCalledTimes(2);
});

it('이미 최신 응답을 받은 화면은 배경 재조회 중이거나 실패해도 선택과 열린 확인창을 지킨다', async () => {
  const later = deferred<ListPage<Row>>();
  const fetchRows = vi.fn().mockResolvedValueOnce(page('1', '2')).mockReturnValueOnce(later.promise);
  await reopen(fetchRows);
  await flush();
  expect(pick('1')).toBe(true);
  act(() => bulk.open());
  expect(bulk.pending?.ids).toEqual(['1']);
  act(() => void client.invalidateQueries());
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(2);
  expect(latest.selection.canSelect('2')).toBe(true);
  expect(bulk.pending?.ids).toEqual(['1']);
  await act(async () => later.reject(new RequestFailure({ kind: 'server-error', status: 500 })));
  await flush();
  expect(latest.selection.selectedIds).toEqual(['1']);
  expect(latest.selection.canSelect('2')).toBe(true);
  expect(bulk.pending?.ids).toEqual(['1']);
});

it('받아 둔 응답이 아직 유효하면 다시 조회하지 않고 바로 고를 수 있으며, 보는 동안 유효 시간이 지나도 잠기지 않는다', async () => {
  const fetchRows = vi.fn(async () => page('1', '2'));
  await reopen(fetchRows, 1_300);
  await flush();
  expect(pick('1')).toBe(true);
  await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
  act(() => latest.patchDraft({ q: 'draft' }));
  expect(latest.selection.selectedIds).toEqual(['1']);
  expect(latest.selection.canSelect('2')).toBe(true);
  expect(fetchRows).not.toHaveBeenCalled();
});

it('다녀온 페이지로 돌아가도 받아 둔 행은 그 페이지의 새 응답 뒤에 고를 수 있다', async () => {
  const again = deferred<ListPage<Row>>();
  const fetchRows = vi.fn().mockResolvedValueOnce(page('1')).mockResolvedValueOnce(page('2')).mockReturnValueOnce(again.promise);
  mount({ definition: makeDefinition(), initial: {}, fetchRows });
  await flush();
  act(() => latest.goToPage(2));
  await flush();
  expect(pick('2')).toBe(true);
  await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
  act(() => latest.goToPage(1));
  await flush();
  expect(latest.rows.map((row) => row.id)).toEqual(['1']);
  expect(pick('1')).toBe(false);
  await act(async () => again.resolve(page('1')));
  await flush();
  expect(pick('1')).toBe(true);
  expect(fetchRows).toHaveBeenCalledTimes(3);
});

it.each(['실패한 채', '응답 전에'])('지난번 조회가 %s 떠났다 돌아와도 최신 조회는 한 번만 보낸다', async (left) => {
  const waiting = deferred<ListPage<Row>>();
  await reopen(async () => {
    if (left === '응답 전에') return waiting.promise;
    throw new RequestFailure({ kind: 'server-error', status: 500 });
  });
  await flush();
  cleanup();
  await flush();
  if (left === '응답 전에') await client.cancelQueries();
  const fetchRows = vi.fn(async (): Promise<ListPage<Row>> => { throw new RequestFailure({ kind: 'server-error', status: 500 }); });
  render(
    <QueryClientProvider client={client}><Harness definition={makeDefinition()} initial={{}} fetchRows={fetchRows} /></QueryClientProvider>,
  );
  await flush();
  expect(latest.status.kind).toBe('rows');
  expect(pick('1')).toBe(false);
  expect(fetchRows).toHaveBeenCalledTimes(1);
});

it('다시 연 목록의 조회가 실패한 뒤 화면을 떠나면 떠나는 화면이 스스로 다시 조회하지 않는다', async () => {
  const fetchRows = vi.fn(async (): Promise<ListPage<Row>> => { throw new RequestFailure({ kind: 'server-error', status: 500 }); });
  await reopen(fetchRows);
  await flush();
  cleanup();
  const lifetime = createLifetime({ queryClient: client });
  render(
    <QueryClientProvider client={client}>
      <LifetimeProvider lifetime={lifetime}><Harness definition={makeDefinition()} initial={{}} fetchRows={fetchRows} /></LifetimeProvider>
    </QueryClientProvider>,
  );
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(2);
  act(() => lifetime.leave());
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(2);
  expect(pick('1')).toBe(false);
  // 같은 목록이 이어 쓰이면 도착할 때 한 번 다시 받는다.
  act(() => lifetime.arrive());
  await flush();
  expect(fetchRows).toHaveBeenCalledTimes(3);
  expect(pick('1')).toBe(false);
});

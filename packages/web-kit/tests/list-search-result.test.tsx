// @vitest-environment jsdom
// 파일 책임: 같은 검색 아래 결과만 바뀌는 화면(useListSearch + useListResult)의 장면을 검사한다.
// 장면: 같은 조건(상태 PAID)으로 정상 목록을 보다가 삭제 목록으로 바꾼다. 검색 영역은 이어지고 결과는 새로 시작한다.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { afterEach, expect, it } from 'vitest';
import { FullPageProgressProvider, useFullPageProgressBinding } from '../src/full-page-progress';
import { connectSearch } from '../src/search/fields';
import { choices, definePolicy, listSearch, paging, sort, keywords, arrayKeywordCodec, type UrlSearch } from '../src/search';
import { ListDisplayScope, useListDetailsBinding, useListModel, useListResult, useListSearch, type ListPage, type ListSearch } from '../src/list/index';

interface Row {
  readonly id: string;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (failure: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const policy = definePolicy({
  keys: { page: 'page', pageSize: 'size', sort: 'sort', order: 'order' },
  paging: { sizes: [20], defaultSize: 20 },
  sortFirst: 'desc',
  keywords: { codec: arrayKeywordCodec, pending: 'exclude' },
  choices: { format: 'comma' },
  dateRange: { entry: 'paired', keys: { type: 'dateType', from: 'from', to: 'to', all: 'period' } },
});
const common = {
  q: keywords({ targets: ['no'] as const }),
  statuses: choices({ values: ['PAID', 'CANCELLED'] as const, multiple: true }),
  paging: paging(),
};
const normal = connectSearch(listSearch({ policy, fields: { ...common, sorting: sort({ values: ['createdAt'] as const, default: 'createdAt' }) } }));
const deleted = connectSearch(listSearch({ policy, fields: { ...common, sorting: sort({ values: ['createdAt', 'deletedAt'] as const, default: 'deletedAt' }) } }));

type Kind = 'normal' | 'deleted';
type Search = ListSearch<(typeof normal)['fields']>;
const requests: { kind: Kind; sort: unknown }[] = [];
const responses: Record<Kind, ReturnType<typeof deferred<ListPage<Row>>>[]> = { normal: [], deleted: [] };
let frame!: { search: Search; setKind: (kind: Kind) => void; details: { open: boolean; toggle: () => void } };
let result: Partial<Record<Kind, ReturnType<typeof useListResult<(typeof normal)['fields'], Row>>>> = {};
let overlay = false;

/** 검색 영역을 가진 틀: 결과 종류가 바뀌어도 남는다. 종류를 바꾸면 확정 조건 중 필터만 이어 간다(페이지·정렬은 그 목록 기본값). */
function Frame({ children }: { children: (kind: Kind, search: Search) => ReactNode }) {
  const [kind, setKindState] = useState<Kind>('normal');
  const [url, setUrl] = useState<UrlSearch>({ statuses: 'PAID' });
  const search = useListSearch({
    definition: (kind === 'normal' ? normal : deleted) as typeof normal,
    urlSearch: url,
    navigate: (next) => setUrl(next),
  });
  const binding = useListDetailsBinding(search, ['statuses']);
  frame = {
    search,
    details: { open: binding.open, toggle: binding.toggle },
    setKind: (next) => {
      const { page: _page, sort: _sort, order: _order, ...filters } = url;
      setUrl(filters);
      setKindState(next);
    },
  };
  return <>{children(kind, search)}</>;
}

function Result({ kind, search }: { kind: Kind; search: Search }) {
  const model = useListResult(search, {
    progress: 'page',
    query: (criteria) => ({
      queryKey: ['rows', kind, criteria],
      queryFn: () => {
        requests.push({ kind, sort: criteria.sort });
        const next = deferred<ListPage<Row>>();
        responses[kind].push(next);
        return next.promise;
      },
    }),
    rowId: (row) => row.id,
  });
  result = { [kind]: model };
  return null;
}

function Overlay({ children }: { children: ReactNode }) {
  const binding = useFullPageProgressBinding();
  overlay = binding.open;
  return <FullPageProgressProvider binding={binding}>{children}</FullPageProgressProvider>;
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Overlay>
        <Frame>{(kind, search) => <Result key={kind} kind={kind} search={search} />}</Frame>
      </Overlay>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  requests.length = 0;
  responses.normal = [];
  responses.deleted = [];
  result = {};
});

const rows = (...ids: string[]): ListPage<Row> => ({ rows: ids.map((id) => ({ id })), total: ids.length });

it('결과 종류를 바꾸면 검색 영역(펼침)은 이어지고, 확정 안 한 입력·이전 결과·선택은 새로 시작하며 화면 전체는 첫 진입 때만 덮는다', async () => {
  mount();
  // 첫 진입: 결과가 오기 전까지 화면 전체를 덮는다.
  await waitFor(() => expect(requests).toEqual([{ kind: 'normal', sort: 'createdAt' }]));
  expect(overlay).toBe(true);
  await act(async () => responses.normal[0]!.resolve(rows('7', '8')));
  await waitFor(() => expect(result.normal?.status.kind).toBe('rows'));
  expect(overlay).toBe(false);

  // 상세(PAID)는 조건이 있어 펼친 채 시작했다. 사용자가 접고, 행 7을 고르고, 검색어를 입력만 한다.
  expect(frame.details.open).toBe(true);
  act(() => frame.details.toggle());
  act(() => result.normal!.selection.toggleRow('7', true));
  expect(result.normal!.selection.selectedIds).toEqual(['7']);
  act(() => frame.search.patchDraft({ q: [{ target: 'no', value: '입력만' }] } as never));
  expect(frame.search.draft.q).toEqual([{ target: 'no', value: '입력만' }]);
  const resetVersion = frame.search.resetVersion;

  // 삭제 목록으로 바꾼다.
  act(() => frame.setKind('deleted'));
  await waitFor(() => expect(requests.at(-1)).toEqual({ kind: 'deleted', sort: 'deletedAt' }));
  // 결과 자리에서만 기다린다: 화면 전체를 덮지 않고, 정상 목록의 행을 삭제 결과로 보이지 않는다.
  expect(overlay).toBe(false);
  expect(result.deleted?.status.kind).toBe('pending');
  expect(result.deleted?.rows).toEqual([]);
  // 검색 영역: 펼침은 사용자가 접은 그대로, 초기화 번호도 그대로. 확정 안 한 입력은 새 목록의 확정 조건(검색어 없음, PAID)으로 돌아간다.
  expect(frame.details.open).toBe(false);
  expect(frame.search.resetVersion).toBe(resetVersion);
  expect(frame.search.draft.q).toEqual([]);
  expect(frame.search.draft.statuses).toEqual(['PAID']);

  // 같은 번호(7)의 행이 와도 이전 목록의 선택은 이어지지 않는다.
  await act(async () => responses.deleted[0]!.resolve(rows('7')));
  await waitFor(() => expect(result.deleted?.status.kind).toBe('rows'));
  expect(result.deleted!.selection.selectedIds).toEqual([]);
  expect(overlay).toBe(false);

  // 돌아가도 진입이 아니다(이전에 받은 정상 결과가 있으면 그것을 보이고, 없어도 덮지 않는다).
  act(() => frame.setKind('normal'));
  await waitFor(() => expect(result.normal).toBeDefined());
  expect(overlay).toBe(false);
  expect(screen.queryByRole('status')).toBeNull();
});

it('결과가 떨어져 있는 동안 같은 조건으로 검색하면 다시 붙은 결과는 받아 둔 행을 그 검색의 응답이 올 때까지 읽기용으로만 둔다', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Toggle({ children }: { children: (kind: Kind, search: Search) => ReactNode }) {
    const [attached, setAttached] = useState(true);
    (globalThis as { attach?: (on: boolean) => void }).attach = setAttached;
    return <Frame>{(kind, search) => (attached ? children(kind, search) : null)}</Frame>;
  }
  render(
    <QueryClientProvider client={client}>
      <Overlay>
        <Toggle>{(kind, search) => <Result key={kind} kind={kind} search={search} />}</Toggle>
      </Overlay>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(requests).toHaveLength(1));
  await act(async () => responses.normal[0]!.resolve(rows('1')));
  await waitFor(() => expect(result.normal?.status.kind).toBe('rows'));
  const attach = (globalThis as { attach?: (on: boolean) => void }).attach!;
  act(() => attach(false));
  act(() => frame.search.submit());
  act(() => attach(true));
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(result.normal?.rows).toEqual([{ id: '1' }]);
  expect(result.normal?.isCurrent).toBe(false);
  await act(async () => responses.normal.at(-1)!.resolve(rows('2')));
  await waitFor(() => expect(result.normal?.isCurrent).toBe(true));
  expect(result.normal?.rows).toEqual([{ id: '2' }]);
});

it('검색 응답 전에 결과 종류를 바꿔 조건이 달라지면 그 검색은 끝난 것으로 보고, 새 결과의 행을 고르고 실행할 수 있다', async () => {
  mount();
  await waitFor(() => expect(requests).toHaveLength(1));
  await act(async () => responses.normal[0]!.resolve(rows('1')));
  await waitFor(() => expect(result.normal?.status.kind).toBe('rows'));
  // 정렬을 바꾼 조건으로 검색하고, 응답이 오기 전에 삭제 목록으로 옮긴다(옮기면 정렬은 그 목록 기본값으로 빠진다).
  act(() => frame.search.setSort('createdAt', 'asc'));
  await waitFor(() => expect(requests).toHaveLength(2));
  await act(async () => responses.normal[1]!.resolve(rows('1')));
  act(() => frame.search.submit());
  await waitFor(() => expect(requests).toHaveLength(3));
  act(() => frame.setKind('deleted'));
  await waitFor(() => expect(requests.at(-1)?.kind).toBe('deleted'));
  await act(async () => responses.normal[2]!.resolve(rows('2')));
  await act(async () => responses.deleted.at(-1)!.resolve(rows('7')));
  await waitFor(() => expect(result.deleted?.isCurrent).toBe(true));
  act(() => result.deleted!.selection.toggleRow('7', true));
  expect(result.deleted!.selection.selectedIds).toEqual(['7']);
});

it('검색 상태만 있는 목록 안에 결과 부품을 두면 행·선택 없이 그리지 않고 바로 알린다', async () => {
  function SearchOnly() {
    const search = useListSearch({ definition: normal, urlSearch: {}, navigate: () => {} });
    useListModel(search as never);
    return null;
  }
  const client = new QueryClient();
  expect(() => render(<QueryClientProvider client={client}><SearchOnly /></QueryClientProvider>)).toThrow('search-only');
});

it('같은 검색 선언과 확정 조건이어도 대상이 바뀔 때만 작성 중인 값과 글자를 버린다', () => {
  const client = new QueryClient();
  let search!: Search;
  function Panel({ scope, page }: { scope: string; page: number }) {
    search = useListSearch({ definition: normal, draftScope: scope, urlSearch: { statuses: 'PAID', page }, navigate: () => {} });
    return null;
  }
  const panel = (scope: string, page: number) => (
    <QueryClientProvider client={client}><Panel scope={scope} page={page} /></QueryClientProvider>
  );
  const view = render(panel('a', 1));
  const input = () => search.keywordInput('q', ['no']);
  act(() => search.patchDraft({ statuses: ['CANCELLED'] }));
  act(() => input().setText('first'));
  const version = search.resetVersion;
  view.rerender(panel('a', 2));
  expect(input().text).toBe('first');
  expect(search.draft.statuses).toEqual(['CANCELLED']);
  view.rerender(panel('b', 2));
  expect(input().text).toBe('');
  expect(search.draft.statuses).toEqual(['PAID']);
  expect(search.resetVersion).toBe(version);
});

/** 탭마다 검색을 새로 여는 화면. 유지되는 부모가 표시 이력만 이어 준다. */
function Tab({ kind }: { kind: Kind }) {
  const [url, setUrl] = useState<UrlSearch>({});
  const search = useListSearch({ definition: (kind === 'normal' ? normal : deleted) as typeof normal, urlSearch: url, navigate: (next) => setUrl(next) });
  frame = { ...frame, search };
  return <Result kind={kind} search={search} />;
}

function mountTabs(scoped: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const at = (kind: Kind, area = 'a') => {
    const tab = <Tab key={kind} kind={kind} />;
    return (
      <QueryClientProvider client={client}>
        <Overlay>{scoped ? <ListDisplayScope key={area}>{tab}</ListDisplayScope> : tab}</Overlay>
      </QueryClientProvider>
    );
  };
  const view = render(at('normal'));
  return { go: (kind: Kind, area?: string) => view.rerender(at(kind, area)) };
}

it('표시 범위 안에서는 검색을 새로 여는 목록으로 바꿔도 첫 진입만 화면 전체를 덮고, 새 목록의 실패 뒤 다시 시도도 덮지 않는다', async () => {
  const tabs = mountTabs(true);
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(overlay).toBe(true);
  await act(async () => responses.normal[0]!.resolve(rows('1')));
  await waitFor(() => expect(overlay).toBe(false));
  act(() => frame.search.patchDraft({ statuses: ['PAID'] }));

  tabs.go('deleted');
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(overlay).toBe(false);
  // 검색은 이어지지 않는다. 이어지는 것은 표시 이력뿐이다.
  expect(frame.search.draft.statuses).toEqual([]);
  expect(result.deleted?.rows).toEqual([]);

  await act(async () => responses.deleted[0]!.reject(new Error('failed')));
  await waitFor(() => expect(result.deleted?.status.kind).toBe('failed'));
  const { status } = result.deleted!;
  if (status.kind !== 'failed') throw new Error('실패 상태가 아니다.');
  act(() => status.retry());
  await waitFor(() => expect(requests).toHaveLength(3));
  expect(result.deleted?.status.kind).toBe('pending');
  expect(overlay).toBe(false);
});

it('첫 목록이 표시되기 전에 옮기거나 표시 범위가 새로 열리면 화면 전체를 덮는다', async () => {
  const tabs = mountTabs(true);
  await waitFor(() => expect(requests).toHaveLength(1));
  tabs.go('deleted');
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(overlay).toBe(true);
  await act(async () => responses.deleted[0]!.resolve(rows('7')));
  await waitFor(() => expect(overlay).toBe(false));

  // 첫 정상 목록의 응답은 아직 오지 않았다. 새 범위는 앞 범위의 표시 이력을 이어받지 않는다.
  tabs.go('normal', 'b');
  await waitFor(() => expect(result.normal?.status.kind).toBe('pending'));
  expect(overlay).toBe(true);
  await act(async () => responses.normal[0]!.resolve(rows('1')));
  await waitFor(() => expect(overlay).toBe(false));
});

it('표시 범위를 쓰지 않으면 새로 연 목록마다 화면 전체를 덮는다', async () => {
  const tabs = mountTabs(false);
  await waitFor(() => expect(requests).toHaveLength(1));
  await act(async () => responses.normal[0]!.resolve(rows('1')));
  await waitFor(() => expect(overlay).toBe(false));
  tabs.go('deleted');
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(overlay).toBe(true);
});

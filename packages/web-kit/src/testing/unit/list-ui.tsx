// 파일 책임: list-ui 복사본의 공통 적합성 기준과 단언을 소유한다.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { afterEach, expect, it as baseIt, vi } from 'vitest';
import { z } from 'zod';
import { createLifetime, LifetimeProvider, type Lifetime } from '../../lifetime';
import { useListDownload, type DownloadTarget } from '../../list/list-download';
import type * as Contract0 from '../contracts/list-ui';
import { connectSearch, defineSearch, type SearchDefinition } from '../../search/fields';
import { arrayKeywordCodec, dateRange, definePolicy, listSearch, paging } from '../../search/list-search';
import { useList, type ListPage } from '../../list/use-list';
import { RequestFailure } from '../../failure';
import { conformanceTitle, type ConformanceTarget } from '../target.mjs';
import { dialogDefaultsWrapper, renderUnder, type DialogDefaultsParts } from '../copy-defaults';
type ListColumn<T> = Contract0.ListColumn<T>;
/** 소비처가 넘긴 실제 복사본으로 list-ui 보장 전체를 등록한다. */
export function checkListUiConformance({ List, useListField, ...copy }: { List: typeof Contract0.List; useListField: typeof Contract0.useListField } & DialogDefaultsParts, target: ConformanceTarget) {
  const render = renderUnder(dialogDefaultsWrapper(copy));
  const it = baseIt;
  const title = (id: string, label: string) => conformanceTitle(id, target, label);
// @vitest-environment jsdom
// 파일 책임: List 묶음 부품이 실제 useList와 함께 내는 화면·요청을 검사한다(키워드·기간·다중 선택·상세·일괄 작업·정렬·배치·다운로드).

interface Row {
  readonly id: string;
}
const keyword = z.object({ field: z.string(), value: z.string() });
const definition = defineSearch({
  fields: {
    page: { schema: z.number(), default: 1 },
    size: { schema: z.number(), default: 20 },
    sort: { schema: z.enum(['name', 'createdAt']), default: 'createdAt' },
    order: { schema: z.enum(['asc', 'desc']), default: 'desc' },
    keywords: { schema: z.array(keyword), default: [] },
    from: { schema: z.string(), default: undefined },
    to: { schema: z.string(), default: undefined },
    tags: { schema: z.array(z.string()), default: [] },
  },
  sortFirst: 'desc',
});
type Fields = (typeof definition)['fields'];

const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

type Model = ReturnType<typeof useList<Fields, Row>>;
let model!: Model;

/** 실제 useList와 URL 상태를 가진 소비 fixture. children이 배치를 정한다. */
/** 선택 칸(shadcn Select)을 열고 이름이 같은 선택지를 실제 포인터 순서(누름·뗌·클릭)로 고른다. */
async function chooseOption(trigger: HTMLElement, name: string) {
  await act(async () => fireEvent.click(trigger));
  const option = screen.getByRole('option', { name });
  await act(async () => {
    fireEvent.pointerDown(option, { pointerType: 'mouse' });
    fireEvent.mouseDown(option);
    fireEvent.pointerUp(option, { pointerType: 'mouse' });
    fireEvent.mouseUp(option);
    fireEvent.click(option);
  });
  // 고른 뒤 팝업이 닫힐 때까지 기다린다(닫히기 전 다시 누르면 닫기로 처리된다).
  await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
}

function mount(
  layout: (model: Model) => ReactNode,
  options: {
    fetch?: (search: unknown) => Promise<ListPage<Row>>;
    def?: SearchDefinition<Fields>;
    initial?: Record<string, unknown>;
    lifetime?: Lifetime;
    /** 앱 맨 위 DialogDefaults confirmation.canSendAgain(실패 뒤 같은 요청을 다시 보내도 되는가). */
    canSendAgain?: (failure: unknown) => boolean;
    messages?: Parameters<typeof List>[0]['messages'];
    renderFailure?: Parameters<typeof List>[0]['renderFailure'];
  } = {},
) {
  const fetch = vi.fn(options.fetch ?? (async () => ({ rows: [{ id: 'a' }, { id: 'b' }], total: 2 })));
  const def = options.def ?? definition;
  const navigations: unknown[] = [];
  function App() {
    const [url, setUrl] = useState(() => def.validateSearch(options.initial ?? {}));
    model = useList({
      definition: def,
      urlSearch: url,
      navigate: (next) => {
        navigations.push(next);
        setUrl(next);
      },
      query: (full) => ({ queryKey: ['items', full], queryFn: () => fetch(full) }),
      rowId: (row) => row.id,
      periods: [['from', 'to']],
    });
    return <List model={model} messages={options.messages} renderFailure={options.renderFailure}>{layout(model)}</List>;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const app = options.lifetime ? (
    <LifetimeProvider lifetime={options.lifetime}>
      <App />
    </LifetimeProvider>
  ) : <App />;
  render(
    <QueryClientProvider client={client}>
      {options.canSendAgain === undefined ? app : (
        <copy.DialogDefaults labels={copy.defaultDialogLabels} confirmation={{ canSendAgain: options.canSendAgain }}>
          {app}
        </copy.DialogDefaults>
      )}
    </QueryClientProvider>,
  );
  return { fetch, navigations };
}

const columns: readonly ListColumn<Row>[] = [
  { key: 'name', header: '이름', cell: (row) => row.id, sort: 'name' },
  { key: 'createdAt', header: '등록일', cell: () => '-', sort: 'createdAt' },
];

/** 위쪽 필터 배치. */
function topLayout() {
  return (
    <>
      <List.Filter>
        <List.Keywords name="keywords" label="키워드" choices={[{ value: 'name', label: '이름' }]} />
        <List.Period
          from="from"
          to="to"
          label="기간"
          timeZone="Asia/Seoul"
          now={() => new Date('2026-03-31T00:00:00Z')}
          presets={[{ label: '한 달', value: { unit: 'month', amount: -1 } }]}
        />
        <List.FilterActions />
      </List.Filter>
      <List.Total />
      <List.Result>
        <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
      </List.Result>
    </>
  );
}

const checked = (element: HTMLElement) => element.getAttribute('aria-checked') === 'true';

it(title('G091', '검색은 추가된 칩만 사용하고 Enter는 추가 후 검색하며 IME는 기다린다'), async () => {
  const { fetch } = mount(topLayout);
  await screen.findByText('a');
  const keyword = screen.getByRole('textbox', { name: '키워드' }) as HTMLInputElement;
  fireEvent.change(keyword, { target: { value: '  hello  ' } });
  const before = fetch.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(before + 1));
  expect(fetch.mock.lastCall?.[0]).toMatchObject({ keywords: [] });
  expect(keyword.value).toBe('  hello  ');
  fireEvent.keyDown(keyword, { key: 'Enter', isComposing: true });
  expect(screen.queryByRole('button', { name: 'hello 제거' })).toBeNull();
  expect(fetch.mock.calls.length).toBe(before + 1);
  fireEvent.keyDown(keyword, { key: 'Enter' });
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: [{ field: 'name', value: 'hello' }] })));
  expect(screen.getAllByRole('button', { name: 'hello 제거' })).toHaveLength(1);
  expect(keyword.value).toBe('');
  for (const text of ['hello', '']) {
    const count = fetch.mock.calls.length;
    fireEvent.change(keyword, { target: { value: text } });
    fireEvent.keyDown(keyword, { key: 'Enter' });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(count + 1));
    expect(screen.getAllByRole('button', { name: 'hello 제거' })).toHaveLength(1);
  }
  const count = fetch.mock.calls.length;
  fireEvent.change(keyword, { target: { value: 'button' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  expect(screen.getByRole('button', { name: 'button 제거' })).toBeTruthy();
  expect(fetch.mock.calls.length).toBe(count);
  fireEvent.click(screen.getByRole('button', { name: '초기화' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'hello 제거' })).toBeNull());
});

it(title('keyword-separators', '추가와 Enter는 세미콜론 조각을 trim·빈값 제거·중복 제거한 칩으로 만든다'), async () => {
  const { fetch } = mount(topLayout);
  await screen.findByText('a');
  const input = screen.getByRole('textbox', { name: '키워드' });
  const before = fetch.mock.calls.length;
  fireEvent.change(input, { target: { value: '홍길동; 김철수;;홍길동' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  expect(screen.getAllByRole('button', { name: '홍길동 제거' })).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: '김철수 제거' })).toHaveLength(1);
  expect(fetch.mock.calls.length).toBe(before);
  fireEvent.change(input, { target: { value: '; 김철수; 이영희; ;' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: [
    { field: 'name', value: '홍길동' }, { field: 'name', value: '김철수' }, { field: 'name', value: '이영희' },
  ] })));
});

it(title('list-empty-filtered', '0건은 조건이 없으면 empty, 거르는 조건이 걸려 있으면 noMatches 문구로 보인다'), async () => {
  mount(topLayout, { fetch: async () => ({ rows: [], total: 0 }) });
  expect(await screen.findByText('조회 결과가 없습니다.')).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: '키워드' }), { target: { value: '없는 이름' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  expect(await screen.findByText('검색 조건에 맞는 결과가 없습니다.')).toBeTruthy();
  expect(screen.queryByText('조회 결과가 없습니다.')).toBeNull();
});

it(title('G092', '반례: 키워드 UI를 숨겨도 추가하지 않은 글자는 검색에서 제외한다'), async () => {
  let show = true;
  let rerender!: () => void;
  function Toggle({ children }: { children: ReactNode }) {
    const [, setTick] = useState(0);
    rerender = () => setTick((tick) => tick + 1);
    return show ? children : null;
  }
  const { fetch } = mount(() => (
    <List.Filter>
      <Toggle>
        <List.Keywords name="keywords" label="키워드" choices={[{ value: 'name', label: '이름' }]} />
      </Toggle>
      <List.FilterActions />
    </List.Filter>
  ));
  fireEvent.change(screen.getByRole('textbox', { name: '키워드' }), { target: { value: 'kept' } });
  show = false;
  act(() => rerender());
  expect(screen.queryByRole('textbox', { name: '키워드' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: [] })));
});

it(title('G093', '반례: 기간 입력칸을 프로젝트 부품으로 바꿔도 맞지 않는 기간은 그 칸만 기본값으로 돌리고 검색한다'), async () => {
  /** 프로젝트가 만든 날짜 입력. 키트 Period를 쓰지 않는다. */
  function OwnDate({ name }: { name: string }) {
    const field = useListField<string | undefined>(name);
    return <input aria-label={`own-${name}`} value={field.value ?? ''} onChange={(event) => field.set(event.target.value)} />;
  }
  const { fetch } = mount(() => (
    <List.Filter>
      <OwnDate name="from" />
      <OwnDate name="to" />
      <List.FilterActions />
    </List.Filter>
  ));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  for (const [from, to] of [
    ['2026-03-31', '2026-03-01'],
    ['2026-03-31', ''],
  ]) {
    const before = fetch.mock.calls.length;
    fireEvent.change(screen.getByLabelText('own-from'), { target: { value: from } });
    fireEvent.change(screen.getByLabelText('own-to'), { target: { value: to } });
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(before + 1));
    expect(fetch.mock.lastCall?.[0]).toMatchObject({ from: undefined, to: undefined });
    expect(model.issues).toEqual([]);
    expect((screen.getByLabelText('own-from') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('own-to') as HTMLInputElement).value).toBe('');
  }
});

it(title('G094', '역순 기간은 기간만 비우고 나머지 조건으로 검색하며 달 단축은 월말을 보정한다'), async () => {
  const { fetch } = mount(topLayout);
  await screen.findByText('a');
  fireEvent.change(screen.getByRole('textbox', { name: '키워드' }), { target: { value: 'kept' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  fireEvent.change(screen.getByLabelText('기간 시작'), { target: { value: '2026-03-31' } });
  fireEvent.change(screen.getByLabelText('기간 종료'), { target: { value: '2026-03-01' } });
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: [{ field: 'name', value: 'kept' }] })));
  expect(fetch.mock.lastCall?.[0]).toMatchObject({ from: undefined, to: undefined });
  expect(screen.queryByRole('alert')).toBeNull();
  expect((screen.getByLabelText('기간 시작') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('기간 종료') as HTMLInputElement).value).toBe('');
  fireEvent.click(screen.getByRole('button', { name: '한 달' }));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-02-28', to: '2026-03-31' })));
});

it(title('G095', '정렬: 새 머리글은 선언한 첫 방향, 같은 머리글은 반전, 필터 제출은 정렬·크기를 유지하고 페이지만 1'), async () => {
  const { fetch } = mount(topLayout, { initial: { page: 3, size: 50 } });
  await screen.findByText('a');
  fireEvent.click(screen.getByRole('button', { name: /이름/ }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'name', order: 'desc', page: 1 })));
  fireEvent.click(screen.getByRole('button', { name: /이름/ }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'name', order: 'asc' })));
  expect(screen.getByRole('columnheader', { name: /이름/ }).getAttribute('aria-sort')).toBe('ascending');
  act(() => model.goToPage(2));
  fireEvent.change(screen.getByRole('textbox', { name: '키워드' }), { target: { value: 'x' } });
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'name', order: 'asc', size: 50, page: 1 })));
});

it(title('G096', '일괄 요청 실패는 확인창과 선택을 보존하고 부분 성공은 성공한 선택만 비운다'), async () => {
  const run = vi
    .fn<(ids: readonly string[]) => Promise<{ completedIds: readonly string[] }>>()
    .mockRejectedValueOnce(Error('rejected'))
    .mockResolvedValueOnce({ completedIds: ['a'] });
  mount(() => (
    <List.Result>
      <List.Actions>
        <List.BulkAction label="일괄 저장" run={run} />
      </List.Actions>
      <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
    </List.Result>
  ));
  await screen.findByText('a');
  fireEvent.click(screen.getByRole('checkbox', { name: '이 페이지 전체 선택' }));
  fireEvent.click(screen.getByRole('button', { name: '일괄 저장' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' }));
  await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByRole('alert')).toBeTruthy());
  expect(run).toHaveBeenLastCalledWith(['a', 'b']);
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getAllByRole('checkbox', { name: '행 선택' }).map(checked)).toEqual([false, true]);
});

it.each(['button', 'select'] as const)(
  title('bulk-result-notice', '같은 창에서 결과를 확인하고 방문을 벗어나면 안내를 닫는다 (%s)'),
  async (kind) => {
    const lifetime = createLifetime();
    const partial = { completedIds: ['a'], details: 'b를 처리하지 못했습니다.' };
    let deliverLate!: (result: typeof partial) => void;
    const late = new Promise<typeof partial>((resolve) => { deliverLate = resolve; });
    const run = vi.fn<() => Promise<{ completedIds: string[]; details?: string }>>()
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce({ completedIds: ['a', 'b'] })
      .mockReturnValueOnce(late);
    const onCompleted = vi.fn();
    const resultDialog = vi.fn(({ details }: { details?: string }) =>
      details === undefined ? undefined : { title: '일괄 결과', body: <p>{details}</p> }
    );
    const action = { label: '일괄 적용', run, onCompleted, resultDialog };
    mount(() => (
      <List.Result>
        {kind === 'button' ? (
          <List.BulkAction {...action} />
        ) : (
          <List.BulkSelectAction {...action} options={[{ value: 'off', label: '사용안함' }]} defaultChoice="off" />
        )}
        <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
      </List.Result>
    ), { lifetime });
    await screen.findByText('a');
    const start = screen.getByRole('button', { name: '일괄 적용' });
    async function submit() {
      const selectAll = screen.getByRole('checkbox', { name: '이 페이지 전체 선택' });
      if (!checked(selectAll)) fireEvent.click(selectAll);
      // 포인터로 실행 버튼을 눌러도 시작 직전 초점이 다른 곳에 있을 수 있다.
      selectAll.focus();
      fireEvent.click(start);
      const confirm = await screen.findByRole('alertdialog', { name: '일괄 적용' });
      await act(async () => {
        fireEvent.click(within(confirm).getByRole('button', { name: '확인' }));
      });
      return confirm;
    }

    const confirm = await submit();
    const result = await screen.findByRole('alertdialog', { name: '일괄 결과' });
    expect(screen.getAllByRole('alertdialog')).toEqual([confirm]);
    expect(result).toBe(confirm);
    expect(within(result).getByText(partial.details)).toBeTruthy();
    // 결과에는 확인창에 고정한 요청 행(requestedIds)이 함께 온다. 업무 run이 요청 건수를 따로 싣지 않는다.
    const delivered = { requestedIds: ['a', 'b'], ...partial };
    expect(onCompleted).toHaveBeenCalledWith(delivered);
    expect(resultDialog).toHaveBeenCalledWith(delivered);
    expect(run).toHaveBeenCalledWith(...(kind === 'button' ? [['a', 'b']] : [['a', 'b'], 'off']));
    const acknowledge = within(result).getByRole('button', { name: '확인' });
    expect(document.activeElement).toBe(acknowledge);
    expect(within(result).getAllByRole('button')).toEqual([acknowledge]);
    fireEvent.keyDown(acknowledge, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBe(result);
    fireEvent.click(acknowledge);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(start));
    expect(screen.getAllByRole('checkbox', { name: '행 선택' }).map(checked)).toEqual([false, true]);

    await submit();
    await screen.findByRole('alertdialog', { name: '일괄 결과' });
    act(() => { lifetime.leave(); lifetime.arrive(); });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    await submit();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(resultDialog).toHaveBeenCalledTimes(3);
    expect(onCompleted).toHaveBeenCalledTimes(3);

    await submit();
    expect(screen.getByRole('alertdialog', { name: '일괄 적용' })).toBeTruthy();
    act(() => { lifetime.leave(); lifetime.arrive(); });
    await act(async () => { deliverLate(partial); });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(resultDialog).toHaveBeenCalledTimes(3);
    expect(onCompleted).toHaveBeenCalledTimes(3);
  }
);

it(title('G097', '이전 조건 결과를 보이는 동안 총건수는 …, 선택·액션은 잠기고, 새 결과가 오면 풀린다'), async () => {
  let release!: () => void;
  const { fetch } = mount(
    () => (
      <>
        <List.Total />
        <List.Actions>
          <button type="button">쓰기</button>
        </List.Actions>
        <List.Result>
          <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
        </List.Result>
      </>
    ),
    {
      fetch: async (search) =>
        (search as { page: number }).page === 1
          ? { rows: [{ id: 'a' }], total: 120 }
          : new Promise((resolve) => (release = () => resolve({ rows: [{ id: 'z' }], total: 120 }))),
    },
  );
  await screen.findByText('a');
  expect(screen.getByText('120')).toBeTruthy();
  act(() => model.goToPage(2));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(screen.getByText('…')).toBeTruthy();
  expect((screen.getByRole('button', { name: '쓰기' }).closest('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
  expect(
    screen.getByRole('checkbox', { name: '행 선택' }).getAttribute('aria-disabled') ??
      screen.getByRole('checkbox', { name: '행 선택' }).hasAttribute('data-disabled'),
  ).toBeTruthy();
  await act(async () => release());
  await screen.findByText('z');
  expect((screen.getByRole('button', { name: '쓰기' }).closest('fieldset') as HTMLFieldSetElement).disabled).toBe(false);
});

it(title('G098', '제한 없음은 전체 체크로 보이고 일부 해제를 다음 요청에 반영한다'), async () => {
  const { fetch } = mount(() => (
    <List.Filter>
      <List.MultiSelect
        name="tags"
        label="태그"
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ]}
      />
      <List.FilterActions />
    </List.Filter>
  ));
  expect(checked(screen.getByRole('checkbox', { name: 'A' }))).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: 'A' }));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ tags: ['b'] })));
  // 남은 B를 해제하면 다시 전체로 검색한다.
  fireEvent.click(screen.getByRole('checkbox', { name: 'B' }));
  expect(checked(screen.getByRole('checkbox', { name: 'B' }))).toBe(true);
  expect(checked(screen.getByRole('checkbox', { name: 'A' }))).toBe(true);
  expect(model.draft.tags).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ tags: [] })));
});

it(title('G099', '키워드 대상이 늦게 도착해도 현재 선택지로 검색한다'), async () => {
  let setChoices!: (next: readonly { value: string; label: string }[]) => void;
  function LateKeywords() {
    const [choices, set] = useState<readonly { value: string; label: string }[]>([]);
    setChoices = set;
    return <List.Keywords name="keywords" label="늦은 대상" choices={choices} />;
  }
  const { fetch } = mount(() => (
    <List.Filter>
      <LateKeywords />
      <List.FilterActions />
    </List.Filter>
  ));
  act(() => setChoices([{ value: 'name', label: '이름' }]));
  fireEvent.change(screen.getByRole('textbox', { name: '늦은 대상' }), { target: { value: 'hello' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: [{ field: 'name', value: 'hello' }] })));
});

it(title('G100', '상세 기본 조건은 초기화 뒤에도 보이고 접어도 미확정 입력은 보존한다'), () => {
  const def = defineSearch({ fields: { q: { schema: z.string(), default: 'default' } } });
  function App() {
    const [url, setUrl] = useState(() => def.validateSearch({}));
    const list = useList({
      definition: def,
      urlSearch: url,
      navigate: (next) => setUrl(next),
      query: (full) => ({ queryKey: ['detail', full], queryFn: async () => ({ rows: [] as Row[], total: 0 }) }),
      rowId: (row) => row.id,
    });
    return (
      <List model={list}>
        <List.Filter>
          <List.FilterDetails names={['q']}>
            <List.Text name="q" label="상세 조건" />
          </List.FilterDetails>
          <List.FilterActions />
        </List.Filter>
      </List>
    );
  }
  const client = new QueryClient();
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
  const toggle = screen.getByRole('button', { name: '상세 검색' });
  // 기본값으로 걸린 값도 결과를 거르는 확정 조건이라 펼친 채 시작한다.
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.change(screen.getByRole('textbox', { name: '상세 조건' }), { target: { value: 'draft' } });
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  expect((screen.getByRole('textbox', { name: '상세 조건' }) as HTMLInputElement).value).toBe('draft');
  fireEvent.click(screen.getByRole('button', { name: '초기화' }));
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect((screen.getByRole('textbox', { name: '상세 조건' }) as HTMLInputElement).value).toBe('default');
});

it.each([
  [{}, 'false'],
  [{ dateType: 'updated' }, 'false'],
  [{ from: '2026-03-01', to: '2026-03-31' }, 'true'],
])(title('list-details-period', '기간 칸이 상세에 있으면 날짜가 없을 때 닫히고(기간 기준만 있어도) 날짜가 있으면 펼친 채 시작한다 %j'), (initial, expanded) => {
  const def = connectSearch(listSearch({
    policy: definePolicy({
      keys: { page: 'page', pageSize: 'size', sort: 'sort', order: 'order' }, paging: { sizes: [20], defaultSize: 20 }, sortFirst: 'desc',
      keywords: { codec: arrayKeywordCodec, pending: 'exclude' }, choices: { format: 'array' },
      dateRange: { entry: 'paired', keys: { type: 'dateType', from: 'from', to: 'to', all: 'period' } },
    }),
    fields: { period: dateRange({ types: ['created', 'updated'], defaultType: 'created' }), paging: paging() },
  }));
  function App() {
    const [url, setUrl] = useState(() => def.validateSearch(initial));
    const list = useList({
      definition: def,
      urlSearch: url,
      navigate: (next) => setUrl(next),
      query: (full) => ({ queryKey: ['detail-period', full], queryFn: async () => ({ rows: [] as Row[], total: 0 }) }),
      rowId: (row) => row.id,
    });
    return (
      <List model={list}>
        <List.Filter>
          <List.FilterDetails names={['period']}>
            <List.Period from="from" to="to" label="기간" />
          </List.FilterDetails>
          <List.FilterActions />
        </List.Filter>
      </List>
    );
  }
  const client = new QueryClient();
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe(expanded);
});

it(title('G101', '반례: 필터를 왼쪽으로 옮기는 배치만 바꿔도 조회·정렬·선택 연결 코드는 같다'), async () => {
  /** 같은 부품을 다른 순서·감싸기로 둔다. 상태 조립(useList)은 mount가 그대로 쓴다. */
  function leftLayout() {
    return (
      <div style={{ display: 'flex' }}>
        <aside>
          <List.Filter>
            <List.Keywords name="keywords" label="키워드" choices={[{ value: 'name', label: '이름' }]} />
            <List.FilterActions />
          </List.Filter>
        </aside>
        <main>
          <List.Result>
            <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
          </List.Result>
          <List.Total />
        </main>
      </div>
    );
  }
  for (const layout of [topLayout, leftLayout]) {
    const { fetch } = mount(layout);
    await screen.findByText('a');
    fireEvent.change(screen.getByRole('textbox', { name: '키워드' }), { target: { value: 'k' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: [{ field: 'name', value: 'k' }] })));
    await screen.findByText('a');
    fireEvent.click(screen.getByRole('button', { name: /이름/ }));
    await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'name' })));
    await screen.findByText('a');
    fireEvent.click(screen.getAllByRole('checkbox', { name: '행 선택' })[0]!);
    expect(model.selection.selectedIds).toEqual(['a']);
    cleanup();
  }
});

it(title('G102', '행이 많으면 보이는 행만 그린다'), async () => {
  const rows = Array.from({ length: 300 }, (_, index) => ({ id: `r${index}` }));
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  mount(
    () => (
      <List.Result>
        <List.Table columns={columns} rowId={(row) => row.id} />
      </List.Result>
    ),
    { fetch: async () => ({ rows, total: 300 }) },
  );
  await screen.findByText('r0');
  expect(screen.getAllByRole('row').length).toBeLessThan(100);
  vi.restoreAllMocks();
});

it(title('G103', '다운로드: 누른 순간의 확정 조건·선택을 고정하고, 입력만 한 필터는 쓰지 않으며, 진행 중 재실행·이전 결과 중 시작을 막는다'), async () => {
  const targets: DownloadTarget<unknown>[] = [];
  let finish!: () => void;
  function DownloadPart() {
    const control = useListDownload(model, {
      run: (target) => {
        targets.push(target);
        return new Promise<void>((resolve) => (finish = resolve));
      },
    });
    return <List.Download control={control} />;
  }
  mount(() => (
    <>
      <List.Filter>
        <List.Keywords name="keywords" label="키워드" choices={[{ value: 'name', label: '이름' }]} />
        <List.FilterActions />
      </List.Filter>
      <List.Actions>
        <DownloadPart />
      </List.Actions>
      <List.Result>
        <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
      </List.Result>
    </>
  ));
  await screen.findByText('a');
  fireEvent.change(screen.getByRole('textbox', { name: '키워드' }), { target: { value: 'typed-only' } });
  const kind = screen.getByRole('combobox', { name: '다운로드 종류' });
  const button = screen.getByRole('button', { name: '다운로드' }) as HTMLButtonElement;
  await chooseOption(kind, '선택 다운로드');
  expect(button.disabled).toBe(true);
  await chooseOption(kind, '전체 다운로드');
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(targets).toHaveLength(1));
  expect(targets[0]).toEqual({ kind: 'all', criteria: expect.objectContaining({ keywords: [] }) });
  expect(button.disabled).toBe(true);
  // 진행 중: 종류·버튼 잠금, 진행 표시는 버튼 안 글자 앞 스피너뿐이다(상태 영역·숨김 문구·버튼 옆 영역 없음, 버튼 이름 그대로).
  expect(kind.hasAttribute('disabled')).toBe(true);
  expect(button.querySelector('[data-icon="inline-start"]')).not.toBeNull();
  expect(button.textContent).toBe('다운로드');
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByRole('button', { name: '다운로드' })).toBe(button);
  await act(async () => finish());
  expect(button.querySelector('[data-icon="inline-start"]')).toBeNull();
  expect(kind.hasAttribute('disabled')).toBe(false);
  fireEvent.click(screen.getAllByRole('checkbox', { name: '행 선택' })[1]!);
  await chooseOption(kind, '선택 다운로드');
  fireEvent.click(button);
  fireEvent.click(screen.getAllByRole('checkbox', { name: '행 선택' })[0]!);
  await waitFor(() => expect(targets).toHaveLength(2));
  expect(targets[1]).toEqual({ kind: 'selected', ids: ['b'], criteria: expect.objectContaining({ keywords: [] }) });
  await act(async () => finish());
});

it(title('G104', '다운로드 실패는 control.state에 원인을 남기고 버튼 옆에는 표시하지 않으며 종류를 바꾸면 지운다'), async () => {
  let latest: { readonly kind: string } = { kind: 'idle' };
  function DownloadPart() {
    const control = useListDownload(model, { run: async () => Promise.reject(new Error('boom')) });
    latest = control.state;
    return <List.Download control={control} />;
  }
  mount(() => (
    <>
      <DownloadPart />
      <List.Result>
        <List.Table columns={columns} rowId={(row) => row.id} />
      </List.Result>
    </>
  ));
  await screen.findByText('a');
  await chooseOption(screen.getByRole('combobox', { name: '다운로드 종류' }), '전체 다운로드');
  fireEvent.click(screen.getByRole('button', { name: '다운로드' }));
  await waitFor(() => expect(latest.kind).toBe('failed'));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(document.body.textContent).not.toContain('다운로드하지 못했습니다');
  await chooseOption(screen.getByRole('combobox', { name: '다운로드 종류' }), '선택 다운로드');
  expect(latest.kind).not.toBe('failed');
});

it(title('G105', '필수 필터는 별표·aria와 안내를 연결하며 검색 버튼은 초점을 받을 수 있고 요청은 차단한다'), async () => {
  const def = defineSearch({
    fields: { ...definition.fields, from: { ...definition.fields.from, required: { message: '시작 날짜가 필요합니다.' } } },
  });
  const { fetch } = mount(
    () => (
      <List.Filter>
        <List.Text name="to" label="다른 조건" />
        <List.FilterDetails names={['from']}>
          <List.Text name="from" label="시작" />
        </List.FilterDetails>
        <List.FilterActions />
      </List.Filter>
    ),
    { def },
  );
  const search = screen.getByRole('button', { name: '검색' });
  expect(search.getAttribute('aria-disabled')).toBe('true');
  expect((search as HTMLButtonElement).disabled).toBe(false);
  search.focus();
  expect(document.activeElement).toBe(search);
  fireEvent.click(search);
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe('true');
  const input = screen.getByLabelText('시작 *');
  expect(input.getAttribute('aria-required')).toBe('true');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '상세 검색' }));
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe('false');
  fireEvent.change(screen.getByLabelText('다른 조건'), { target: { value: 'a' } });
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(search);
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '초기화' }));
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe('false');
  expect(fetch).not.toHaveBeenCalled();
});
it(title('list-search-lock', '같은 조건 검색은 체크·확인·작업·선택 다운로드를 응답까지 잠근다'), async () => {
  let release!: () => void;
  let count = 0;
  const run = vi.fn(async (_ids: readonly string[]) => ({ completedIds: [] }));
  const download = vi.fn(async () => undefined);
  /** 다운로드도 화면에 쓰는 동일 목록 모델을 읽는다. */
  function Downloads({ model }: { model: Model }) {
    const control = useListDownload(model, { run: download });
    return <button onClick={() => void control.start('selected')}>선택 받기</button>;
  }
  const { fetch } = mount(model => <>
    <List.Filter><List.FilterActions /></List.Filter>
    <List.Actions><List.BulkAction label="변경" run={run} /><button>쓰기</button></List.Actions>
    <Downloads model={model} />
    <output aria-label="선택 수">{model.selection.selectedIds.length}</output>
    <List.Result><List.Table columns={columns} rowId={row => row.id} selectionColumn /></List.Result>
  </>, { fetch: async () => ++count === 1 ? { rows: [{ id: 'a' }], total: 1 } : new Promise(resolve => { release = () => resolve({ rows: [{ id: 'a' }], total: 1 }); }) });
  await screen.findByText('a');
  const searchButton = screen.getByRole('button', { name: '검색' });
  fireEvent.click(screen.getByRole('checkbox', { name: '행 선택' }));
  fireEvent.click(screen.getByRole('button', { name: '변경', hidden: true }));
  const confirm = within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' });
  fireEvent.click(searchButton);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(screen.getByText('a')).toBeTruthy();
  expect((screen.getByRole('button', { name: '쓰기', hidden: true }).closest('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
  for (const name of ['행 선택', '이 페이지 전체 선택']) {
    const checkbox = screen.getByRole('checkbox', { name, hidden: true });
    expect(checkbox.getAttribute('aria-disabled') ?? checkbox.hasAttribute('data-disabled')).toBeTruthy();
    fireEvent.click(checkbox);
  }
  fireEvent.click(confirm);
  fireEvent.click(screen.getByRole('button', { name: '변경', hidden: true }));
  fireEvent.click(screen.getByRole('button', { name: '선택 받기', hidden: true }));
  await act(async () => { await model.selection.run(run); });
  expect(run).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.getByLabelText('선택 수').textContent).toBe('0');
  await act(async () => release());
  await waitFor(() => expect((screen.getByRole('button', { name: '쓰기', hidden: true }).closest('fieldset') as HTMLFieldSetElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('checkbox', { name: '행 선택' }));
  fireEvent.click(screen.getByRole('button', { name: '변경', hidden: true }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '확인' }));
  await waitFor(() => expect(run).toHaveBeenCalledWith(['a']));
});

it.each(['vertical', 'horizontal', 'dropdown', 'menu'] as const)(title('list-choice-prune', 'List.Choice %s는 트리 밖 저장값을 검색에서 뺀다'), async (appearance) => {
  const { fetch } = mount(() => <List.Filter>
    <List.Choice name="tags" label="분류" multiple appearance={appearance} nodes={[
      { value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' },
    ]} /><List.FilterActions />
  </List.Filter>, { initial: { tags: ['a', 'b', 'x'] } });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ tags: ['a', 'b'] })));
  if (appearance !== 'vertical' && appearance !== 'horizontal') fireEvent.click(screen.getByRole('button', { name: '분류' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Gamma' }));
  if (appearance !== 'vertical' && appearance !== 'horizontal') fireEvent.click(screen.getByRole('button', { name: '분류' }));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  // 모두 고르면 제한 없음(빈 선택)으로 검색한다(결정 0006: 필터의 모두 선택=빈 목록).
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ tags: [] })));
});

it.each(['vertical', 'dropdown'] as const)(title('list-choice-all', 'List.Choice 다중 선택은 비면 전체가 체크로 보이고 전체를 지워도 전체로 돌아온다 %s'), async (appearance) => {
  mount(() => <List.Filter>
    <List.Choice name="tags" label="분류" multiple allLabel="전체" appearance={appearance} nodes={[
      { label: '그룹', children: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] }, { value: 'c', label: 'Gamma' },
    ]} />
  </List.Filter>, { initial: { tags: [] } });
  if (appearance === 'dropdown') fireEvent.click(screen.getByRole('button', { name: '분류' }));
  const state = (name: string) => screen.getByRole('checkbox', { name }).getAttribute('aria-checked');
  // 비어 있으면 제한 없음이라 전체와 모든 선택지가 체크로 보인다.
  for (const name of ['전체', '그룹', 'Alpha', 'Beta', 'Gamma']) expect(await screen.findByRole('checkbox', { name })).toBeTruthy();
  for (const name of ['전체', '그룹', 'Alpha', 'Beta', 'Gamma']) expect(state(name)).toBe('true');
  // 하나를 끄면 나머지만 명시 선택이 되고 전체는 일부 선택이다.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }));
  await waitFor(() => expect(model.draft.tags).toEqual(['a', 'c']));
  expect(state('Beta')).toBe('false');
  expect(state('전체')).toBe('mixed');
  // 다시 모두 고르면 제한 없음(빈 선택)으로 돌아간다.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }));
  await waitFor(() => expect(model.draft.tags).toEqual([]));
  // 전체를 지워도 비어 있는 선택은 전체로 보인다. 아무것도 안 고른 상태는 없다.
  fireEvent.click(screen.getByRole('checkbox', { name: '전체' }));
  await waitFor(() => expect(model.draft.tags).toEqual([]));
  for (const name of ['전체', '그룹', 'Alpha', 'Beta', 'Gamma']) expect(state(name)).toBe('true');
  // 마지막 하위 항목을 해제하면 전체로 돌아간다.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Gamma' }));
  await waitFor(() => expect(model.draft.tags).toEqual(['a']));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Alpha' }));
  expect(model.draft.tags).toEqual([]);
  for (const name of ['전체', '그룹', 'Alpha', 'Beta', 'Gamma']) expect(state(name)).toBe('true');
});

it(title('list-check-label', '평면 다중 선택의 체크는 옆 글자를 눌러도 바뀐다'), async () => {
  mount(() => <List.Filter>
    <List.MultiSelect name="tags" label="태그" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />
  </List.Filter>, { initial: { tags: [] } });
  // 비어 있으면 제한 없음이라 모두 체크로 보인다. B 글자를 누르면 B만 꺼진다.
  expect(screen.getByRole('checkbox', { name: 'B' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByText('B'));
  await waitFor(() => expect(model.draft.tags).toEqual(['a']));
  expect(screen.getByRole('checkbox', { name: 'B' }).getAttribute('aria-checked')).toBe('false');
});
it(title('list-multiselect-required', '필수인 평면 다중 선택은 비면 미선택으로 보이고 모두 고르면 값을 접지 않는다(필수 List.Choice와 같다)'), async () => {
  const def = defineSearch({ fields: { ...definition.fields, tags: { ...definition.fields.tags, required: { message: '분류를 고르세요.' } } } });
  mount(() => <List.Filter>
    <List.MultiSelect name="tags" label="태그" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />
  </List.Filter>, { def, initial: { tags: [] } });
  expect(checked(screen.getByRole('checkbox', { name: 'A' }))).toBe(false);
  expect(checked(screen.getByRole('checkbox', { name: 'B' }))).toBe(false);
  fireEvent.click(screen.getByRole('checkbox', { name: 'A' }));
  await waitFor(() => expect(model.draft.tags).toEqual(['a']));
  fireEvent.click(screen.getByRole('checkbox', { name: 'B' }));
  await waitFor(() => expect(model.draft.tags).toEqual(['a', 'b']));
});

it(title('list-choice-status', '선택지 지연·실패에는 URL·초안을 보존하고 재시도 성공 뒤 검색에서 정리한다'), async () => {
  let resolve!: (values: string[]) => void;
  let reject!: (reason: Error) => void;
  const options = vi.fn(() => new Promise<string[]>((ok, fail) => { resolve = ok; reject = fail; }));
  const def = defineSearch({ fields: { ...definition.fields, tags: { ...definition.fields.tags, check: {
    options: () => ({ queryKey: ['delayed-tags'], queryFn: options, retry: false }),
    allowed: (values: string[]) => values,
    tree: (values: string[]) => values.map((value) => ({ value, label: value })),
  } } } });
  const { fetch } = mount(() => <List.Filter><List.Choice name="tags" label="분류" multiple /><List.FilterActions /></List.Filter>, { def, initial: { tags: ['a', 'x'] } });
  expect(model.draft.tags).toEqual(['a', 'x']);
  expect(fetch).not.toHaveBeenCalled();
  await waitFor(() => expect(options).toHaveBeenCalledTimes(1));
  await act(async () => reject(new Error('options')));
  await screen.findByRole('alert');
  expect(model.draft.tags).toEqual(['a', 'x']);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(options).toHaveBeenCalledTimes(2));
  await act(async () => resolve(['a', 'b']));
  await waitFor(() => expect(model.draft.tags).toEqual(['a']));
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ tags: ['a'] })));
});
it(title('list-choice-search', '서버 검색은 현재 결과에 없는 기존 선택을 검색 값에 유지한다'), async () => {
  const { fetch } = mount(() => <List.Filter><List.Choice name="tags" label="분류" multiple appearance="search" nodes={[{ value: 'a', label: 'Alpha' }]} search={async () => [{ value: 'b', label: 'Beta' }]} debounceMs={0} /><List.FilterActions /></List.Filter>, { initial: { tags: ['a', 'x'] } });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  // 화면 낭독기가 읽는 선택 요약에 결과 밖 값도 들어 있다. 요약을 어디에 어떤 모양(칸 옆 글자·칸 안 꼬리표)으로 보일지는 묻지 않는다.
  const announced = Array.from(document.querySelectorAll('[aria-live]')).map((node) => node.textContent ?? '').join(' ');
  expect(announced).toMatch(/Alpha/);
  expect(announced).toMatch(/\bx\b/);
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.lastCall?.[0]).toMatchObject({ tags: ['a', 'x'] });
});

// 2026-12-09: 접힌 상세 검색 안의 칸은 처음 펼칠 때 그린다(첫 진입에 상세 칸의 선택지 조회가 미리 나가지 않는다).
it(title('list-details-lazy', '접힌 상세 검색 안의 선택 칸은 처음 펼칠 때 그려 선택지를 조회하고, 접어도 그 칸을 유지하며, 주소에 값이 있으면 처음부터 그린다'), async () => {
  const options = vi.fn(async () => ['a', 'b']);
  const def = defineSearch({ fields: { ...definition.fields, tags: { ...definition.fields.tags, check: {
    options: () => ({ queryKey: ['lazy-tags'], queryFn: options }),
    allowed: (values: string[]) => values,
    tree: (values: string[]) => values.map((value) => ({ value, label: value })),
  } } } });
  const layout = () => <List.Filter>
    <List.FilterDetails names={['tags']}><List.Choice name="tags" label="상세 분류" multiple /></List.FilterDetails>
    <List.FilterActions />
  </List.Filter>;
  const { fetch } = mount(layout, { def });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  const toggle = screen.getByRole('button', { name: '상세 검색' });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  // 펼침 버튼이 가리키는 영역은 접혀 있어도 문서에 있다(aria-controls).
  expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeNull();
  expect(screen.queryAllByText('상세 분류')).toHaveLength(0);
  expect(options).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  await waitFor(() => expect(options).toHaveBeenCalledTimes(1));
  expect(screen.queryAllByText('상세 분류').length).toBeGreaterThan(0);
  // 접었다 다시 펴도 칸을 다시 만들지 않는다(다시 그렸다면 선택지를 또 조회한다).
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryAllByText('상세 분류').length).toBeGreaterThan(0);
  fireEvent.click(toggle);
  await act(async () => {});
  expect(options).toHaveBeenCalledTimes(1);
  cleanup();
  clients.forEach((client) => client.clear());
  // 주소에 값이 있으면 펼친 채 시작하고 주소 확인이 선택지를 받는다.
  options.mockClear();
  mount(layout, { def, initial: { tags: ['a'] } });
  expect(screen.getByRole('button', { name: '상세 검색' }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.queryAllByText('상세 분류').length).toBeGreaterThan(0);
  await waitFor(() => expect(options).toHaveBeenCalled());
});

// 2026-12-09 사용자 결정: 목록 검색에서 비어 있는(제한 없음) 여러 개 고르기 칸은 「전체」로 보인다.
it(title('list-choice-all-summary', '목록 다중 선택이 비어 제한 없음이면 요약은 allLabel이고, 일부만 고르면 고른 이름이다'), async () => {
  mount(() => <List.Filter>
    <List.Choice name="tags" label="분류" multiple allLabel="전체" appearance="dropdown" nodes={[
      { value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' },
    ]} />
  </List.Filter>, { initial: { tags: [] } });
  const trigger = screen.getByRole('button', { name: '분류' });
  expect(trigger.textContent).toBe('전체');
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Beta' }));
  await waitFor(() => expect(model.draft.tags).toEqual(['a']));
  expect(trigger.textContent).toBe('Alpha');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }));
  await waitFor(() => expect(model.draft.tags).toEqual([]));
  expect(trigger.textContent).toBe('전체');
});

it(title('bulk-failure-next', '일괄 실패 뒤: 결과 불명은 앱 판정보다 먼저 [목록 다시 조회], 앱 판정이 거절하면 실행 버튼 없이 [닫기]에 초점, 허용하면 다시 실행, 같은 문구는 한 번만'), async () => {
  const refused = new Error('refused');
  const network = new Error('network');
  const unknown = new RequestFailure({ kind: 'contract', resultUnknown: true });
  const run = vi.fn<(ids: readonly string[]) => Promise<{ completedIds: readonly string[] }>>()
    .mockRejectedValueOnce(refused)
    .mockRejectedValueOnce(network)
    .mockRejectedValueOnce(unknown);
  // 결과 불명도 "다시 보내면 안 됨"으로 답한다: 그래도 [목록 다시 조회]가 앞선다.
  const canSendAgain = vi.fn((failure: unknown) => failure === network);
  const same = '같은 안내 문구';
  mount(() => (
    <List.Result>
      <List.Actions>
        <List.BulkAction label="일괄 저장" run={run} />
      </List.Actions>
      <List.Table columns={columns} rowId={(row) => row.id} selectionColumn />
    </List.Result>
  ), {
    canSendAgain,
    messages: { resultUnknown: same },
    renderFailure: (failure) => (failure === unknown ? same : failure === refused ? '거절' : '끊김'),
  });
  await screen.findByText('a');
  fireEvent.click(screen.getByRole('checkbox', { name: '이 페이지 전체 선택' }));
  const start = screen.getByRole('button', { name: '일괄 저장' });
  fireEvent.click(start);
  let dialog = screen.getByRole('alertdialog');
  await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: '확인' })); });
  await within(dialog).findByText('거절');
  // 다시 보내도 같은 결과: 실행 버튼을 빼고 [닫기]만, 초점은 [닫기].
  const close = within(dialog).getByRole('button', { name: '닫기' });
  expect(within(dialog).getAllByRole('button')).toEqual([close]);
  await waitFor(() => expect(document.activeElement).toBe(close));
  fireEvent.click(close);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(run).toHaveBeenCalledTimes(1);

  fireEvent.click(start);
  dialog = screen.getByRole('alertdialog');
  await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: '확인' })); });
  await within(dialog).findByText('끊김');
  // 다시 보내 볼 수 있는 실패: 실행 버튼이 남는다.
  expect(within(dialog).getByRole('button', { name: '취소' })).toBeTruthy();
  await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: '확인' })); });
  expect(run).toHaveBeenCalledTimes(3);
  // 결과 불명: 앱 판정과 상관없이 [목록 다시 조회]만 실행할 수 있고, 같은 문구는 한 번만 보인다.
  await within(dialog).findByRole('button', { name: '목록 다시 조회' });
  expect(within(dialog).queryByRole('button', { name: '확인' })).toBeNull();
  expect(within(dialog).queryByRole('button', { name: '닫기' })).toBeNull();
  expect(within(dialog).getAllByText(same)).toHaveLength(1);
});

}

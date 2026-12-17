// @vitest-environment jsdom
// 파일 책임: 칸 종류 선언(listSearch)이 주소 복구·제출 정리·정책(키·표현·미추가 검색어)·route 순서를 한 선언에서 지키는지 검사한다.
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
  RouterProvider,
} from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { listFilterLayout } from '../src/search/filter-layout';
import { connectSearch } from '../src/search/fields';
import {
  arrayKeywordCodec,
  choices,
  dateRange,
  definePolicy,
  keywords,
  listSearch,
  paging,
  sort,
  type KeywordCodec,
} from '../src/search/list-search';
import { useList, type DraftIssue } from '../src/list/use-list';
import { createLifetime, LifetimeProvider, type Lifetime } from '../src/lifetime';

/** 시험용 문자열 표현: `field:value|field:value`. */
const pipeCodec: KeywordCodec = {
  parse: (raw) =>
    typeof raw === 'string'
      ? raw.split('|').flatMap((part) => {
          const at = part.indexOf(':');
          return at < 0 ? [] : [{ field: part.slice(0, at), value: part.slice(at + 1) }];
        })
      : undefined,
  format: (items) => items.map((item) => `${item.field}:${item.value}`).join('|'),
};
const policy = definePolicy({
  keys: { page: 'page', pageSize: 'pageSize', sort: 'sort', order: 'order' },
  paging: { sizes: [20, 50, 100], defaultSize: 100 },
  sortFirst: 'desc',
  keywords: { codec: pipeCodec, split: ';', pending: 'include' },
  choices: { format: 'comma', allToken: 'all' },
  dateRange: { entry: 'paired', keys: { type: 'dateType', from: 'startDate', to: 'endDate', all: 'period' } },
});
const declaration = listSearch({
  policy,
  fields: {
    search: keywords({ targets: ['name', 'code'] }),
    statuses: choices({ values: ['active', 'inactive'], multiple: true }),
    kind: choices({ values: ['a', 'b'] }),
    period: dateRange({ types: ['createdAt', 'updatedAt'], defaultType: 'createdAt' }),
    paging: paging({ sizes: [20, 50], defaultSize: 20 }),
    sorting: sort({ values: ['createdAt', 'name'], default: 'createdAt' }),
  },
});
const search = connectSearch(declaration);

afterEach(cleanup);

describe('listSearch 주소 읽기', () => {
  it('종류마다 주소 키를 만든다(기간·페이지·정렬은 정책 키)', () => {
    expect(Object.keys(search.fields).sort()).toEqual(
      ['dateType', 'endDate', 'kind', 'order', 'page', 'pageSize', 'period', 'search', 'sort', 'startDate', 'statuses'].sort(),
    );
    expect(search.view).toMatchObject({ page: 'page', size: 'pageSize', sort: 'sort', order: 'order' });
    expect(search.sortFirst).toBe('desc');
    expect(search.defaults).toMatchObject({ pageSize: 20, sort: 'createdAt', order: 'desc', dateType: 'createdAt', search: [], statuses: [] });
  });

  it('검색어는 허용 대상·빈 값이 아닌 항목만 남기고 표현은 정책 codec을 쓴다', () => {
    expect(search.read({ search: 'name: A |other:x|code:|nocolon|code:B' }).search).toEqual([
      { field: 'name', value: 'A' },
      { field: 'code', value: 'B' },
    ]);
    expect(search.canonical({ ...search.defaults, search: [{ field: 'name', value: 'A' }] })).toEqual({ search: 'name:A' });
  });

  it('다중 선택은 맞는 값만 남기고 all·전체 선택은 조건 없음, 단일 선택은 틀리면 기본값', () => {
    expect(search.read({ statuses: 'inactive,unknown' }).statuses).toEqual(['inactive']);
    expect(search.read({ statuses: 'all' }).statuses).toEqual([]);
    expect(search.read({ statuses: 'active,inactive' }).statuses).toEqual([]);
    expect(search.read({ kind: 'c' })).toEqual({});
    expect(search.read({ kind: 'b' })).toEqual({ kind: 'b' });
  });

  it('paired 기간은 한쪽만·역순·형식 오류면 두 날짜만 함께 지우고 기간 기준은 둔다', () => {
    for (const raw of [{ startDate: '2026-10-02' }, { startDate: '2026-10-02', endDate: '2026-10-01' }, { startDate: '2026-02-30', endDate: '2026-10-01' }])
      expect(search.read({ ...raw, dateType: 'updatedAt' })).toEqual({ dateType: 'updatedAt' });
    expect(search.read({ startDate: '2026-10-01', endDate: '2026-10-02' })).toEqual({ startDate: '2026-10-01', endDate: '2026-10-02' });
    expect(search.periods).toEqual([['startDate', 'endDate']]);
  });

  it('allow-open 정책은 주소의 한쪽 날짜를 두되 역순은 지운다', () => {
    const open = connectSearch(
      listSearch({ policy: { ...policy, dateRange: { ...policy.dateRange, entry: 'allow-open' } }, fields: { period: dateRange() } }),
    );
    expect(open.read({ startDate: '2026-10-02' })).toEqual({ startDate: '2026-10-02' });
    expect(open.read({ startDate: '2026-10-02', endDate: '2026-10-01' })).toEqual({});
    expect(Object.keys(open.fields)).toEqual(['startDate', 'endDate', 'period']);
  });

  describe('기간 선택', () => {
    const month = { value: { unit: 'month', amount: -1 } } as const;
    const withDefault = (today: string) =>
      connectSearch(
        listSearch({
          policy: { ...policy, dateRange: { ...policy.dateRange, today: () => today } },
          fields: { period: dateRange({ defaultPeriod: month }) },
        }),
      );
    const noDefault = connectSearch(listSearch({ policy, fields: { period: dateRange() } }));

    it('주소에 기간이 없으면 기본 기간을 그날의 오늘 기준으로 계산하고, 주소에는 쓰지 않는다', () => {
      const list = withDefault('2026-12-08');
      const full = list.resolve(list.read({}));
      expect(full).toMatchObject({ period: 'default', startDate: '2026-11-08', endDate: '2026-12-08' });
      expect(list.canonical(full)).toEqual({});
      expect(withDefault('2026-12-09').resolve({})).toMatchObject({ startDate: '2026-11-09', endDate: '2026-12-09' });
    });

    it('period=all은 전체이고 날짜가 없다. 주소에는 period=all로 돌아간다', () => {
      const list = withDefault('2026-12-08');
      const full = list.resolve(list.read({ period: 'all' }));
      expect(full).toMatchObject({ period: 'all', startDate: undefined, endDate: undefined });
      expect(list.canonical(full)).toEqual({ period: 'all' });
    });

    it('직접 고른 범위는 기본 기간과 같아도 날짜를 주소에 두어 다음 날에도 그대로다', () => {
      const list = withDefault('2026-12-08');
      const url = { startDate: '2026-11-08', endDate: '2026-12-08' };
      const full = list.resolve(list.read(url));
      expect(full.period).toBe('range');
      expect(list.canonical(full)).toEqual(url);
      expect(withDefault('2026-12-09').resolve(withDefault('2026-12-09').read(url))).toMatchObject(url);
    });

    it('전체와 날짜가 함께 오거나 알 수 없는 값이면 기간 묶음을 함께 기본으로 돌린다', () => {
      const list = withDefault('2026-12-08');
      expect(list.read({ period: 'all', startDate: '2026-11-08', endDate: '2026-12-08', stray: 1 })).toEqual({});
      expect(list.read({ period: 'never' })).toEqual({});
      expect(list.canonical(list.resolve(list.read({ period: 'all', startDate: '2026-11-08', endDate: '2026-12-08' })))).toEqual({});
    });

    it('기본 기간이 없는 목록은 전체가 기본이라 period=all도 주소를 비운다', () => {
      const full = noDefault.resolve(noDefault.read({ period: 'all' }));
      expect(full).toMatchObject({ startDate: undefined, endDate: undefined });
      expect(noDefault.canonical(full)).toEqual({});
      expect(noDefault.resolve({})).toMatchObject({ period: 'default', startDate: undefined });
    });
  });

  it('보기 수는 선택지 밖이면 기본값, 인자가 없으면 정책 보기 수', () => {
    expect(search.read({ pageSize: 13 })).toEqual({});
    expect(search.read({ pageSize: 50, page: 2 })).toEqual({ pageSize: 50, page: 2 });
    const common = connectSearch(listSearch({ policy, fields: { paging: paging() } }));
    expect(common.defaults.pageSize).toBe(100);
    expect(common.read({ pageSize: 50 })).toEqual({ pageSize: 50 });
  });

  it('주소 키가 겹치거나 기본값이 선택지 밖이면 선언할 때 오류', () => {
    expect(() => listSearch({ policy, fields: { a: dateRange(), b: dateRange() } })).toThrow(/duplicate search key "startDate"/);
    expect(() => paging({ sizes: [20], defaultSize: 30 as 20 })).toThrow();
    expect(() => dateRange({ types: ['a'], defaultType: 'b' as 'a' })).toThrow();
    expect(() => definePolicy({ ...policy, paging: { sizes: [20], defaultSize: 30 } })).toThrow();
  });

  it('기간 둘은 키를 바꿔 각자 정리한다', () => {
    const two = connectSearch(
      listSearch({
        policy,
        fields: { booked: dateRange(), visited: dateRange({ keys: { from: 'visitFrom', to: 'visitTo', all: 'visitPeriod' } }) },
      }),
    );
    expect(two.read({ startDate: '2026-01-02', endDate: '2026-01-01', visitFrom: '2026-01-01', visitTo: '2026-01-02' })).toEqual({
      visitFrom: '2026-01-01',
      visitTo: '2026-01-02',
    });
    expect(two.meta['visited']).toEqual({ kind: 'dateRange', keys: { type: 'dateType', from: 'visitFrom', to: 'visitTo', all: 'visitPeriod' }, types: [], hasDefaultPeriod: false });
  });

  it('배열 표현 codec과 기존 SearchField를 함께 쓸 수 있다', () => {
    const plain = connectSearch(
      listSearch({
        policy: { ...policy, keywords: { codec: arrayKeywordCodec, pending: 'exclude' }, choices: { format: 'array' } },
        fields: {
          search: keywords({ targets: ['name'] }),
          tags: choices({ values: ['x', 'y', 'z'], multiple: true }),
          q: { schema: { '~standard': { validate: (raw: unknown) => (typeof raw === 'string' ? { value: raw } : { issues: [1] }) } }, default: '' },
        },
      }),
    );
    expect(plain.read({ search: [{ field: 'name', value: 'A' }], tags: ['x', 'q'], q: 'free' })).toEqual({
      search: [{ field: 'name', value: 'A' }],
      tags: ['x'],
      q: 'free',
    });
    expect(plain.canonical({ ...plain.defaults, tags: ['x', 'y'] })).toEqual({ tags: ['x', 'y'] });
  });
});

describe('route 연결', () => {
  it('guard를 주소 교정보다 먼저 실행해 거부된 진입에서 주소를 바꾸지 않는다', () => {
    const calls: string[] = [];
    const route = search.route({
      guard: () => {
        calls.push('guard');
        throw new Error('denied');
      },
    });
    expect(() => route.beforeLoad({ location: { pathname: '/list', search: { pageSize: 13 } } })).toThrow('denied');
    expect(calls).toEqual(['guard']);
    let redirect: unknown;
    try {
      search.route().beforeLoad({ location: { pathname: '/list', search: { pageSize: 13 } } });
    } catch (error) {
      redirect = error;
    }
    expect(isRedirect(redirect)).toBe(true);
    expect(search.route().validateSearch({ pageSize: 13, statuses: 'inactive' })).toEqual({ statuses: 'inactive' });
  });

  it('없는 칸에 서버 선택지 확인을 붙이면 오류', () => {
    expect(() =>
      connectSearch(declaration, {
        checks: { missing: { options: () => ({ queryKey: ['x'], queryFn: () => [] }), allowed: () => [] } } as never,
      }),
    ).toThrow(/unknown check field "missing"/);
  });
});

describe('useList 제출', () => {
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
  }

  describe('기본 기간', () => {
    let today = '2026-12-08';
    const periodSearch = () =>
      connectSearch(
        listSearch({
          policy: { ...policy, dateRange: { ...policy.dateRange, today: () => today } },
          fields: { period: dateRange({ defaultPeriod: { value: { unit: 'month', amount: -1 } } }), paging: paging() },
        }),
      );
    function open(
      urlSearch: Record<string, unknown>,
      { periods, lifetime, validateDraft }: { periods?: readonly (readonly ['startDate', 'endDate'])[]; lifetime?: Lifetime; validateDraft?: () => readonly DraftIssue[] } = {},
    ) {
      const navigations: unknown[] = [];
      const queries: { startDate: unknown; endDate: unknown }[] = [];
      const definition = periodSearch();
      let url = urlSearch;
      const within = lifetime === undefined
        ? wrapper
        : ({ children }: { children: ReactNode }) => wrapper({ children: <LifetimeProvider lifetime={lifetime}>{children}</LifetimeProvider> });
      const hook = renderHook(
        () =>
          useList({
            definition,
            urlSearch: url,
            navigate: (next) => navigations.push(next),
            query: (full) => {
              queries.push({ startDate: full.startDate, endDate: full.endDate });
              return { queryKey: ['rows', full], queryFn: async () => ({ rows: [], total: 0 }) };
            },
            rowId: (row: { id: string }) => row.id,
            ...(periods === undefined ? {} : { periods }),
            ...(validateDraft === undefined ? {} : { validateDraft }),
          }),
        { wrapper: within },
      );
      /** 주소가 바뀐 것처럼 다시 그린다(메뉴·[목록] 등 바깥에서 온 이동). */
      const go = (next: Record<string, unknown>) => {
        url = next;
        hook.rerender();
      };
      return { ...hook, navigations, queries, go };
    }

    describe('자정을 지난 뒤', () => {
      it('바깥 이동으로 검색 조건이 바뀌면(메뉴로 다시 들어옴) 오늘 기준 기본 기간을 쓴다', () => {
        today = '2026-12-08';
        const { result, go } = open({ period: 'all' });
        today = '2026-12-09';
        go({});
        expect(result.current.criteria).toMatchObject({ startDate: '2026-11-09', endDate: '2026-12-09' });
      });

      it('같은 주소의 새 방문(같은 메뉴를 다시 누름)도 오늘 기준이다', () => {
        today = '2026-12-08';
        const lifetime = createLifetime();
        const { result, rerender } = open({}, { lifetime });
        today = '2026-12-09';
        act(() => {
          lifetime.leave();
          lifetime.arrive();
        });
        rerender();
        expect(result.current.criteria).toMatchObject({ startDate: '2026-11-09', endDate: '2026-12-09' });
      });

      it('검색 제출과 초기화는 오늘 기준 기본 기간으로 조회한다', () => {
        today = '2026-12-08';
        const submitted = open({});
        today = '2026-12-09';
        act(() => submitted.result.current.submit());
        expect(submitted.queries.at(-1)).toEqual({ startDate: '2026-11-09', endDate: '2026-12-09' });

        today = '2026-12-08';
        const reset = open({});
        today = '2026-12-09';
        act(() => reset.result.current.reset());
        expect(reset.queries.at(-1)).toEqual({ startDate: '2026-11-09', endDate: '2026-12-09' });
      });

      it('열어 둔 화면에서 자정 뒤 [검색]하면 입력칸의 기간도 요청과 같은 오늘 기준 날짜로 바뀐다', () => {
        today = '2026-12-08';
        const { result, queries } = open({});
        expect(result.current.draft).toMatchObject({ startDate: '2026-11-08', endDate: '2026-12-08' });
        today = '2026-12-09';
        act(() => result.current.submit());
        expect(queries.at(-1)).toEqual({ startDate: '2026-11-09', endDate: '2026-12-09' });
        expect(result.current.draft).toMatchObject({ period: 'default', startDate: '2026-11-09', endDate: '2026-12-09' });
      });

      it('같은 주소의 새 방문도 입력칸의 기간이 오늘 기준이다', () => {
        today = '2026-12-08';
        const lifetime = createLifetime();
        const { result, rerender } = open({}, { lifetime });
        today = '2026-12-09';
        act(() => {
          lifetime.leave();
          lifetime.arrive();
        });
        rerender();
        expect(result.current.draft).toMatchObject({ startDate: '2026-11-09', endDate: '2026-12-09' });
      });

      it('자정 뒤 [검색]으로 주소가 바뀌는 중에도 입력칸은 고른 기본 기간(오늘 기준)을 보인다', () => {
        today = '2026-12-08';
        const { result, navigations } = open({ period: 'all' });
        today = '2026-12-09';
        act(() => result.current.patchDraft({ period: 'default' }));
        act(() => result.current.submit());
        // 주소 이동은 비동기라 아직 옛 주소(period=all)로 다시 그린다.
        expect(navigations.at(-1)).toEqual({});
        expect(result.current.draft).toMatchObject({ period: 'default', startDate: '2026-11-09', endDate: '2026-12-09' });
      });

      it('입력 오류로 멈춘 자정 뒤 [검색]은 고친 입력을 지우지 않는다', () => {
        today = '2026-12-08';
        const { result } = open({ period: 'all' }, { validateDraft: () => [{ field: 'startDate', code: 'custom', message: '확인' } as DraftIssue] });
        act(() => result.current.patchDraft({ period: 'range', startDate: '2026-10-01', endDate: '2026-10-31' }));
        today = '2026-12-09';
        act(() => result.current.submit());
        expect(result.current.issues).toHaveLength(1);
        expect(result.current.draft).toMatchObject({ period: 'range', startDate: '2026-10-01', endDate: '2026-10-31' });
      });

      it('직접 고른 기간은 자정 뒤 [검색]에도 그 날짜를 그대로 둔다', () => {
        today = '2026-12-08';
        const { result, queries } = open({ startDate: '2026-10-01', endDate: '2026-10-31' });
        today = '2026-12-09';
        act(() => result.current.submit());
        expect(queries.at(-1)).toEqual({ startDate: '2026-10-01', endDate: '2026-10-31' });
        expect(result.current.draft).toMatchObject({ startDate: '2026-10-01', endDate: '2026-10-31' });
      });
    });

    it('초안 기간 이름을 직접 준 화면(periods)도 한쪽 날짜만 넣고 제출하면 기간만 기본 기간으로 돌린다', () => {
      today = '2026-12-08';
      const { result, navigations } = open({ period: 'all' }, { periods: [['startDate', 'endDate']] });
      act(() => result.current.patchDraft({ startDate: '2026-11-20', period: 'range' }));
      act(() => result.current.submit());
      expect(navigations.at(-1)).toEqual({});
    });

    it('기본 기간으로 들어오면 날짜를 계산해 보이고, 같은 화면은 자정을 지나도 처음 날짜를 쓴다', () => {
      today = '2026-12-08';
      const { result, rerender } = open({});
      expect(result.current.criteria).toMatchObject({ startDate: '2026-11-08', endDate: '2026-12-08' });
      today = '2026-12-09';
      rerender();
      expect(result.current.criteria).toMatchObject({ startDate: '2026-11-08', endDate: '2026-12-08' });
    });

    it('초기화는 기본 기간으로 입력과 주소를 한 번에 되돌린다', () => {
      today = '2026-12-08';
      const { result, navigations } = open({ period: 'all' });
      expect(result.current.criteria).toMatchObject({ startDate: undefined });
      act(() => result.current.reset());
      expect(navigations).toEqual([{}]);
      expect(result.current.draft).toMatchObject({ period: 'default', startDate: '2026-11-08', endDate: '2026-12-08' });
    });

    it('이미 기본 기간이면 초기화는 주소를 옮기지 않고 같은 조건으로 다시 조회한다', () => {
      const { result, navigations } = open({});
      act(() => result.current.reset());
      expect(navigations).toEqual([]);
    });

    it('날짜를 고르고 제출하면 날짜가 주소에 남고, 날짜를 비우면 전체로 남는다', () => {
      const { result, navigations } = open({});
      act(() => result.current.patchDraft({ startDate: '2026-11-08', endDate: '2026-12-08', period: 'range' }));
      act(() => result.current.submit());
      expect(navigations.at(-1)).toEqual({ startDate: '2026-11-08', endDate: '2026-12-08' });
      act(() => result.current.patchDraft({ startDate: undefined, endDate: undefined, period: 'all' }));
      act(() => result.current.submit());
      expect(navigations.at(-1)).toEqual({ period: 'all' });
    });

    it('한쪽 날짜만 입력해 제출하면 기간만 기본 기간으로 돌린다', () => {
      const { result, navigations } = open({ period: 'all' });
      act(() => result.current.patchDraft({ startDate: '2026-11-08', period: 'range' }));
      act(() => result.current.submit());
      expect(navigations.at(-1)).toEqual({});
    });
  });

  it('정책이 include면 [추가]하지 않은 입력을 구분자로 나눠 검색에 포함한다', () => {
    const navigations: unknown[] = [];
    const { result } = renderHook(
      () =>
        useList({
          definition: search,
          urlSearch: {},
          navigate: (next) => navigations.push(next),
          query: (full) => ({ queryKey: ['rows', full], queryFn: async () => ({ rows: [], total: 0 }) }),
          rowId: (row: { id: string }) => row.id,
        }),
      { wrapper },
    );
    act(() => result.current.keywordInput('search', ['name', 'code']).setText(' Alpha;Beta;;Alpha '));
    act(() => result.current.submit());
    expect(navigations.at(-1)).toEqual({ search: 'name:Alpha|name:Beta' });
    expect(result.current.meta?.['search']).toMatchObject({ kind: 'keywords', split: ';', pending: 'include' });
  });

  it('정책이 exclude면 추가한 검색어만 제출한다', () => {
    const navigations: unknown[] = [];
    const exclude = connectSearch(
      listSearch({ policy: { ...policy, keywords: { codec: pipeCodec, pending: 'exclude' } }, fields: { search: keywords({ targets: ['name'] }) } }),
    );
    const { result } = renderHook(
      () =>
        useList({
          definition: exclude,
          urlSearch: {},
          navigate: (next) => navigations.push(next),
          query: (full) => ({ queryKey: ['rows-ex', full], queryFn: async () => ({ rows: [], total: 0 }) }),
          rowId: (row: { id: string }) => row.id,
        }),
      { wrapper },
    );
    act(() => result.current.keywordInput('search', ['name']).setText('Alpha'));
    act(() => result.current.submit());
    expect(navigations).toEqual([]);
  });
});

describe('listSearch route와 화면 부품', () => {
  it.each([false, true])('조회 범위 사용 %s — 목록 route는 자기 검색이 바뀌어도 같은 화면 부품을 이어 쓰고, 경로 값이 바뀌면 새로 그린다', async (scoped) => {
    const connection = scoped ? connectSearch(declaration, {
      scope: (raw) => typeof raw.team === 'number' ? { team: raw.team } : {},
    }) : search;
    const scope = scoped ? { team: 3 } : {};
    // 앱은 "주소가 바뀌면 새로 그린다"를 router 기본값으로 둘 수 있다. 목록은 검색이 자기 상태라 이 기본값에서 빠진다.
    const mounts = { list: 0, other: 0 };
    function ListScreen() {
      useState(() => (mounts.list += 1));
      return <p>list</p>;
    }
    function OtherScreen() {
      useState(() => (mounts.other += 1));
      return <p>other</p>;
    }
    const root = createRootRoute();
    const list = createRoute({ getParentRoute: () => root, path: '/lists/$group', ...connection.route(), component: ListScreen });
    const other = createRoute({
      getParentRoute: () => root,
      path: '/other',
      validateSearch: (raw: Record<string, unknown>) => ({ from: typeof raw.from === 'string' ? raw.from : undefined }),
      component: OtherScreen,
    });
    const router = createRouter({
      routeTree: root.addChildren([list, other]),
      history: createMemoryHistory({ initialEntries: [scoped ? '/lists/a?team=3' : '/lists/a'] }),
      defaultRemountDeps: ({ params, search: shown }) => ({ params, search: shown }),
    });
    render(<RouterProvider router={router} />);
    await screen.findByText('list');
    await act(() => router.navigate({ to: '/lists/$group', params: { group: 'a' }, search: { ...scope, statuses: 'inactive' } }));
    await act(() => router.navigate({ to: '/lists/$group', params: { group: 'a' }, search: { ...scope, statuses: 'active' } }));
    expect(router.state.location.search).toEqual({ ...scope, statuses: 'active' });
    expect(mounts.list).toBe(1);
    await act(() => router.navigate({ to: '/lists/$group', params: { group: 'b' }, search: { ...scope, statuses: 'active' } }));
    expect(mounts.list).toBe(2);
    if (scoped) {
      await act(() => router.navigate({ to: '/lists/$group', params: { group: 'b' }, search: { team: 4, statuses: 'active' } }));
      expect(mounts.list).toBe(3);
    }
    // 대조: 검색을 자기 상태로 쓰지 않는 화면은 앱 기본값대로 검색이 바뀌면 새로 그린다.
    await act(() => router.navigate({ to: '/other', search: { from: 'x' } }));
    await screen.findByText('other');
    await act(() => router.navigate({ to: '/other', search: { from: 'y' } }));
    expect(mounts.other).toBe(2);
  });
});

it('keeps presentation order and splits basic and detail fields by name', () => {
  const search = listSearch({ policy, fields: {
    label: keywords({ targets: ['name'] }),
    dates: dateRange({ types: ['created'], defaultType: 'created', keys: { from: 'since', to: 'until' } }),
    groups: choices({ values: ['one'], multiple: true }), paging: paging(),
  } });
  const layout = listFilterLayout(search.meta, {
    label: { section: 'basic', valueLabels: { name: 'Name' } },
    groups: { section: 'detail', title: 'Groups', valueLabels: { one: 'One' } },
    dates: { section: 'detail', valueLabels: { created: 'Created' } },
  });
  expect(layout.basic.map(field => field.name)).toEqual(['label']);
  expect(layout.detail.map(field => field.name)).toEqual(['groups', 'dates']);
  expect(layout.detail[0]).toMatchObject({ title: 'Groups', valueLabels: { one: 'One' } });
});

it('범위만으로 검색을 시작하지 않고, 범위가 달라질 때만 같은 경로의 목록을 새로 연다', () => {
  const scoped = connectSearch(declaration, {
    initialSearch: 'manual',
    scope: (raw) => typeof raw.group === 'number' ? { group: raw.group } : {},
  });
  const route = scoped.route();
  expect(route.validateSearch({group: 3, pageSize: 13})).toEqual({group: 3});
  expect(scoped.split({group: 3, page: 2})).toEqual({scope:{group:3}, listSearch:{page:2,searched:true}});
  const key = (group: number, page: number) => route.remountDeps({params:{},search:{group,page}});
  expect(key(3,1)).toEqual(key(3,2));
  expect(key(3,1)).not.toEqual(key(4,1));
  expect(() => route.beforeLoad({location:{pathname:'/list',search:{group:3}}})).not.toThrow();
  expect(() => route.beforeLoad({location:{pathname:'/list',search:{group:3,unknown:1}}})).toThrow();
});

it('조회 범위와 검색 칸이 같은 주소를 쓰면 거부한다', () => {
  for (const key of ['page', 'searched']) {
    const scoped = connectSearch(declaration, { scope: () => ({ [key]: 3 }) });
    expect(() => scoped.route().validateSearch({})).toThrow('scope overlaps');
  }
});

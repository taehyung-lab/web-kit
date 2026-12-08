// @vitest-environment jsdom
// 파일 책임: 서버 선택지 칸(serverChoices)을 값 모양만으로 선언했을 때 키트가 주소 읽기·쓰기(라우터 기본 직렬화 왕복)와
// 허용 값(표시 선택지 tree에서 계산)을 맡는지 검사한다.
import { cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultParseSearch, defaultStringifySearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectSearch, type FieldCheck } from '../src/search/fields';
import { definePolicy, keywords, listSearch, serverChoices } from '../src/search/list-search';
import { useList } from '../src/list/use-list';

const policy = definePolicy({
  keys: { page: 'page', pageSize: 'pageSize', sort: 'sort', order: 'order' },
  paging: { sizes: [20], defaultSize: 20 },
  sortFirst: 'desc',
  keywords: { codec: { parse: () => [], format: () => '' }, pending: 'exclude' },
  choices: { format: 'comma', allToken: 'all' },
  dateRange: { entry: 'paired', keys: { type: 'dateType', from: 'startDate', to: 'endDate', all: 'period' } },
});

const declaration = listSearch({
  policy,
  fields: {
    search: keywords({ targets: ['name'] }),
    venue: serverChoices({ pattern: /^[1-9]\d*$/, multiple: false }),
    region: serverChoices({ pattern: (value) => value.length > 0, multiple: false }),
    organizationIds: serverChoices({ pattern: /^[1-9]\d*$/, multiple: true }),
  },
});
const search = connectSearch(declaration, {
  checks: {
    venue: { options: () => ({ queryKey: ['venues'], queryFn: async () => [] }), tree: () => [] },
    region: { options: () => ({ queryKey: ['regions'], queryFn: async () => [] }), tree: () => [] },
    organizationIds: { options: () => ({ queryKey: ['orgs'], queryFn: async () => [] }), tree: () => [] },
  },
});

/** 실제 주소 문자열 → 라우터 기본 파싱 → 키트 정규화. */
const enter = (href: string) => search.validateSearch(defaultParseSearch(href));
/** 키트 정규형 → 라우터 기본 직렬화(주소창에 보이는 글자). */
const write = (values: Record<string, unknown>) => defaultStringifySearch(search.canonical(search.resolve(values as never)));

afterEach(cleanup);

describe('serverChoices 값 모양 선언: 주소 읽기', () => {
  it('라우터가 숫자로 읽은 7, 글자 "7", 따옴표 주소 %227%22 를 같은 글자 ID로 읽는다', () => {
    expect(search.read({ venue: 7 })).toEqual({ venue: '7' });
    expect(search.read({ venue: '7' })).toEqual({ venue: '7' });
    expect(search.read(defaultParseSearch('?venue=7'))).toEqual({ venue: '7' });
    expect(search.read(defaultParseSearch('?venue=%227%22'))).toEqual({ venue: '7' });
    expect(search.read(defaultParseSearch('?organizationIds=%227%22'))).toEqual({ organizationIds: ['7'] });
  });

  it('단일 값이 모양에 맞지 않으면 그 칸만 기본값이다', () => {
    expect(search.read({ venue: 'bad', region: 'area:서울' })).toEqual({ region: 'area:서울' });
    expect(search.read({ venue: 0 })).toEqual({});
  });

  it('다중 값은 정책 콤마 형식이고 중복을 빼며 모양이 틀린 토큰만 버린다', () => {
    expect(search.read(defaultParseSearch('?organizationIds=7,7,9'))).toEqual({ organizationIds: ['7', '9'] });
    expect(search.read(defaultParseSearch('?organizationIds=7,bad'))).toEqual({ organizationIds: ['7'] });
    expect(search.read(defaultParseSearch('?organizationIds=bad'))).toEqual({});
    expect(search.read({ organizationIds: 'all' })).toEqual({ organizationIds: [] });
  });
});

describe('serverChoices 값 모양 선언: 주소 쓰기', () => {
  it('숫자로 왕복해도 같은 글자인 ID는 따옴표 없이 쓴다', () => {
    expect(write({ venue: '7', organizationIds: ['7'] })).toBe('?venue=7&organizationIds=7');
    expect(write({ organizationIds: ['7', '9'] })).not.toContain('%22');
  });

  it('글자 값·아주 큰 숫자 모양은 글자 그대로 쓰고 다시 읽어도 같다', () => {
    const big = '12345678901234567890';
    const href = write({ region: 'area:서울', venue: big });
    expect(enter(href)).toEqual({ region: 'area:서울', venue: big });
    expect(search.read(defaultParseSearch(href))).toEqual({ region: 'area:서울', venue: big });
    // 숫자로 바꾸면 글자가 달라지는 값(앞자리 0)도 글자 그대로다.
    expect(enter(write({ region: '007' }))).toEqual({ region: '007' });
    // 안전 정수를 넘는 값은 글자로 왕복해도 같더라도 숫자로 쓰지 않는다(숫자로 읽는 다른 곳에서 자릿수를 잃지 않게).
    expect(write({ region: '9007199254740992' })).toBe('?region=%229007199254740992%22');
  });

  it('옛 따옴표 주소로 들어오면 따옴표 없는 정규 주소로 바뀐다', () => {
    expect(defaultStringifySearch(enter('?venue=%227%22&organizationIds=%227%22'))).toBe('?venue=7&organizationIds=7');
  });

  it('주소 → 정규화 → 주소 왕복이 안정적이다', () => {
    for (const href of ['?venue=7', '?organizationIds=7%2C9', '?region=area%3A%EC%84%9C%EC%9A%B8', '?venue=%2212345678901234567890%22']) {
      const once = defaultStringifySearch(enter(href));
      expect(defaultStringifySearch(enter(once))).toBe(once);
    }
  });
});

describe('connectSearch checks: tree만 주면 허용 값은 트리의 끝 항목', () => {
  type Option = { readonly id: string; readonly name: string };
  const data: readonly Option[] = [
    { id: '7', name: '일곱' },
    { id: '8', name: '여덟' },
  ];
  const options = () => ({ queryKey: ['tree-only-options'], queryFn: async () => data });
  const tree = (items: readonly Option[]) => [{ label: '묶음', children: items.map((item) => ({ value: item.id, label: item.name })) }];
  const treeOnly = connectSearch(declaration, {
    checks: { organizationIds: { options, tree }, venue: { options, tree }, region: { options, tree } },
  });
  const both = connectSearch(declaration, {
    checks: {
      organizationIds: { options, tree, allowed: (items: readonly Option[]) => items.map((item) => item.id) },
      venue: { options, tree },
      region: { options, tree },
    },
  });

  it('허용 값을 tree의 끝 항목으로 계산한다', () => {
    const check = treeOnly.fields.organizationIds.check as FieldCheck;
    expect(check.allowed(data)).toEqual(['7', '8']);
  });

  it('tree만 준 checks와 allowed를 함께 준 checks가 주소 확인에서 같은 결과를 낸다', async () => {
    async function repair(definition: typeof treeOnly) {
      const navigations: unknown[] = [];
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      renderHook(
        () =>
          useList({
            definition,
            urlSearch: { organizationIds: '7,9' },
            navigate: (next) => navigations.push(next),
            query: (full) => ({ queryKey: ['rows', full], queryFn: async () => ({ rows: [], total: 0 }) }),
            rowId: (row: { id: string }) => row.id,
          }),
        { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> },
      );
      await vi.waitFor(() => expect(navigations.length).toBeGreaterThan(0));
      return navigations;
    }
    const fromTree = await repair(treeOnly);
    expect(fromTree).toEqual([{ organizationIds: 7 }]);
    expect(await repair(both)).toEqual(fromTree);
  });

  it('allowed도 tree도 없으면 선언할 때 오류', () => {
    expect(() =>
      connectSearch(declaration, { checks: { organizationIds: { options }, venue: { options, tree }, region: { options, tree } } } as never),
    ).toThrow(/organizationIds/);
  });
});

// 파일 책임: 칸 종류 선언에서 확정 검색 값 타입이 실제 주소 키와 허용값으로 추론되는지 검사한다.
import { connectSearch } from '../src/search/fields';
import { choices, dateRange, definePolicy, keywords, listSearch, paging, sort, arrayKeywordCodec, type SearchValues } from '../src/search/list-search';
import type { Keyword } from '../src/search/interactions';

const policy = definePolicy({
  keys: { page: 'page', pageSize: 'pageSize', sort: 'sort', order: 'order' },
  paging: { sizes: [20, 100], defaultSize: 100 },
  sortFirst: 'desc',
  keywords: { codec: arrayKeywordCodec, pending: 'include' },
  choices: { format: 'comma' },
  dateRange: { entry: 'paired', keys: { type: 'dateType', from: 'startDate', to: 'endDate', all: 'period' } },
});
const declaration = listSearch({
  policy,
  fields: {
    search: keywords({ targets: ['name'] }),
    statuses: choices({ values: ['active', 'inactive'], multiple: true }),
    kind: choices({ values: ['a', 'b'] }),
    period: dateRange({ types: ['createdAt', 'updatedAt'], defaultType: 'createdAt' }),
    paging: paging({ sizes: [20, 50], defaultSize: 20 }),
    sorting: sort({ values: ['createdAt', 'name'], default: 'createdAt' }),
  },
});
type Values = SearchValues<typeof declaration>;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const checks: [
  Equal<Values['search'], readonly Keyword<'name'>[]>,
  Equal<Values['statuses'], readonly ('active' | 'inactive')[]>,
  Equal<Values['kind'], 'a' | 'b' | undefined>,
  Equal<Values['dateType'], 'createdAt' | 'updatedAt'>,
  Equal<Values['startDate'], string | undefined>,
  Equal<Values['page'], number>,
  Equal<Values['pageSize'], 20 | 50>,
  Equal<Values['sort'], 'createdAt' | 'name'>,
  Equal<Values['order'], 'asc' | 'desc'>,
] = [true, true, true, true, true, true, true, true, true];
void checks;
// @ts-expect-error 칸 이름(period)은 주소 키가 아니다.
type NoPeriodKey = Values['period'];
// 정책 보기 수: 인자 없는 paging은 정책 sizes 타입.
const common = listSearch({ policy, fields: { paging: paging() } });
const pageSize: SearchValues<typeof common>['pageSize'] = 100;
void pageSize;
// 기간 기준이 없으면 dateType 칸도 없다.
const noType = listSearch({ policy, fields: { period: dateRange() } });
// @ts-expect-error types 없는 기간에는 기간 기준 칸이 없다.
type NoType = SearchValues<typeof noType>['dateType'];
// connectSearch의 checks는 실제 칸 이름만 받는다.
connectSearch(declaration, {
  // @ts-expect-error 없는 칸
  checks: { missing: undefined },
});

// 화면 배치는 표시할 모든 검색 칸을 한 번씩 받는다. 페이지·정렬은 표의 도구다.
import { type ListFilterLayout, serverChoices } from '../src/search';
const filterSearch = listSearch({
  policy,
  fields: {
    term: keywords({ targets: ['name'] }),
    group: serverChoices({ schema: declaration.fields.statuses.schema, default: [], encode: String }, { multiple: true }),
    paging: paging(),
  },
});
type Layout = ListFilterLayout<typeof filterSearch.meta>;
const layout: Layout = {
  term: { section: 'basic', valueLabels: { name: 'Name' } },
  group: { section: 'detail', title: 'Group' },
};
void layout;
// @ts-expect-error 서버 선택지 칸의 배치 누락
const missingFilter: Layout = { term: layout.term };
// @ts-expect-error 검색 대상 이름 오타
const wrongLabel: Layout = { ...layout, term: { section: 'basic', valueLabels: { neme: 'Name' } } };
// @ts-expect-error 서버 선택지 조회 연결 누락
connectSearch(filterSearch);
void [missingFilter, wrongLabel];

// 값 모양만 준 서버 선택지 칸: 단일은 글자 ID 하나(없을 수 있음), 다중은 글자 ID 배열이다. tree만 준 checks로 연결할 수 있다.
const idSearch = listSearch({
  policy,
  fields: {
    venue: serverChoices({ pattern: /^[1-9]\d*$/, multiple: false }),
    organizationIds: serverChoices({ pattern: (value) => value !== '', multiple: true }),
  },
});
const venueId: SearchValues<typeof idSearch>['venue'] = undefined;
const organizationIds: SearchValues<typeof idSearch>['organizationIds'] = ['7'];
// @ts-expect-error 단일 칸은 배열이 아니다
const wrongVenue: SearchValues<typeof idSearch>['venue'] = ['7'];
// @ts-expect-error 다중 칸은 undefined가 아니다
const wrongIds: SearchValues<typeof idSearch>['organizationIds'] = undefined;
void [venueId, organizationIds, wrongVenue, wrongIds];
const treeQuery = { queryKey: ['ids'], queryFn: async () => [{ id: '7' }] };
connectSearch(idSearch, {
  checks: {
    venue: { options: () => treeQuery, tree: (items: readonly { id: string }[]) => items.map((item) => ({ value: item.id, label: item.id })) },
    organizationIds: { options: () => treeQuery, allowed: (items: readonly { id: string }[]) => items.map((item) => item.id) },
  },
});
connectSearch(idSearch, {
  // @ts-expect-error 확인에는 tree나 allowed가 필요하다
  checks: { venue: { options: () => treeQuery }, organizationIds: { options: () => treeQuery, tree: () => [] } },
});

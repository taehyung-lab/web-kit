---
name: web-kit-list
description: 목록 필터·기간 프리셋·날짜 검색의 시간대/UTC 경계·키워드 칩·표·페이지 이동·URL 검색 조건·필드 기본값 복구·검색 확정·페이지/정렬·조회 상태·선택지 확인·행 선택·일괄 작업·엑셀 다운로드 흐름을 만들거나 바꿀 때 읽는다. 권한 판정 연결은 web-kit-permission, 단건 상세는 web-kit-record, 요청·실패 해석은 web-kit-http로 보낸다.
---

# web-kit list · search

목록의 첫 표시·검색·행 선택를 바꿀 때는 [화면 조작 설계](../web-kit-structure/SKILL.md#화면-조작-설계)에서 시작 상태와 조작별 기대 범위를 먼저 정한다.

`/search`의 `defineSearch`, `/list`의 `useList`·`useListDownload`·`ListProvider`와 registry `list` 항목의 목록 복사본을 쓰는 기준이다. registry는 프로젝트에 설치해 소유하는 UI 원본 묶음이다. 공통 상태와 이벤트 순서는 패키지 hook이 맡는다. 인자와 타입은 설치된 소스를 따른다.

이 책임만 골라 사용할 수 있다. 선택한 한 책임 안에서는 키트 수명 처리와 자체 구현을 섞지 않는다. 선택 설치 peer(해당 기능을 쓸 때만 설치하는 동료 라이브러리)를 설치하지 않아 실행하지 못한 기능은 "검사하지 않음"으로 기록한다. 예시는 같은 버전의 실제 starter 코드에서 가져와 패키지에 함께 담는다. 링크로 읽고 조립 방식만 참고한다. 예제만 따로 실행하는 용도는 아니다. 이 책임을 어느 파일에 조립하는지(업무 hook은 `features/<도메인>/model/<동작>`, 화면은 `ui/<화면>`)는 [web-kit-structure](../web-kit-structure/SKILL.md)가 정한다. 아래에서 "화면"은 사용자가 보는 화면 단위를 뜻하며, 키트 수명 hook을 부르는 코드는 그 동작의 업무 hook에 둔다.

## 화면 선언

- 목록 검색은 칸 종류로 선언한다(`listSearch`, `/search`). 종류가 주소 키·허용값·기본값·URL 복구 묶음·검색 제출 정리·화면이 읽을 선택지를 함께 정하므로 `groups`·`periods`·`view`·`sortFirst`를 따로 적지 않는다.
  - 제품마다 정책 하나를 `definePolicy`로 둔다: 페이지·보기 수·정렬·방향의 주소 키, 기본 보기 수, 처음 정렬 방향, 검색어 주소 표현(`KeywordCodec`, 배열 그대로면 `arrayKeywordCodec`)과 구분자·미추가 입력 포함(`pending: 'include' | 'exclude'`), 다중 선택 표현(`comma`·`array`, 조건 없음 토큰), 날짜 기간의 기본 주소 키와 진입 규칙(`paired`: 주소의 한쪽 날짜도 함께 지움 / `allow-open`: 한쪽 날짜는 둠. 둘 다 형식 오류·역순은 함께 지우고, 검색할 때는 한쪽만·역순을 함께 지운다). 키트는 이 값들의 기본값을 갖지 않는다.
  - 칸: `keywords({ targets })`, `choices({ values, multiple? })`, `dateRange({ types?, defaultType?, defaultPeriod?, keys? })`, `paging(옵션?)`(생략하면 정책 보기 수), `sort({ values, default, order? })`. 기존 `SearchField`도 같은 자리에 넣을 수 있다. fields의 이름은 화면이 칸을 가리키는 이름이고 주소 키는 종류가 정한다(검색어·선택은 이름 그대로, 기간·페이지·정렬은 정책 키). 같은 주소 키가 두 번 나오면 선언할 때 오류다. 기간이 둘이면 한쪽의 `keys`를 바꾼다.
  - 기간 선택: 주소에는 선택만 둔다. 기간 키가 없으면 선언한 `defaultPeriod`(`{ value: { unit, amount } }` 또는 `{ range: (today) => ({ from, to }) }`, 생략하면 전체), `period=전체키값(all)`이면 전체, `from`·`to`(주소 키)가 있으면 사용자가 확정한 범위다. 날짜는 선택에서만 계산하고(`criteria`의 시작·끝) 확정한 범위는 날짜가 바뀌어도 그대로다. 정책 `dateRange.keys.all`이 선택 키(예 `period`)이고 `today`는 기준일(생략하면 브라우저 시간대의 오늘)이다. `criteria`의 이 키는 `default|all|range`다. 전체와 날짜가 함께 오거나 알 수 없는 값이면 기간 묶음이 기본으로 돌아간다. 기본 기간이 없는 목록은 전체가 곧 기본이라 `period=all`도 주소에서 지운다. 한 목록에 기간이 둘이면 각자 `keys.all`을 준다.
  - 확정 값 타입은 `SearchValues<typeof 선언>`이다(주소 키별 평면 값). 선언은 라우터를 실행 import하지 않으므로 순수 층에 두고 요청 변환이 그 타입을 읽는다. 검색어 값은 `Keyword<대상>`이라 field가 선언한 대상 중 하나로 좁혀진다. 요청 변환이 대상→서버 키 표를 `Record<대상, 서버 키>`로 받으면 대상을 더하고 서버 키를 빠뜨린 것을 타입에서 잡는다.
  - 주소 연결은 `connectSearch(선언, { checks? })`다. 서버 선택지 확인(`checks: { 칸: { options, tree, parents?, allowed? } }`)은 실행 층의 query를 묶으므로 여기서 붙인다. `tree`(칸에 보일 선택지)만 주면 허용 값은 그 트리의 끝 항목이다. `allowed`는 표시하지 않는 값까지 허용해야 할 때만 주고, 둘 다 주면 `allowed`가 허용 값이다. 둘 다 없으면 선언할 때 오류다. 결과를 `useList`의 definition으로 쓰고, route는 `...connected.route({ guard })`를 펼친다. guard(권한 확인 등)는 주소 교정보다 먼저 실행되어 거부된 진입에서 주소를 바꾸지 않는다. 펼친 값에는 `remountDeps`도 들어 있다: 검색 조건은 목록 화면의 상태라 검색·페이지·정렬이 바뀌어도 같은 화면 부품을 이어 쓰고(이전 결과를 보인 채 조회), 경로 값(params)이 바뀌면 새로 그린다. 앱이 router `defaultRemountDeps`로 "주소가 바뀌면 화면을 새로 그린다"를 정해도 목록 route는 따로 표시할 것이 없다.
  - 화면 부품은 칸 이름으로 선언을 읽는다: `List.Period name`, `List.Keywords name`(구분자는 정책), `List.MultiSelect name`, `List.PageSize`, `List.SortSelect`. 선언한 값(기간 기준·검색 대상·선택지·정렬 값)마다 보일 문구는 모든 부품이 같은 이름 `valueLabels`로 받는다. 문구는 값→문구 표로 주며 소비자는 `satisfies Record<값 타입, string>`으로 빠진 값을 타입에서 잡는다. 화면은 배치·문구만 준다. 이름이 없거나 종류가 다르거나 문구가 빠진 값이 있으면 오류다.
  - `List.Keywords`는 검색 대상 수와 관계없이 대상 선택 상자에 현재 선택된 대상을 항상 표시한다. 대상이 하나여도 생략하지 않는다.
  - `List.Table`은 `rowId`·`selectionColumn`(선택 칸 열 표시)을 생략하면 `useList`의 `rowId`와 `isRowSelectable`(행마다 고를 수 있는지. 선언했고 지금 행 중 고를 수 있는 행이 있을 때 선택 칸 열을 보인다)을 쓴다.
  - 정책이 `pending: 'include'`면 `useList.submit`이 [추가]하지 않은 입력을 같은 구분자·같은 추가 규칙(trim·중복 제거)으로 포함한다. 화면에서 submit을 감싸지 않는다.
- 칸 종류로 표현하지 못하는 검색은 아래 `defineSearch`로 직접 선언한다(같은 엔진). URL 하나에 `defineSearch` 하나를 선언한다.
  - 필드마다 schema와 default를 둔다. schema는 URL 값을 읽는 동기 Standard Schema이고 `.catch`를 붙이지 않는다. default는 제품이 정한 값 그대로다.
  - URL 표현이 값과 다르면(쉼표 목록 등) `encode`로 쓰고 schema로 읽는다.
  - URL에서 함께 맞아야 할 필드는 `groups: [{ fields, valid? }]`로 묶는다. 한 필드라도 못 읽거나 `valid`가 거짓이면(역순 기간 등) 묶음 전체가 기본값이 된다.
  - 검색 제출 때 정리할 날짜 쌍은 같은 선언의 `periods: [[시작, 끝]]`에 검색 필드 이름으로 둔다. `groups`는 URL 읽기, `periods`는 초안 제출을 맡아 서로의 규칙을 추정하지 않는다. 따라서 URL은 한쪽 날짜를 허용하되 사용자가 검색할 때는 두 날짜를 함께 요구하는 제품도 유지할 수 있다.
  - 조회 시작 조건은 화면 값이다: 들어오면 바로 조회(기본) / 필수 조건이 채워지면 조회(queryOptions `enabled`) / 검색을 눌러야 조회(`gated`).
  - 처음 누른 머리글의 정렬 방향은 `sortFirst`('asc'·'desc'·'current', 생략 시 지금 방향 유지)로 선언한다.
  - URL 값은 그 필드가 가질 수 있는 값만 남는다. 고정 목록(유형·상태·정렬 key 등)은 schema를 그 목록(`z.enum`)으로 두고, 서버 선택지에서 고르는 필드는 `check: { options(parents) → 선택지 queryOptions, allowed(data) → 가능한 값 }`을 둔다. 둘 다 아니면(`z.string` 그대로) 없는 값이 요청에 실린다.
  - `check.options`에는 필터 UI가 쓰는 선택지 queryOptions를 그대로 준다. 확인은 그 query의 observer라서 요청·상태를 필터 UI와 함께 쓴다. 상위 필드에 따라 선택지가 바뀌면 `parents`에 적는다.
- route에는 `validateSearch`와 `beforeLoad`를 연결한다. `validateSearch`는 정규 URL 표현을 내고 Router가 그대로 URL로 쓴다. 처음 진입한 주소가 정규형이 아니면(역순 기간·틀린 값·모르는 키) `beforeLoad`가 정규형으로 replace한다. route는 `Route.useSearch()`(주소 검색값)와 navigate를 화면에 넘기고, 화면의 목록 flow가 그것을 `useList({ urlSearch })`에 넘긴다. 주소 검색값에 기본값을 채워 확정 조건(`criteria`)으로 읽는 일은 `useList`가 한다. 화면·조회·다운로드는 확정 조건만 읽는다. 검색 선언(`defineSearch`)은 `model/<동작>/*-search.ts`에 둔다.
- `useList`에 넘기는 것: `urlSearch`, 조회 queryOptions 생성 함수, `rowId`, 필요하면 `isRowSelectable`(행마다 업무상 고를 수 있는지), 제품 검증 `validateDraft`(기간 한도 등). 선택지 준비 같은 화면 조건은 queryOptions의 `enabled`(boolean)로 주면 목록 조건과 함께 지켜지고, 충족 전에는 `idle`(`not-ready`)이다.
- 페이지의 주 목록이면 `useList({ progress: 'page' })`로 선언한다. 보여 줄 결과가 아직 없고 조회(주소 값 확인 조회 포함) 중인 동안만 앱 셸의 화면 전체 진행 덮개(registry `blocking-progress`의 `FullPageProgress`와 `/progress` 연결 hook, web-kit-form 「화면 전체 진행 덮개」)가 덮는다. 검색·정렬·페이지 이동은 이전 결과를 보인 채 조회하므로 덮지 않는다. 대화창 안 목록은 선언하지 않는다.
- 검색 틀을 유지하면서 조회 대상이 바뀔 때 초안과 작성 중인 글자를 확정 조건으로 되돌리려면 `useListSearch`에 `draftScope` 문자열을 준다. 같은 대상의 페이지·정렬 이동에는 같은 값을 쓴다. 이 값은 검색 조건이나 요청에 들어가지 않고 상세 펼침과 첫 결과 표시 이력을 유지한다.
- 같은 검색 조건 아래 결과만 바뀌는 화면(예: 같은 필터의 정상·삭제 목록을 탭으로 오감)은 검색과 결과를 나눈다. 탭이 바뀌어도 남는 틀(공통 layout)이 `useListSearch({ definition, urlSearch, navigate })`로 검색을 소유해 검색 영역을 `<List model={search}>`로 그리고, 탭별 결과 부품이 `useListResult(search, { query, rowId, progress })`로 결과를 소유한다(결과 부품은 탭마다 `key`가 달라 새로 붙는다). 탭을 바꾸면 검색 영역(펼침·선택지 확인)은 이어지고, 확정하지 않은 입력은 새 탭 선언의 확정 조건으로 돌아가며(선언 모양이 다를 때), 이전 탭의 행·선택·실행 중 작업은 그 결과 부품과 함께 끝난다. `progress: 'page'`의 화면 전체 덮개는 이 검색 아래 결과 하나가 처음 표시를 마치기 전까지만 뜨고, 그 뒤 탭 전환은 결과 자리에서만 기다린다. 한 부품에서 함께 쓰면 `useList`(= `useListResult(useListSearch(o), o)`)다. 필터 부품은 검색 상태(`ListSearchModel`)만, 결과·선택 부품은 결과(`ListModel`)를 읽는다.
- 탭을 옮길 때 검색까지 새로 여는 화면은 탭이 바뀌어도 남는 틀이 검색부터의 자리를 `/progress`의 `<PageDisplayScope>`로 감싼다. 이 범위는 "본문(목록·단건)을 이미 한 번 보여 줬다"는 표시 이력만 잇는다. 목록 하나가 받는 중을 벗어나면(결과·0건·실패, 검색 전·필수값 안내 포함) 그 뒤에 새로 열리는 목록은 `progress: 'page'`여도 화면 전체를 덮지 않고 결과 자리에서만 기다리며, 실패 뒤 다시 시도할 때도 같다. 검색 조건·초안·행·선택은 잇지 않는다. 첫 목록이 표시되기 전에 옮기거나 범위 자체가 새로 열리면 첫 진입처럼 덮는다. 본문을 막았다 여는 확인 단계나 목록 대신 안내를 보이는 분기가 있으면 그 바깥, 유지되는 틀 안에 둔다. 다른 대상(다른 상세의 하위 탭 등)으로 바뀌면 범위도 새로 열리게 한다.
- 입력 초안 모양이 URL 값과 다르면(기간 preset처럼 URL에는 날짜만 있는 화면) `useList({ draft: { from(확정 조건) → 초안, to(초안) → 필터 값 } })`로 선언한다. `draft`·`patchDraft`·`validateDraft`는 그 초안 모양을 쓴다. 검색 선언의 `periods`는 변환 뒤 검색 값으로 검사하고, 복구된 날짜와 연결된 초안만 갱신해 다른 입력은 보존한다. 기존 `useList({ periods })`는 초안 키를 받는 연결로 유지하며 명시하면(빈 배열 포함) 검색 선언의 `periods`보다 우선한다.
- 페이지·크기·정렬 필드 이름은 `defineSearch({ view: { size: 'pageSize', … } })`로 선언한다(기본 page·size·sort·order). URL key는 제품 계약이다.

## 키트 보장

- **URL:**
  - 틀린 필드와 그 묶음만 기본값으로 돌린다. 나머지 유효한 값은 유지한다.
  - 정규 URL이 아니면 replace로 바꾼다. 기본값과 같은 값은 URL에서 뺀다.
- **확정:**
  - `submit`은 추가된 키워드만 사용해 초안을 검증한 뒤 page 1로 확정한다. 정렬·페이지 크기는 지금 값을 유지한다. 초안은 필터 조건이 바뀔 때만 새로 만들어지고, 페이지·크기·정렬만 바뀌면 고치던 초안이 남는다.
  - `periods`로 선언한 기간은 한쪽만·없는 날짜·역순이면 검색할 때 그 쌍만 기본값으로 돌리고 나머지 조건으로 확정한다(주소의 잘못된 값과 같은 규칙). 검색을 막거나 문구를 띄우지 않는다. 입력 UI가 키트 `List.Period`가 아니거나 숨겨져도 지킨다. 검색을 막는 검증은 제품 규칙(`validateDraft`)만 쓴다.
  - 기준일은 목록을 열 때·검색 제출·`reset()`에서만 새로 잡고 페이지·정렬 이동과 다시 그리기는 처음 날짜를 쓴다(자정을 지나도 표시·조회·다운로드 날짜가 같다). `reset()`은 입력과 주소를 선언한 첫 진입 상태(기본 기간 포함)로 한 번에 되돌리므로 프로젝트가 초기화 뒤 따로 이동하지 않는다. `List.Period`로 날짜를 고르면 선택도 직접 범위로, 모두 비우면 전체(기본 기간이 없으면 기본)로 바뀐다.
  - 키워드 입력 중 글자는 `keywordInput(name, choices)` 상태에 있고 초안과 수명이 같다(페이지·정렬 이동에는 남고 필터 교체·초기화에는 지워진다). 입력 중 글자는 `submit`·`blockedReason`의 검색 조건에 포함하지 않고 검색 뒤에도 유지한다. `add()`는 입력 하나를, `addMany(texts)`는 여러 값을 한 번의 초안 갱신으로 trim·중복 제거해 추가한다. 같은 이벤트에서 추가 후 `submit`도 최신 칩을 쓴다.
  - 같은 조건이면 재조회하고(진행 중인 요청이 있으면 합류한다), 다르면 URL을 바꾼다. `refresh()`는 선택 수명을 유지한 채 현재 조건을 다시 읽는다.
  - `validateDraft`가 실패하면 입력·URL·결과를 유지하고 새 조회를 하지 않는다.
- **선택지 확인:**
  - 선택지가 올 때까지 조회하지 않는다. 판정은 받은 선택지로 하므로 값만 바뀌면 선택지를 다시 요청하지 않는다.
  - 판정은 지금 상위 조건의 선택지로만 한다. 이전 상위 조건의 늦은 응답은 지금 판정에 들어오지 않는다(A→B→A).
  - 선택지에 없는 값은 버리는 replace를 한 번 한다. 단일 값은 그 필드와 묶음을 기본값으로, 배열은 없는 항목만 빼고 남는 항목이 없으면 기본값으로 한다(고정 목록의 항목 복구와 같은 규칙).
  - 선택지 조회 실패면 URL을 유지하고 조회를 보류하며 `resume`을 제공한다. 같은 선택지 query를 다른 곳(필터의 다시 시도)이 다시 받아도 보류가 풀린다.
  - 기본값도 무효이거나 같은 복구가 반복되면 자동 복구를 멈춘다(`check-stuck`).
- **조회 상태:** `idle`(조회 안 함: 첫 진입 보류·확인 보류, `resume` 있음), `pending`, `failed`, `empty`, `rows`.
  - `empty`는 `filtered`를 함께 준다: 확정 조건에 실제로 결과를 거르는 값이 있는가다(기본값과 다른가가 아니다. 기본 기간이 걸린 목록도 `filtered`). `listSearch` 칸은 종류로 판단한다: 검색어·서버 선택지는 비어 있지 않음, 다중 선택은 비어 있지 않고 전부 고른 것도 아님(전부 선택은 조건 없음), 단일 선택은 값 있음, 기간은 시작·끝 중 하나라도 있음(기간 기준만 있으면 아님). 페이지·보기 수·정렬은 거르지 않는다. 종류 정보가 없는 칸(`defineSearch`, `listSearch`에 직접 넣은 필드)은 값이 있으면(빈 문자열·빈 배열·null·undefined가 아니면) 건다. 기본값으로 걸린 값도 조건이다. registry `Result`는 `filtered`면 `messages.noMatches`, 아니면 `messages.empty`를 보인다. 검색을 눌러야 조회하는 목록의 조회 전 안내(`notSearched`)는 별개다.
- **응답 전체:** 목록 응답에 다른 필드(집계 등)가 함께 있으면 그 타입 그대로 `query`에 주고 `page`로 읽는다. 같은 조회를 따로 다시 읽지 않는다.
- **결과 출처:** `isCurrent`가 false인 행은 이전 조건이거나 사용자 검색 응답 대기 중인 결과다. 읽기용으로 계속 보이고 행·머리글 체크, 일괄 작업과 확인창 실행, 다운로드, `selection.run`을 막는다. 같은 조건의 `submit`도 응답 성공·실패까지 잠그며, 응답 뒤 잠금을 풀고 실패는 기존 실패 안내로 보인다. 목록에 들어오거나 다른 조건·페이지로 옮기면서 받아 둔 행을 먼저 보일 때는 `isCurrent`가 true여도 그 진입의 조회가 성공할 때까지 행·머리글 체크와 `selection.run`을 막는다(`selection.canSelect`가 false). 조회가 실패해도 풀지 않고 갱신 실패 안내의 다시 시도를 기다린다. 행의 선택과 무관한 검색결과 전체 다운로드는 막지 않는다. 캐시가 아직 유효해 조회가 나가지 않으면 바로 고를 수 있다. 진입 조회가 한 번 성공한 뒤 창 포커스 등 배경 재조회는 대기든 실패든 잠그지 않는다. 늦게 도착한 이전 조건 응답은 현재 결과·선택·상태를 덮지 않는다.
- **선택:**
  - 검색을 실행하면 같은 조건이어도 선택을 모두 비운다. 페이지·크기·정렬 변경도 비운다. 배경 재조회에서는 남은 행의 선택을 유지하고 사라진 행만 뺀다. `selectedIds`는 화면 행 순서다.
  - `selection.run`은 시작하는 순간의 ID 집합으로 실행한다. 실행 중 다시 부르면 두 번째 작업은 실행하지 않는다. 둘째 인자로 작업 설명(`ActionDescription`)을 넘기면 화면을 떠난 뒤 실패의 앱 알림에 실린다(web-kit-http 「실행 수명」).
  - `run`의 결과는 `{ completedIds, details? }`다(`details`는 화면에 보일 업무 결과). 같은 선택 수명에서 실제 성공 ID만 선택에서 뺀다. 실행 중 같은 조건 검색을 해도 새 수명의 선택에는 이전 실행의 `completedIds`를 적용하지 않는다. 거절은 throw하고 0건 성공은 빈 배열로 돌려준다. Promise resolve만으로 전체 성공을 추측하지 않는다.

- **일괄 결과 불확실:** 서버 반영 여부를 모르는 실패(`RequestFailure.resultUnknown`)면 `selection.run`이 재실행과 선택 변경을 잠근다. 응답 해석을 맡는 소비자도 이미 전송한 결과를 해석할 수 없으면 이 표식을 붙인다. `selection.recover()`는 현재 조건을 다시 조회하고 성공할 때만 잠금을 풀고 선택을 비운다. 조회 실패·확인창 재열기만으로 잠금을 풀지 않는다. 검색 변경도 그 자체로는 풀지 않는다(실행 수명을 연결한 앱에서 검색 변경이 새 방문이면 아래 「실행 수명」처럼 안내만 지워지고, 새로 받은 행부터 고를 수 있다). 복구 중 조회 문맥이 바뀌면 원래 주소로 돌아와도 이전 완료가 잠금을 풀지 않는다. `BulkAction`·`BulkSelectAction`은 확인 대신 재조회 동작과 안내를 표시한다. 일반 거절은 기존처럼 선택을 유지하고 재시도할 수 있다.

- **다운로드:** `useListDownload(list, { run })`은 누른 순간 대상(`{ kind: 'all', criteria }` 또는 `{ kind: 'selected', ids, criteria }`)을 고정해 `run`에 넘긴다. `criteria`는 마지막으로 확정한 조건이며 입력만 하고 검색하지 않은 초안은 들어가지 않는다. 진행 중 재실행, 이전 조건 결과를 보이는 동안(`isCurrent` 거짓), 선택 0건의 선택 다운로드는 시작하지 않는다(`blockOf`). 실패는 `state`에 남는다. 서버 요청 변환·파일 이름·저장·완료 안내는 `run` 안에서 소비자가 한다.
- **실행 수명:** 실행 수명을 연결한 앱(web-kit-http 「실행 수명」)에서 일괄 작업·다운로드는 방문이 바뀌어도 끝까지 간다. `selection.run`은 실행 중 방문이 바뀌었거나 앱이 실패를 직접 알렸으면(`'handled'`, 반영 여부 미확정 제외) `undefined`로 끝난다: 확인창은 닫히고 선택은 남는다. 현재 방문의 결과 창은 `BulkAction`·`BulkSelectAction`의 `resultDialog(result)`에서 정한다. 별도의 완료 콜백이 필요하면 `onCompleted(result)`를 쓴다. 두 콜백은 이 화면에 결과가 전달될 때만 불리므로 `run` 안에서 방문을 비교하지 않는다. 열어 둔 확인·거절·실패 안내와 다운로드의 실패 상태는 방문이 바뀌면 지워진다. 결과 불명의 실패 안내(`selection.failure`, 다시 조회 버튼)는 그 방문의 것이라 방문이 바뀌면 지워진다. 그래도 행을 고르고 실행할 수 있는 것은 **그 결과 불명 뒤에 서버에서 받은 행**뿐이다: 받아 둔 행(다른 검색의 캐시 포함)은 읽기용으로 보이고, 안내가 지워진 목록은 스스로 다시 받아 답이 온 뒤에 풀린다. 실행 중 방문이 바뀐 뒤 결과 불명으로 끝난 경우도 같다. 다운로드의 `run(target, step)`은 `step.signal`을 받는다: 시작한 로그인이 끝나거나 바뀌면 끊기므로 요청에 넘기고, 받은 파일을 쓰기 직전에도 `signal.aborted`를 확인해 이전 로그인의 파일을 저장하지 않는다(방문이 바뀌는 것으로는 끊기지 않는다).

## registry 목록과 제품 선언

`/list`의 `<ListProvider model={model}>`를 상태 전달의 기본으로 두고 registry `list`의 표시 wrapper와 부품을 조립한다. 각 부품에 `model` props를 직접 넘기는 방식도 허용하며 명시한 model을 우선한다. 복사본 `<List model={model}>` 안에 `List.Filter`·`FilterActions`·`FilterDetails`·`Text`·`Select`·`MultiSelect`·`Period`·`Keywords`·`Result`·`Table`·`Total`·`PageSize`·`SortSelect`·`Pagination`·`Actions`·`BulkAction`·`BulkSelectAction`·`Download`를 원하는 배치로 둔다. 부품은 context로 같은 상태를 읽으므로 필터를 위·왼쪽으로 옮겨도 조회·정렬·선택 연결을 다시 쓰지 않는다. 프로젝트 입력칸은 `useListField(name)`로 같은 초안에 연결한다.

- 여러 목록이 같은 검색 패널을 쓸 때는 화면에 `ListFilterLayout<typeof search.meta>` 모양의 배치를 둔다. 객체의 키가 칸 이름이고 선언 순서가 화면 순서다. 각 칸의 `section`(basic/detail)과 문구(칸 제목 `title`, 값별 문구 `valueLabels`)만 정하면 `listFilterLayout(meta, layout)`이 기본 칸·상세 칸을 나눠 낸다. 상세 칸의 `name`을 그대로 `List.FilterDetails names`에 넘긴다. 날짜의 실제 주소 키는 선언에서 읽고 보기 수·정렬은 표에서 다룬다. 서버 선택지 칸은 `serverChoices({ pattern, multiple })`로 ID의 모양(정규식이나 검사 함수)만 선언하고 `connectSearch`에서 같은 이름의 checks를 연결한다. 값은 서버 ID 그대로의 글자(단일 `string | undefined`, 다중 `string[]`)이고 주소 읽기·쓰기는 키트가 한다: 라우터가 숫자로 읽은 `?venue=7`과 옛 따옴표 주소 `?venue=%227%22`를 같은 `'7'`로 읽고, 다중은 정책 `choices` 형식(콤마면 `7,9`)에서 중복을 빼고 모양이 틀린 항목만 버린다(`7,7,bad` → `['7']`). 단일 값이 틀리거나 남는 항목이 없으면 기본값이다. 쓸 때는 숫자로 왕복해도 같은 글자인 안전 정수만 숫자로 써서 `?venue=7`처럼 따옴표 없이 남기고, `area:서울`·`007`·안전 정수를 넘는 숫자 모양은 글자 그대로 쓴다. 이 표현으로 담을 수 없는 특수 주소 형식만 직접 만든 주소 필드를 `serverChoices(field, { multiple })`로 넘긴다.
- `definePolicy`의 `keywords.maxTotal`을 주면 각 검색어 칸은 검색 제출 때 그 칸의 검색 대상 전체를 합산한다. 미추가 입력을 합친 뒤 한도를 넘으면 해당 칸에 `keyword-limit` issue가 남는다. 문구와 표시 위치는 소비자가 정한다. 주소를 열 때의 복구 규칙은 그대로다.
- `const L = List.of<typeof 검색선언>()`는 같은 실행 구현을 쓰며 검색어·다중 선택·기간의 이름/종류와 문구 누락, 정렬 문구·상세 칸 이름을 타입으로 검사한다. 검색 선언은 `model`의 타입만 import할 수 있다. 기존 `List`는 직접 options를 주는 조립을 계속 지원한다.
- `Period`/`PeriodFilter`의 `timeZone`·`now`는 생략할 수 있고 기본은 브라우저 시간대·호출 순간의 `new Date()`다. 넘기면 그 값을 쓴다. 요청 변환은 프로젝트가 같은 시간대를 명시하여 연결한다. 이 값으로 단축(`value` 이동 또는 `range(today)`)을 계산하고, 지금 기간과 같은 단축은 눌린 상태로 보인다. 보이는 오류 문구는 제품 검증 `validateDraft`가 그 기간의 시작 칸에 낸 문제 하나뿐이다(맞지 않는 기간은 검색할 때 기본값으로 돌아갈 뿐 문구를 띄우지 않는다). 일/월 이동은 달력 기준이며 월말을 보정한다.
- `Keywords`는 `keywordInput` 상태를 표시한다. 키 이벤트 연결은 복사본이 소유하며 패키지 바인딩은 input·items·submit·remove 동작만 제공한다. 기본 복사본은 Enter에 추가 후 검색을 연결하고 IME 조합 중 Enter는 무시한다. 빈 입력·중복 입력도 검색은 실행한다. 앱 전체에서 Enter를 「추가만, 입력에 구분자가 있을 때만 추가 후 검색」으로 하려면 `ListDefaults keywordEnterSearch="when-split"`을 준다(기본 `always`). [추가]는 추가만, [검색]은 검색만 한다. 추가 경로는 선언의 구분자(기본 `;`)로 나눈 조각을 trim하고 빈 조각·기존 중복을 버린다. 검색 대상을 바꿔도 입력 중이던 글자는 추가하지 않고 입력칸에 남아 새 대상으로 추가된다(대상을 잘못 고른 뒤 대상만 고치는 경우). 구분자가 있는 칸은 입력칸 아래에 `messages.keywordHint(구분자)` 안내를 보이고 입력칸과 연결한다. 프로젝트는 복사본에서 키와 구분 규칙을 바꾼다.
- `MultiSelect`는 `[]`를 제한 없음(전체 체크 표시)으로 쓰고 전부 고르면 `[]`로 접는다. `allLabel`을 주면 "전체" 칸을 둔다. `Select`는 빈 선택을 기본값이 없을 때 undefined로 둔다.
- `Result`는 조회 안 함·로딩·결과 없는 실패(재시도)·빈 결과를 그리고, 이전 결과를 보이는 중 실패하면 원인 · `messages.refreshFailed` 안내와 재시도를 위에 띄운다. 실패 문구는 `List renderFailure(failure, place)`가 고르고 null이면 그 자리에 아무것도 그리지 않는다(앱 경계가 이미 알린 401·403 등).
- 앱 맨 위에 `ListDefaults messages? renderFailure?`를 한 번 두면 모든 목록의 공용 문구·실패 문구가 된다(언어가 바뀌면 새 값으로 다시 그린다). 문구는 키트 기본 → `ListDefaults`(안쪽이 바깥 위) → `<List messages>` 순으로 키별로 덮고, 값이 `undefined`인 키는 덮지 않는다. `renderFailure`는 가까운 단계부터 묻고 `undefined`를 돌려주면 다음 단계(바깥 `ListDefaults` → 키트 기본 문구)로 넘긴다. `null`은 그리지 않고 `''`은 그 단계의 답이다(refresh에서는 원인 없이 안내만). `<List>` 밖에서 `model`을 직접 받은 부품도 앱 기본값을 쓴다.
- `Table`은 컬럼(`key`·`header`·`cell`·`sort`)·선택 칸 열(`selectionColumn`·`rowLabel`)·행 이동(`onOpen`, 클릭·Enter, 행 안 버튼 제외)을 받는다. 50행부터 보이는 행만 그린다(`@tanstack/react-virtual` peer). 머리글 정렬은 `toggleSort`다. 한 열이 여러 값을 함께 보이면(예: 수정일/등록일) `sort`에 키 여러 개(`['updatedAt', 'createdAt']`)를 준다: 그중 하나로 정렬 중이면 정렬된 머리글로 보이고 누르면 그 키의 방향만 바꾸며, 아니면 누를 때 첫 키로 정렬한다. 어떤 값을 한 열로 묶을지는 프로젝트가 정한다. `headerClassName`은 머리글(thead) 표면이며 일반·가상화 표에 똑같이 붙는다. 가상화 중에는 머리글이 스크롤 영역 위에 고정되고(기본 불투명 `bg-background`) 행이 그 밑으로 지나가므로, 배경을 바꾸려면 불투명한 색을 준다. 머리글 색을 바깥 선택자(`[&_thead]:…`)로 칠하지 않는다. `ResultTable`은 `Table`의 다른 이름이다.
- `Table` 밖에서 줄을 반복해 그리는 화면(표 안 입력, 메뉴 × 기능 체크 격자 등)에서 한 번의 조작이 일부 줄만 바꾸면, 줄 부품은 자기 값만 받고 `memo`로 감싼다. 줄 목록을 그리는 `map`이 바뀐 값 때문에 다시 실행되면 React Compiler를 켜도 줄 요소가 줄마다 새로 만들어져(컴파일러는 목록의 줄마다 요소를 따로 기억하지 않는다) 값이 그대로인 줄의 함수도 다시 실행된다. 조작 한 번에 다시 그린 줄은 `/testing/render-watch`의 `watchRenders('줄 함수 이름')`이 key로 세므로 화면 검사에 기대값으로 건다(걸린 시간은 실행 환경마다 흔들려 검사 기준이 되지 않는다). 이 입구는 검사 설정 `setupFiles`의 맨 앞에 둔다(React DOM보다 먼저 실행돼야 한다).
- `Total`은 이전 조건 결과를 보이는 동안 '…'이다. `Actions`는 그 동안 안의 쓰기 버튼을 통째로 잠근다.
- `BulkAction`은 registry `dialog`의 `ConfirmDialog`로 확인을 받으므로 앱 맨 위의 `DialogDefaults`가 필요하다([web-kit-form의 앱 기본 문구](../web-kit-form/SKILL.md#앱-기본-문구)). 확인 당시 결과와 선택이 바뀌면 실행하지 않는다. 실패는 확인창 안에만 남고(확인창 밖 버튼 옆에는 쓰지 않는다) 선택은 유지된다. 진행 중에는 확인창 실행 버튼 안에 스피너가 선다. 실패 뒤 실행 버튼은 키트가 정한다(`useBulkConfirmation`의 `afterFailure(canSendAgain)`): ① 반영 여부를 모르는 실패는 앱 판정과 상관없이 [목록 다시 조회]만(재조회 성공 전 같은 일괄 변경을 다시 보내지 않는다) ② 요청이 나간 뒤 실패는 앱이 `DialogDefaults confirmation.canSendAgain` 한 곳에서 선언한 판정이 거절하면 실행 버튼을 빼고 [닫기]만 두고 초점을 [닫기]에 둔다. 허용하거나 선언하지 않았으면 같은 요청을 다시 보낼 수 있다([web-kit-form의 실패 뒤 버튼](../web-kit-form/SKILL.md#앱-기본-문구)). 결과 불명 안내(`messages.resultUnknown`)와 실패 문구가 같은 글이면 한 번만 보인다(글이 같을 때만 같은 문구로 본다). 성공 ID 해석·업무 거절 조건은 소비자가 반환한다.
- `BulkAction`·`BulkSelectAction`의 선택 입력: 확인창 본문 `confirmMessage`, 업무상 거절 사유 `refusalReason`(있으면 실행하지 않고 보인다), 결과 창 내용 `resultDialog`, 결과가 이 화면에 전달될 때 한 번 부르는 `onCompleted`.
- `BulkSelectAction`은 값 하나를 골라 선택 행에 적용하는 일괄 작업(상태 변경 등)이다. `options`(선택지)·`placeholder`·`selectLabel`·`defaultChoice`·`run(ids, choice)`·`refusalReason?(ids, choice)`·`confirmMessage?(ids, choice)`를 받고 선택 칸·실행 버튼·확인창을 한 묶음으로 그리며, 이전 조건 결과를 보이는 동안 묶음 전체가 잠긴다. 확인창을 여는 순간의 행 id와 고른 값을 함께 고정해 업무 확인·실행·문구에 쓰고(`useBulkConfirmation`의 `choice`), 값 없이 누르면 실행하지 않고 `noChoiceMessage`(없으면 `messages.chooseValue`)를 보인다. 성공 뒤에도 고른 값은 남는다. 확인 당시 결과·선택 변경 무효화·실패 선택 유지·중복 실행 방지는 `BulkAction`과 같다. 권한·서버 호출·부분 성공 의미는 소비자가 `run`의 반환으로 정한다.
- 일괄 작업 결과(`onCompleted`·`resultDialog`가 받는 값)는 `{ requestedIds, completedIds, details? }`다. `requestedIds`는 확인창에 고정해 요청한 행이고(키트가 채운다), `completedIds`·`details`는 업무 `run`이 돌려준 값이다. 요청 건수를 `run`의 결과에 따로 싣지 않는다.
- 같은 방문에서 서버가 확정한 일괄 작업 결과는 `resultDialog(result)`에서 안내할 수 있다. `{ title, body }`를 돌려주면 실행 확인창이 같은 창에서 결과 창으로 바뀌고, [확인]으로 닫으면 초점을 받을 수 있는 실행 버튼으로 포커스를 돌려준다. 반환값이 없으면 창을 닫는다. 언제 창을 보일지와 문구·토스트는 앱이 정한다. 이때 업무가 해석한 결과를 쓰고, 갱신으로 사라질 수 있는 선택 행에서 사유를 다시 계산하지 않는다. 방문이 바뀌면 열린 결과 창은 지우고 늦은 결과는 표시하지 않는다.
- `Download`는 `useListDownload` 결과를 받아 종류 선택·버튼을 그리고, 진행 중에는 버튼 안 글자 앞에 스피너를 둔다(숨김 문구·상태 영역은 프로젝트가 정한다). 실패는 `control.state`(`failed`)에 원인과 함께 남기고 버튼 옆에는 쓰지 않는다. 앱이 요청 실패 처리(`onFailure`의 `place: 'download'`)로 알린다.
- 요청을 보내기 전에 막은 일(고른 행 없음·바꿀 값 없음·`refusalReason`의 거절·다운로드 종류 없음)을 알리는 방식은 앱 맨 위 `ListDefaults refusal`로 한 번 정한다. 기본 `inline`은 고른 행이 없으면 일괄 작업 버튼을 잠그고 그 밖의 거절은 버튼 옆 글로 보인다(요청 전 거절만이다. 요청이 나간 뒤 실패는 버튼 옆에 쓰지 않는다). `alert`는 버튼을 잠그지 않고 누르면 요청 없이 알림 창(registry `dialog`의 `AlertDialog`) 하나로 사유를 보이며, [확인]은 창과 열려 있던 확인창을 닫고 선택·고른 값은 그대로 둔다. 문구는 `messages.selectRows`·`chooseValue`(또는 `noChoiceMessage`)·`chooseDownloadKind`·`refusalTitle`이다. 요청이 나간 뒤의 실패는 어느 방식이든 확인창 안(다운로드는 `control.state`와 앱 알림)에 남는다. 화면마다 버튼 잠금을 풀거나 알림 창을 따로 띄우지 않는다. 연결 hook(`useBulkConfirmation`·`useListDownloadBinding`)은 보이는 방식을 받지 않고 값만 돌려준다: `locked`(지금은 실행할 수 없음: 이전 결과 표시 중·실행 중·반영 여부 확인 필요), `unavailable`(눌러도 요청 없이 거절될 이유: 고른 행 없음·다운로드 종류 없음), `refusal`(요청 없이 거절한 이유, 일괄 작업은 `{ reason: 'no-selection' }` 또는 `refusalReason`이 돌려준 사유 `{ reason: 'refused', message }`), 일괄 작업의 `failure`(요청이 나간 뒤 실패), `dismiss`. 잠글지(`unavailable`이면 잠금) 눌렀을 때 알릴지는 복사본이 `ListDefaults refusal`을 보고 고른다.
- `FilterDetails names`는 접힌 필터 칸의 **칸 이름**이다(다른 부품의 `name`과 같은 이름. 기간 칸은 `period` 하나이고 시작·끝·기준 주소 키는 선언에서 푼다, 직접 선언한 칸은 그 이름). 처음에는 닫히고, 그 칸들에 걸러 내는 확정 조건이 있을 때만 펼친 채 시작한다. 안의 칸은 처음 펼칠 때 그린다: 접힌 상세의 서버 선택 칸은 첫 진입에 선택지를 조회하지 않고, 펼치면 조회한다. 한 번 그린 칸은 다시 접어도 남는다(초점·조회 캐시를 흔들지 않는다). 펼친 채 시작하면 처음부터 그린다. 주소에 값이 있는 선택 칸의 주소 확인(검색 필드 `check`)은 상세가 접혀 있어도 지금처럼 조회한다. 접힌 영역 자체는 늘 문서에 있어 펼침 버튼의 `aria-controls` 대상이 있다(`useListDetailsBinding`의 `rendered`). 판단은 빈 결과의 `filtered`와 같은 칸 규칙이다(기간 기준만 있으면 닫힘, 종류 정보가 없는 칸은 값이 있을 때. 기본값으로 걸린 값도 조건이라 펼친다). 선언에 없는 이름·페이지·정렬 칸과 주소 키는 실행 때 오류이고, `List.of<typeof 선언>()`는 타입에서도 거절한다. `Table`의 열 `sort`는 선언한 정렬 값만 받는다. 자기 배치 부품으로 감쌀 때는 `ListColumn<Row, 정렬 값>`으로 같은 검사를 잇는다.
- 문구는 `ListDefaults`·`messages`, 모양은 프로젝트 shadcn 테마 변수·`className`·좁은 표시 입구(`Table headerClassName`, `FilterDetails triggerClassName`, `BulkSelectAction selectClassName`)·복사본의 Tailwind 클래스로 바꾼다. 표시 입구는 모양만 바꾸고 동작·접근성 연결은 그대로다. 선택 칸(`Select`·기간 기준·검색어 대상·정렬·페이지 크기·다운로드 종류)은 shadcn Select, 체크는 shadcn Checkbox다.
- `captureListReturn`/`resolveListReturn`은 목록 주소의 검색·hash를 보존하고 같은 목록 경로에서만 복귀한다. 앱 안 경로 판정은 루트 `safeAppPath`와 같다([web-kit-http](../web-kit-http/SKILL.md)). 조회 결과 출처(`isCurrent`)와는 다른 책임이다.

특수 표현은 루트의 `checkboxTreeSelection`·`validateDateRange`, `/list`의 `activateTableRow`와 연결 hook, registry `checkbox-tree`·`filter-error`를 사용한다. 서버·권한·업무 계산을 공용 UI 안으로 옮기지 않는다.

## 날짜 검색의 절대시각 경계

루트의 `calendarDayBounds(date, timeZone)`는 달력 날짜와 명시한 시간대에서 `start`·`endExclusive`(epoch milliseconds)를 구한다. 공개 타입은 [calendar-day.ts](../../src/calendar-day.ts), 소비 예는 [날짜 경계 검사](../../references/apps/starter/src/shared/lib/calendar-day.test.ts.txt)에 있다. 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

- 정상 날짜는 해당 날짜 시작부터 다음 날짜 시작까지다. 자정이 두 번 있으면 첫 발생, 자정이 사라지면 전환 후 첫 유효 순간을 쓴다. 날짜 전체가 없으면 `nonexistent-date`이며 다른 날짜로 바꾸지 않는다.
- 잘못된 달력 날짜는 `invalid-date`, 잘못된/빠진 시간대는 `invalid-time-zone`이다. 반환 실패를 프로젝트 검증·조회 오류 정책에 연결한다. 키트는 실패를 넓은 조회로 바꾸지 않는다.
- 시간대 선택(브라우저/사용자/시설), 표시 형식, 프리셋 목록, 서버 필드명·종료 포함 여부·초/밀리초 정밀도는 프로젝트가 소유한다. 키트 반환값은 서버 전송값이 아니다.
- 달력 이동·월말 보정은 기존 `shiftCalendarDate`, 기간 쌍 검증은 `validateDateRange`를 재사용한다. `endExclusive - 1초` 같은 서버 정책은 계산 함수에 넣지 않는다.

## 확인 방법

실제 조립 예: [apps/starter/src/shared/ui/web-kit/checks/list-ui.test.tsx](../../references/apps/starter/src/shared/ui/web-kit/checks/list-ui.test.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

registry 항목을 채택하면 함께 설치한 검사 연결 파일을 자기 단위·브라우저 CI에서 실행하고 `web-kit-check`를 필수 단계로 둔다. starter 통과로 대신하지 않는다. 실제 사용 UI와 검사 대상의 일치는 별도 검토로 판정한다. 설치·결과 파일 연결은 [소비 안내](../../docs/checking.md)를 따른다.

화면에서 다음을 관찰한다.

- 잘못된 URL 한 필드만 복구되고 다른 값은 유지된다. 기간·고정 목록 값·서버 선택지 값 각각에 없는 값을 넣어 본다.
- 검색할 때 맞지 않는 입력(한쪽만·역순·없는 날짜의 기간, 선택지에 없는 값)은 그 칸만 기본값으로 돌아가고 나머지 조건으로 URL이 바뀌고 요청이 나간다. 검색이 막히는 것은 제품 검증(`validateDraft`)이 실패할 때뿐이며, 그때는 URL·요청이 생기지 않는다.
- 선택지 확인 중에는 요청이 0건이다.
- 이전 결과 행은 선택할 수 없고 총건수는 '…'이다.
- 일괄 작업·다운로드는 누른 순간의 ID·확정 조건으로 실행된다. 입력만 한 필터는 다운로드 요청에 없다.
- 기간 입력칸을 바꾸거나 숨겨도 역순 기간은 그 쌍만 기본값으로 돌아간 채 요청에 들어간다(역순 값은 요청에 없다). 추가하지 않은 키워드는 요청에서 빠지고 입력 칸에 남는다.

최종 URL의 키·값·인코딩은 실제 요청에서 확인한다.

## 이름 있는 부품과 공용 선택

새 화면은 `/list`의 `ListProvider`·`useListModel`·`useListField`와 registry `list`의 `FilterPanel`, `FilterActions`, `TextFilter`, `ChoiceFilter`, `PeriodFilter`, `ListResult`, `ResultTable`, `PageSize`, `Pagination`으로 조립할 수 있다. 복사본의 기존 `List.*` 표기와 같은 상태·구현을 쓴다. `useListFilterBinding`·`useListPeriodBinding`·`useBulkConfirmation` 등 패키지 연결 hook의 반환값을 표현에 연결하며 순서를 다시 구현하지 않는다. 화면은 제목·필터·업무 작업·결과로 읽히도록 나누고 열 선언과 요청 변환은 해당 책임에 둔다.

### 고정 선택지와 서버 선택지 고르기

| 선택지의 출처·표현                            | 사용할 칸                        | 선언 자리                                                                         |
| --------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| 준비된 평면 목록의 단일·다중 선택             | `List.Select`·`List.MultiSelect` | 화면은 `options`, 검색 필드는 허용값 schema. 이 칸들은 `check`를 구독하지 않는다. |
| 준비된 트리·그룹 또는 표시 모양을 고르는 선택 | `List.Choice`(`ChoiceFilter`)    | 화면은 `nodes`, 검색 필드는 허용값 schema                                         |
| 서버 응답으로 표시와 URL 허용값을 함께 확인   | `List.Choice`(`ChoiceFilter`)    | 검색 필드의 `check`; 화면은 필드 이름과 문구·표시 설정                            |

서버 선택지는 두 자리에 연결한다: 검색 선언 필드의 `check`에 api의 선택지 조회(`options: () => queryOptions`)와 칸에 보일 선택지(`tree`, 평면 목록도 `{ value, label }` 배열로 만든다)를 두고(허용 값은 `tree`의 끝 항목이다. `connectSearch` 밖 `defineSearch` 필드의 `check`는 `allowed`를 직접 준다), 화면의 `ChoiceFilter`에는 그 필드의 `name`과 문구·표시 설정만 준다. 선택지 표시와 URL 허용값 확인은 같은 조회 결과를 쓴다.

1. feature `api/`에서 선택지 `queryOptions`를 만든다. 요청·응답 변환·query key·취소 signal·캐시 수치는 프로젝트가 소유한다.
2. feature `model/list/`의 검색 선언 필드 `check`에 그 query를 주는 `options`, 표시 이름과 값을 만드는 `tree`(선택지가 평면이어도 필요하다. 없으면 칸에 선택지가 보이지 않는다)를 연결한다. `connectSearch` checks라면 URL 허용 값은 `tree`의 끝 항목이므로 같은 목록을 `allowed`로 다시 만들지 않는다. `defineSearch` 필드의 `check`는 지금처럼 `allowed`도 준다(필수). 상위 필터에 따라 선택지가 달라지면 `parents`에 상위 필드 이름을 적고, query key에도 해당 상위 값을 포함한다.
3. 화면의 `ChoiceFilter`는 `name`과 문구·표시 설정을 받는다. 같은 선언을 URL 확인과 칸이 구독하므로, 화면에서 별도 조회·로딩·오류·재시도를 조립하지 않는다. 기존 선택값을 확인하는 동안 목록 조회를 보류하고, 선택지 조회 실패에는 URL을 유지하며 칸의 재시도로 재개한다. 확인할 값이 없으면 목록과 선택지 조회는 함께 시작할 수 있다.

목록 옵션을 받기 위한 기본 `loader`는 두지 않는다. 조회 상태는 목록 flow와 선택지 선언이 소유한다([route 역할](../web-kit-structure/SKILL.md#route-파일)). 진입 시 사전 조회가 필요하다는 근거가 생기면 같은 query 캐시를 쓰는 최적화로 별도 판단하며, 필터 변경·URL 확인의 소유권은 유지한다.

### Choice의 값과 준비 상태

registry `choice`는 `/choice`의 `useChoiceBinding`을 쓴다. 이를 쓰는 `ChoiceFilter`(`List.Choice`)는 단일/다중을 같은 트리로 표현한다. 다중 값은 leaf ID 배열이며 부모는 삼상태다. `appearance`를 바꿔도 값·검색 수명은 같다. 다중이고 필수가 아니며 서버 검색이 아닌 `List.Choice`는 필터 규칙을 따른다: 빈 선택은 제한 없음이라 전체와 모든 선택지가 체크로 보이고, 모두 고르면 `[]`로 접힌다(`listChoiceValue`). 마지막 선택을 해제하면 빈 배열로 저장되어 전체와 모든 선택지가 다시 체크로 보인다(`commitFilterSelection`). 이 제한 없음 상태에서 `allLabel`을 주면 칸의 요약(드롭다운·메뉴 버튼 글자)은 고른 이름을 잇지 않고 `allLabel`(예: 「전체」)이다. 일부만 고르면 고른 이름이다. 규칙의 `unrestricted(value)`가 판정하고 registry가 `Choice`의 `unrestricted`로 넘긴다. 폼의 다중 선택(`Form.Choice`)은 모두 골라도 이름을 잇는다(제한 없음 상태가 없다). 평면 `MultiSelect`도 같은 규칙이며, 필수 칸이면 둘 다 명시 선택(빈 값=미선택)으로 쓴다. 서버 검색(`search`) 모양은 검색 결과를 가지(그룹) 제목과 그룹 체크로 묶어 보이며, 그룹 체크는 지금 보이는 그 그룹의 leaf만 켜고 끈다.

- 직접 준 `nodes`는 준비된 고정 전체 선택지다. 선택지 밖 값은 표시·초안·[검색] 제출에서 정리한다. URL·진입 요청의 허용값은 별도로 검색 필드 schema 또는 `check.allowed`가 맡는다.
- `check`를 쓰면 같은 query의 로딩·실패 중에는 초안을 보존하고 성공 뒤 정리한다. 상위 `check.parents` 값이 바뀌면 하위 초안을 기본값으로 정리한다.
- 서버 `search` 함수가 돌려주는 일부 검색 결과는 전체 선택지가 아니다. 결과 밖 기존 선택을 유지하며, URL의 `check.allowed` 확인·복구 규칙은 그대로 적용한다. 일부 결과를 전체 허용값으로 취급하지 않는다.

검색 필드 `required: { message, when? }`는 필수 별표와 실행 차단의 같은 근거다. `when`은 현재 조건을 받아 조건부 필수를 정하며 `message`는 프로젝트 문구다. 비어 있으면 검색 버튼은 `aria-disabled`와 안내를 보여 키보드로 닿을 수 있고, Enter·직접 submit·URL 진입도 빈 조건으로 요청하지 않는다. 상세 필터 오류가 생기면 상세 구역을 펼친다. 직접 그리는 칸도 `useListField`의 required/value/set/issues를 쓴다.

`Choice`의 단일 선택 해제는 `clearLabel`을 지정했을 때만 제공한다. `placeholder`만으로 해제를 허용하지 않는다. 서버 검색 함수가 다시 만들어져도 진행 중 검색은 유지한다. 검색 범위가 상위 값에 따라 달라지면 `searchKey`에 해당 원시 값 배열을 전달해 이전 검색을 취소하고 다시 조회한다.

목록 주소 연결은 `connectSearch`의 `initialSearch`로 즉시 조회(기본 `immediate`)와 검색 후 조회(`manual`)를 고른다. 직접 `defineSearch`를 쓰면 `gated: true`가 검색 후 조회다. 두 방식 모두 같은 useList와 registry list를 쓴다. 화면 검사는 검색 조건 없는 주소로 진입한 뒤 요청 수(즉시 조회 1건, 검색 후 조회 0건 → [검색] 뒤 1건)를 센다. 이미 검색한 주소(`searched=true`가 있는 URL)로 들어오면 검색 후 조회도 진입 때 바로 조회한다.

선택 설치의 검사 연결은 `/testing/unit/list`를 쓴다. `blocking-progress`도 설치한 경우 registry 연결이 `/testing/unit/combinations`로 실제 덮개 복사본과의 기존 조회 조합 검사를 추가한다. 패키지와 함께 검사 연결 파일·설치 기록을 새 원본에 맞춰 갱신한다.


조회 범위가 주소에 있으면 `connectSearch(declaration, { scope: raw => …, initialSearch: 'manual' })`에 범위 키만 담은 정규 주소 객체를 만드는 함수를 넘긴다. 범위는 검색 칸과 searched를 쓰지 않고 같은 주소를 다시 읽어도 같아야 한다. 범위만으로는 검색을 시작하지 않는다. route는 `...connected.route({ guard })`를 쓰고 `connected.split(Route.useSearch())`의 listSearch를 목록에 준다. 검색·초기화 이동에는 scope를 함께 싣는다. 경로 값 또는 범위가 바뀌면 화면을 새로 열고 같은 범위의 검색 변경은 화면을 유지한다.

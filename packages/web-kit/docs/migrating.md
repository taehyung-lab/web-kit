## 12.0.0-rc.20

목록 전체 오류와 문구를 고르지 않은 서버 필드 오류가 화면 코드와 검증 코드에 기대지 않는다.

- registry `Form.Array`의 `rows`에 `errors` 대신 `message`(폼 `formatError`를 거친 목록 전체 오류 문구, 없으면 `undefined`)가 온다. `{변환(rows.errors)}`를 `{rows.message}`로 바꾼다. 타입 `FormArrayRowsView`는 `form.tsx`에서 내보낸다. 부품 없이 쓰는 `FormArrayField`의 `rows.errors`는 그대로다.
- 폼 문구(`FormMessages`)에 `fieldInvalid`가 늘었다: 앱 `formatError`가 서버 필드 오류에 `undefined`를 돌려주거나 `formatError`가 없을 때 칸 아래 문구다(이전에는 검증 코드가 그대로 보였다). `FormDefaults messages`에 다국어 문구를 더한다. 기본 한국어는 '입력 값을 확인해 주세요.'다.
- `useFormRootBinding(editor, protect, formatError, fieldInvalid)`: 넷째 인자(문구)가 필수가 되었고 `protect` 기본값이 없어졌다. registry `Form`만 부르므로 복사본을 갱신하면 된다.

## 12.0.0-rc.19

서버 필드 오류(`RequestFailure.fieldErrors`)는 저장 폼에 연결(`fieldError`)이 없어도 서버 경로와 같은 폼 경로의 칸에 붙는다. 칸에는 문구 대신 검증 코드가 놓이고, 앱 기본값의 `formatError`가 `serverFieldError(errors[0])`(`/form`)로 읽어 문구를 고른다.

- 앱의 `FormDefaults formatError`에서 `serverFieldError(errors[0])`가 있으면 검증 코드별(또는 공통) 문구를 돌려준다.
- `fieldError`는 경로가 다른 필드만 남긴다. `{ field }`만 돌려주면 경로만 바꾸고 문구는 앱 기본이다. `message`를 주면 그 문구다(이전과 같다). `null`을 돌려주면 붙이지 않고 폼 수준에 남긴다.
- 요청 변환이 이름을 바꾸거나 같은 이름에 다른 칸의 값을 싣는 폼(예: 요청 `status` ← 폼 `deviceStatus`, 요청 `enabled` ← 폼 `status`), 줄을 걸러 보내는 배열은 올리기 전에 대응이나 `null`을 적는다. 적지 않으면 같은 이름의 다른 칸에 오류가 붙는다.
- 배열 오류(`rows.errors`)를 화면이 직접 그리면 앱 `formatError`와 같은 변환을 쓴다. 번역 참조만 푸는 함수는 서버 오류에 빈 값을 돌려준다. `rows.errors`를 그리지 않는 배열은 배열 이름(예: `grades`) 오류에 `null`을 돌려 폼 수준에 남긴다. 붙이면 칸에 붙은 것으로 세어 폼 수준 한 줄도 숨는다.
- 앱 `formatError`가 서버 오류에 `undefined`를 돌려주면 검증 코드가 보인다.
- 이전에 `fieldError`가 `undefined`를 돌려 폼 수준 한 줄로만 알리던 오류도, 같은 경로의 칸이 화면에 있으면 이제 그 칸에 붙는다. 칸이 없거나 숨었거나 고칠 수 없거나 제출 뒤 값이 바뀌었으면 전처럼 폼 수준에 남는다.

## 12.0.0-rc.18

버튼 동작의 진행 표시를 버튼 안으로 옮긴다. 저장·확인창·다운로드·[목록 다시 조회] 버튼이 진행 중이면 그 버튼 안 글자 앞에 스피너만 돈다(`ButtonProgress`). 버튼은 전처럼 잠기고 접근성 이름은 바뀌지 않으며, 낭독용 문구는 프로젝트가 정한다. 다운로드 실패는 `control.state`에만 남고 버튼 옆 문구로 보이지 않으며, 일괄 작업 실패는 확인창 안에만 남는다(요청 전 거절의 `inline` 방식 글은 그대로다). `Pending`은 단독 부품으로 남는다.

- registry `dialog`·`form`·`list`·`pending` 복사본을 새 원본과 비교해 올린다(A/B/C 비교).
- 쓰지 않게 된 문구 키를 지운다: `ListMessages.downloading`·`downloadFailed`, `FormMessages.saving`, `DialogLabels.pending`(`defaultDialogLabels` 포함), `ConfirmDialog`·`AlertDialog`의 `pendingLabel`. 앱의 `Required<…>` 문구 객체에서도 뺀다. 인증 화면의 `labels.pending`은 다른 용도라 그대로다.
- 버튼 이름을 정확히 맞춰 찾던 앱 검사는 바꿀 일이 없다. 진행 중에도 이름이 같다.
- 버튼 옆 진행 표시(`role="status"`)나 다운로드 실패 문구를 보던 앱 검사는 새 요구(스피너가 버튼 안에 있고 버튼이 잠긴다)로 바꾼다.

# 시험판에서 옮겨 오기

## 12.0.0-rc.17

패키지만 갱신한다. 이번 진입에서 새 응답을 확인한 뒤에만 내용을 사용할 때 [단건 조회](../skills/web-kit-record/SKILL.md)의 `initialData: 'require-fresh'`를 선택한다. 기존 호출과 UI 복사본은 그대로 쓴다.

## 12.0.0-rc.16

적합성 검사 `choice-summary-label`의 검색 모양 단언이 요약 글자 대신 낭독 영역(aria-live)을 본다. 칸 안 꼬리표처럼 고른 값을 여러 자리에 보이는 복사본에서 같은 글자를 두 번 찾아 실패하던 것을 바로잡는다. 동작 변경은 없다.

## 12.0.0-rc.15

`/booster-backend`에 실패 상태가 더해졌다(선택, 결정 0016). 기존 동작은 바뀌지 않는다. BoosterLab 백엔드를 쓰는 프로젝트가 세부 코드(`data.code`) 판정을 옮길 때만 아래를 따른다.

- 직접 만든 `data.code` 읽기 규칙을 `springEnvelope(table, { detailCode: boosterDetailCode })`로 바꾼다.
- 결과 코드 목록 × 세부 코드 목록으로 비교하던 판정(선언하지 않은 교차 조합까지 맞다고 본다)을 `boosterFailureStates([{ status, result, detail, state, messageKey }])` 한 표로 옮긴다. HTTP 상태도 열쇠라 403으로 오는 세부 코드도 선언할 수 있다.
- 같은 응답이 요청마다 다른 사실이면 그 요청을 선언하는 자리에서 `states.forRequest([...])`로 상태를 정한다. 화면이 문구만 바꿔 덮지 않는다.
- 화면은 `stateOf`로 다음 동작을, `messageKeyOf(failure, { place, otherwise })`로 문구를 고른다(자리 문구 → 상태 기본 문구 → 결과 코드 문구 → `otherwise`). 상태는 실패의 종류를 바꾸지 않으므로 403 처리(권한 창 등)는 그대로 kind로 갈린다.

## 12.0.0-rc.14

선택 칸 leaf에 `summaryLabel`(선택)을 더한다. 펼친 목록은 `label`을, 닫힌 칸 요약과 선택 칩은 `summaryLabel`(없으면 `label`)을 보인다. 가지 제목 아래에서는 짧은 이름으로 충분하지만 닫힌 칸에서는 어느 가지인지 함께 보여야 할 때 준다. 주지 않으면 동작이 같으므로 옮길 일은 없다. registry 복사본은 바뀌지 않는다.

## 12.0.0-rc.13

소비 프로젝트가 registry 복사본에 직접 만들던 공통 동작(배열 줄 추가·Enter, 실패 뒤 버튼, 폼 칸 접근성·선택지 정리)을 원본으로 옮기고, 서버 선택지 칸의 주소 처리를 키트가 맡는다. registry `form`·`dialog`·`list`·`choice`를 갱신하고 복사본의 같은 수정은 지운다. 새 동작 대부분은 앱이 선언할 때만 켜진다(`arrayRowEnter`, `canSendAgain`, 빈 다중 목록 필터의 `allLabel` 요약). 선언 없이 바뀌는 것: `Form.Select`의 선택지 밖 값 정리, 필수 문구 `noOptions`, `List.FilterDetails` 안 칸은 처음 펼칠 때 그림(접힌 칸을 찾던 검사는 먼저 펼친다), 이미 `List.Choice`(다중)에 `allLabel`을 주던 목록 필터는 빈 값 요약이 이름 나열에서 그 글자로 바뀜, 일괄 확인창은 같은 실패·결과 불명 문구를 한 번만 보임.

### 검색

**서버 선택지 칸을 값 모양으로 선언한다(선택).**

`serverChoices(직접 만든 SearchField, { multiple })` 대신 `serverChoices({ pattern, multiple })`를 쓰면 키트가 주소를 읽고 쓴다.

- 라우터가 숫자로 읽은 ID와 글자 ID를 같은 글자로 받는다.
- 다중 칸은 정책 형식(콤마)에서 중복과 모양이 틀린 항목만 뺀다.
- 안전 정수 ID는 따옴표 없이(`?id=7`) 쓰고, 그 밖의 값은 글자 그대로 쓴다.
- 칸 값 타입은 단일 `string | undefined`, 다중 `readonly string[]`이다.
- zod `union([string, number]).transform(String)`과 손으로 쓴 `encode`를 지운다.
- 따옴표가 붙은 옛 주소(`?id=%227%22`)도 그대로 읽고, 진입할 때 `?id=7`로 바뀐다.
- 특수 주소 형식이 필요한 칸만 기존 형태를 유지한다.

**`connectSearch` checks의 `allowed`를 생략할 수 있다.**

- `tree`만 주면 허용 값은 트리의 끝 항목(`treeLeaves`)이다.
- `allowed`와 `tree`가 같은 ID 목록을 만들고 있었다면 `allowed`를 지운다.
- 표시하지 않는 값까지 허용해야 하는 칸만 `allowed`를 남긴다.

### 목록·확인창

**실패 뒤 버튼(확인창·일괄 작업 확인창).** 복사본에서 실패를 보고 [닫기]만 남기던 계산(`closeOnly`를 `state.completed`·`recovery`로 직접 판정)을 지운다. 앱 맨 위 `DialogDefaults`에 `confirmation={{ …, canSendAgain }}`를 한 번 선언한다(`canSendAgain(failure)`: 요청이 던진 실패를 받아 같은 요청을 다시 보내도 되면 true). 키트가 순서대로 정한다: 일괄 결과 불명 → [목록 다시 조회], 완료 처리만 실패 → 완료 다시 시도, 판정 거절 → [닫기]만(초점 이동), 허용 → 다시 시도. 선언하지 않으면 기존처럼 늘 다시 시도다. 상태가 필요한 화면은 `/dialog`의 `confirmationAfterFailure(state, canSendAgain)`, 일괄 작업은 `useBulkConfirmation().afterFailure(canSendAgain)`를 쓴다. 일괄 확인창은 결과 불명 안내와 실패 문구가 같은 글이면 한 번만 보인다.

**접힌 상세 검색.** `List.FilterDetails` 안의 칸은 처음 펼칠 때 그린다. 접힌 칸을 DOM에서 바로 찾던 검사는 먼저 [상세 검색]을 펼친다. 직접 만든 상세 영역은 `useListDetailsBinding`의 `rendered`로 같은 동작을 얻는다.

**빈 다중 목록 필터의 요약.** 목록 검색에서 빈 다중 선택 칸을 「전체」로 보이려면 `List.Choice`에 `allLabel`을 준다. 값이 비어 제한 없음이면 요약이 `allLabel`이고 일부만 고르면 이름이다. 직접 `Choice`를 쓰는 목록 필터는 `listChoiceValue(...).unrestricted(value)`를 `Choice unrestricted`로 넘긴다. 폼 다중 선택은 바뀌지 않는다.

### 폼

#### 폼: 배열 줄 추가와 줄 안 Enter
- 빈 줄을 더하는 [추가] 버튼은 `rows.append(빈줄)` 대신 `<Form.Array add={() => appendRow(editor.form, name, 빈줄())}>`와 `onClick={rows.add}`로 바꾼다. 상한·새 줄 첫 입력칸 초점을 키트가 맡는다. 추가 전 업무 검사(같은 이름 등)는 `checkAdd={(items) => 거절 ? { field, message } : undefined}`로 준다. 거절 칸 오류·초점은 키트가 맡는다.
- 줄 안 글자 칸의 Enter로 새 줄을 더하는 제품은 앱 맨 위 `FormDefaults`에 `arrayRowEnter="add"`를 한 번 준다(배열마다 적지 않는다). 생략하면 이전처럼 폼 제출이다.
- 복사본에 직접 만든 Enter 가로채기·`checkAdd`·초점 코드는 지운다. `FormArrayRows`를 직접 만드는 mock은 `add`·`scope`를 더한다.
- 부품 없이 `FormArrayField`를 쓰면 `add`·`checkAdd`·`rowEnter`를 넘기고 줄을 감싼 요소에 `{...rows.scope}`를 펼친다. 칸은 `useFormArrayAddIssue(name)`로 거절 문구를 읽는다.

#### 폼: 문구와 선택 칸
- `FormMessages`에 `noOptions`(필수)가 생겼다. 자체 문구를 넘기는 앱은 추가한다(한국어 기본 `defaultFormMessages.noOptions` = '선택지가 없습니다.'). 선택지 밖 값을 뺐다고 칸 아래에 알리려면 선택 문구 `choiceCleared: (count) => …`를 준다.
- `Form.Select`도 `Form.Choice`처럼 준비된 선택지 밖 값을 빈 칸으로 보이고 제출에서 뺀다(제출 값 `''`). 목록 밖 값을 그대로 보내야 하는 칸은 그 값을 `options`에 넣는다. 받는 중·실패 동안은 값이 유지된다.
- 새 공통 prop: `labelHidden`(라벨만 화면에서 숨김), `notice`(칸 아래 안내), `Form.Text acceptEdit`, `Form.Choice`·`SelectBox`·`Choice`의 `emptyMessage`. 복사본에 같은 수정을 해 둔 프로젝트는 복사본 수정을 지우고 원본을 받는다.
- 자체 `FieldEditor`를 감싸 `registerChoice`를 넘기는 코드는 세 번째 인자(`empty`)도 넘긴다.

#### 완료 재시도
- 변경 없음. `onSuccess`·`onSaved`·`onVerified` 재시도가 처음과 같은 결과 객체(`Object.is`)를 받는다는 것이 문서화된 보장이 되었다.

## 12.0.0-rc.12

패키지만 올리면 반영된다(공개 API·registry 원본 변경 없음). 목록을 열어 둔 채 자정을 지나 [검색]하거나 같은 주소로 다시 들어오면, 기본 기간의 입력칸이 이전 날짜에 남고 조회만 오늘 기준으로 나가던 결함을 고쳤다. 이제 입력칸도 같은 오늘 기준 날짜로 바뀐다. 직접 고른 기간과 입력 오류로 멈춘 제출의 입력은 그대로다.

## 12.0.0-rc.11

목록 기간 선택(아래 목록 항목)과 세션 종료 보호가 함께 들어왔다. rc.9·rc.10에는 목록 기간 변경이 없다. 근거는 [ADR 0012](../references/docs/decisions/0012-list-period-choice.md), [ADR 0015](../references/docs/decisions/0015-session-end-guard.md)다.

세션:

- `session.end`·`expireIdle`·`expire`는 끝내기 전에 저장소를 다시 읽는다. 다른 탭이 이미 다른 계정으로 로그인했는데 알림이 오기 전이면 `ended` 대신 `replaced`를 알리고 서버 로그아웃을 보내지 않는다. 세션을 감싸 유휴 종료 전 저장소를 확인하던 프로젝트 코드는 지운다.
- `createIdleTimer({ onReplaced: 'follow' | 'stop' })`(선택, 기본 `follow`). 교체 때 유휴 연결을 직접 멈추던 코드는 `'stop'`으로 옮긴다.
- `createIdleTimer`의 `extend`는 `(signal: AbortSignal)`을 받고, `policy.extendTimeoutMs`(선택)가 지나면 그 signal을 취소하고 `{ kind: 'timeout' }` 실패로 끝낸다. 연장 요청에 타이머·취소를 직접 두던 코드는 이 선언으로 옮기고 signal을 http에 넘긴다.

목록 기간이 "선택"(기본 기간·전체·직접 고른 범위)을 주소에 두는 방식으로 바뀌었다. 근거는 [ADR 0012](../references/docs/decisions/0012-list-period-choice.md)다.

- `definePolicy`의 `dateRange.keys`에 필수 `all`(기간 선택의 주소 키, 예 `'period'`)이 생겼다. 선택 `dateRange.today`는 기본 기간의 기준일이고 생략하면 브라우저 시간대의 오늘이다. 한 목록에 기간이 둘이면 각 `dateRange({ keys: { all } })`로 키를 나눈다.
- `dateRange({ defaultPeriod })`(선택)로 처음 열 때·초기화의 기본 기간을 선언한다. 기본 기간의 기준일은 새 방문·주소의 검색 조건 변경·검색 제출·초기화 때 새로 잡는다(페이지·정렬 이동은 같은 날짜). 생략하면 이전과 같이 전체가 기본이다.
- 검색 값(`criteria`)에 `all` 키가 늘고(`'default' | 'all' | 'range'`), 시작·끝 날짜는 선택에서 계산한 값이다. 기본 기간이 있는 목록은 주소에 날짜가 없어도 시작·끝이 채워진다.
- `reset()`이 입력과 주소를 기본 기간까지 포함한 첫 진입 상태로 되돌린다. 초기화 뒤 따로 이동하던 프로젝트 코드와 `onReset` 연결은 지운다. 기본 기간이 없는 목록은 동작이 같다.
- registry `list`의 `list-ui` 검사 복사본이 갱신됐다. `web-kit-registry record --update`로 설치 기록을 맞춘다.

## 12.0.0-rc.1

`createHttp`에 필수 입력 `authRejectsBeforeExecution: boolean`이 생겼다. 서버의 401이 업무 실행 전(인증 필터)에서만 나는지 확인해 넘긴다.

- `true`: 쓰기(POST·PUT·PATCH·DELETE)도 HTTP 401 뒤 재발급하고 원 요청을 한 번 다시 보낸다(HTTP 200 봉투의 종료 행에는 다시 보내지 않는다). 토큰 만료 직후의 저장이 "반영 여부 미확정" 없이 성공한다.
- `false`: 이전과 같다. 쓰기는 재발급만 하고 원 실패를 `resultUnknown`으로 돌려준다. 확인하지 못한 서버는 이 값을 넘긴다.

함께 바뀐 동작(입력과 관계없음):

- `prepare`는 전송 시도마다가 아니라 요청 하나에 한 번 불린다. 재전송은 첫 시도의 운영 헤더를 그대로 쓴다. `prepare` 안에서 Authorization을 읽던 코드는 더 이상 토큰을 볼 수 없다.
- 재발급을 기다리는 사이 로그아웃·계정 교체가 있었으면 원 요청(조회 포함)을 다시 보내지 않고 `cancelled`로 끝낸다. 이전에는 새 로그인 토큰으로 한 번 보낸 뒤 응답을 버렸다.

화면을 떠난 뒤 끝난 실패의 알림(`onFailure`의 두 번째 인자)에 선택 필드 `action`(`ActionDescription`: `label` 작업 이름, `describe(failure)` 그 창의 실패 문구)이 생겼다. 확인창·일괄 작업의 `confirm(action)`과 `selection.run(work, action)`이 넘기며, registry `ConfirmationDialog`·`BulkAction`·`BulkSelectAction`은 제목과 그 창의 실패 문구로 자동으로 넘긴다. 복사본을 쓰는 프로젝트는 새 원본과 비교해 `dialog.tsx`·`list/list-actions.tsx`의 `confirm(...)` 호출을 옮긴다. 넘기지 않으면 이전과 같다.

보장은 [web-kit-http](../skills/web-kit-http/SKILL.md), 결정 이유는 [응답 결정](../references/docs/decisions/0003-request-response-failure.md)에 있다.

## 11.0.0-rc.1

목록 검색·빈 결과·일괄 작업의 이름을 하나의 말로 맞췄다. 옛 이름 별칭은 없으므로 아래 표대로 바꾸고 타입·lint·적합성 검사를 다시 실행한다. 주소 키(URL)와 "칸 이름 = 주소 키" 구조는 그대로다. registry `list`의 `list.tsx`·`list/list-filters.tsx`·`list/list-results.tsx`·`list/list-actions.tsx`·`list/list-context.tsx` **복사본 교정 필요**(새 후보 원본과 이전 원본을 같은 CLI로 설치해 비교한 뒤 프로젝트 수정과 함께 옮긴다).

| 자리 | 이전 | 새 이름 |
| --- | --- | --- |
| `useList` 옵션 | `search`(주소 원본값) | `urlSearch` |
| `useList` 옵션 | `selectable` | `isRowSelectable` |
| `useList` 결과·`ListModel` | `search`(기본값을 채운 확정 조건) | `criteria` |
| `useList` 결과·`ListModel` | `isSelectable` | `isRowSelectable` |
| `useListDownload` 대상(`DownloadTarget`)·`DownloadSource` | `search` | `criteria` |
| `ListStatus` | `{ kind: 'empty' }` | `{ kind: 'empty'; filtered: boolean }` |
| `ListFilterLayout` 칸 | `label` | `title` |
| `ListFilterLayout` 칸 | `labels` | `valueLabels` |
| `listFilterLayout()` 결과 | `detailKeys` | 없음. 상세 칸의 `name`을 `FilterDetails names`에 넘긴다 |
| `List.FilterDetails`·`useListDetailsBinding` | `keys`(주소 키 목록) | `names`(필터 칸 이름 목록. 기간 칸은 `period` 같은 칸 이름 하나. 선언에 없는 이름·페이지·정렬은 오류) |
| `List.MultiSelect` | `optionLabels` | `valueLabels` |
| `List.Period` | `typeLabels` | `valueLabels` |
| `List.Keywords` | `choiceLabels` | `valueLabels` |
| `List.SortSelect` | `optionLabels` | `valueLabels` |
| `List.Table` | `selectable`(선택 칸 열 표시) | `selectionColumn` |
| `BulkAction`·`BulkSelectAction` | `describe` | `confirmMessage` |
| `BulkSelectAction` | `requiredMessage` | `noChoiceMessage` |
| `BulkSelectAction` | `defaultValue` | `defaultChoice` |
| `BulkAction`·`BulkSelectAction` | `reportResult` | `resultDialog` |
| `BulkAction`·`BulkSelectAction`·`useBulkConfirmation` | `check` | `refusalReason` |
| `useBulkConfirmation` | 옵션 `value`(사용자가 고른 값)·반환 `pending.value` | 옵션 `choice`·반환 `pending.choice` |
| `BulkRefusal`(일괄 작업 거절 사유) | `{ reason: 'check', message }` | `{ reason: 'refused', message }` |
| 일괄 작업 `run`의 반환 | `{ completedIds, value? }` | `{ completedIds, details? }`(`BulkRunResult`) |
| `onCompleted`·결과 창이 받는 값 | `{ completedIds, value? }` | `{ requestedIds, completedIds, details? }`(`BulkResult`) |
| 목록 문구 | `empty` 하나 | `empty`(조건 없이 0건) + 새 `noMatches`(조건이 걸린 0건, 선택 키) |

- `run`의 결과에 요청 건수를 따로 싣고 있었다면 지운다. 결과의 `requestedIds`는 확인창에 고정한 요청 행이다.
- 0건 문구가 "조건에 맞는 결과가 없습니다"처럼 조건을 전제했다면 그 문구를 `noMatches`로 옮기고 `empty`에는 조건 없이 0건일 때의 문구를 준다. `filtered`의 판단 규칙은 web-kit-list 「조회 상태」가 정본이다.
- 상세검색(`FilterDetails`)은 처음 닫히고, 접힌 칸에 걸러 내는 확정 조건이 있을 때만 펼친 채 시작한다(빈 결과의 `filtered`와 같은 칸 규칙). 이전에는 주소 키 중 값이 하나라도 있으면 펼쳤으므로, 기간 기준(type)에만 값이 있는 기간 칸은 이제 닫힌 채 시작한다. 종류 정보가 없는 칸은 이전처럼 값(기본값 포함)이 있으면 펼친다.
- 적합성 검사에 `list-empty-filtered`·`list-details-period`가 더해지고, `G100`은 그대로(기본값으로 걸린 상세 조건은 펼친 채 보인다). 새 후보의 검사 연결로 다시 실행한다.

## 10.0.0-rc.1

- `useBulkConfirmation`은 `emptyRefusal`을 받지 않고, `error` 대신 `refusal`(`{ reason: 'no-selection' }`·`{ reason: 'check', message }`)과 `failure`(요청이 나간 뒤 실패)를 나눠 돌려준다. `locked`는 고른 행 수와 무관하고, 고른 행이 없으면 `unavailable: 'no-selection'`이다. 고른 행이 없을 때 버튼을 잠그려면 `locked || unavailable !== undefined`로 잠근다.
- `useListDownloadBinding`은 세 번째 인자 `{ refuse }`와 반환 `blocked`를 없앴다. `locked`(진행 중·이전 결과 표시 중)와 `unavailable`(`'no-kind'`·`'no-selection'`)을 보고 복사본이 잠글지 알릴지 고른다.
- registry `list`의 `list/list-actions.tsx` **복사본 교정 필요.** 보이는 방식(`ListDefaults refusal`)은 그대로다.

## 9.0.0-rc.2

- registry `record`의 조회 상태 루트 `<Detail>`을 `<RecordView>`로 옮긴다. 같은 파일에서 가져오며 함수형 자식과 상세용 `Detail.Fields`·`Detail.Field`·`Detail.History`는 계속 쓴다. 문구 설정은 `RecordViewDefaults`·`RecordViewMessages`·`RenderRecordViewFailure`·`RecordViewFailurePlace`로 바꾼다. 적합성 검사에는 `checkRecordUiConformance({ RecordView, Detail }, target)`을 넘긴다.
- registry `list`의 `List.Detail`은 `List.FilterDetails`로 옮긴다. `List.of()`로 선언한 검색 키 검사를 계속 쓰며 독립 이름 `FilterDetails`도 같은 구현을 쓴다. 폼 없는 작업은 `ConfirmationDialog`에 `useConfirmationState` 결과를 연결한다.

## 이전 시험판에서 옮겨 오는 경우

5.0.0 첫 정식 기준으로 옮길 때는 사용하던 시험판에 따라 다음 연결을 함께 이전한다. 조건부 칸은 web-kit-form의 같은 조건 함수·schema·빈 값 선언을 함께 연결한다.

- **목록 선택 칸의 전체 규칙·검색 그룹·선택 칸 정리(rc.6 → rc.7, 복사본 교정 필요: `list`·`choice`·`form`):** ① 다중이고 필수가 아니며 서버 검색이 아닌 `List.Choice`는 비면 전체가 체크로 보이고, 모든 선택지를 고르면 `[]`로 접힌다(이전에는 모두 고르면 모든 값이 배열로 남고 비면 아무것도 체크되지 않았다). 아무것도 체크되지 않은 상태는 없다: 마지막 하나를 해제하거나 전체를 지우는 변경은 무시한다. 평면 `MultiSelect`도 같다(이전에는 마지막 하나를 해제하면 전체가 체크됐다). 새 공개 이름 `commitFilterSelection`(`/search`)·`toggleWithin`(루트). 필수인 평면 `MultiSelect`는 이제 필수 `List.Choice`와 같다: 빈 값이 전체가 아니라 미선택으로 보이고 모두 고르면 값을 접지 않는다(이전에는 필수여도 빈 값이 전체로 보였다). `useListChoiceBinding`은 네 번째 인자(서버 검색 여부)와 반환 `ready`(값 정리를 해도 되는 선택지)를 더했고, `useChoiceBinding`은 `groupState`를 더했다. 프로젝트가 "모두 고름" 배열을 구별해 쓰고 있었다면 확인한다. 기존 필수 `List.Choice`와 단일 선택, 서버 검색은 이전과 같다. ② `Choice`의 `appearance="search"`가 가지가 있는 선택지를 그룹 제목과 그룹 체크로 보인다(가지 체크는 그 아래 중첩된 가지까지 모든 leaf를 켜고 끄며, 서버 검색이면 지금 결과의 leaf만 바꾸고 이미 고른 다른 값은 보존한다). ③ `Form.Choice`는 선택지 재시도에 성공하면 준비된 입력으로 포커스를 돌려준다(`Form.Select`와 같다). ④ `ChoiceProps`는 `/choice`의 `ChoiceBindingOptions`에 `appearance`만 더한 타입이다(구조는 같다). ⑤ `Choice`·`Select`의 선택지 지연·실패 자리는 같은 부품을 쓴다(모양은 같다). 새 공개 이름은 `listChoiceValue`(`/list`)와 `viewFilterSelection`(`/search`)이다. 복사본을 직접 고친 프로젝트는 이전/새 원본 차이를 비교해 교정한다.
- **스킬 이름 정정과 작은 정리(rc.5 → rc.6, 복사본 교정 필요: `CheckboxTree` 한 파일):** `web-kit-record` 스킬이 안내하던 `Record`·`RecordDefaults`를 실제 공개 이름 `Detail`·`DetailDefaults`로 바로잡았다(코드는 rc.5에서 이미 바뀌었다). `checkboxTreeSelection(...).checked`의 쓰이지 않던 둘째 인자(`requireAll`)를 없앴으므로 직접 호출하며 둘째 인자를 넘기던 코드는 인자를 지운다. `CheckboxTree` 복사본도 같은 인자를 넘기지 않게 바꿨다(동작은 같다). `RequestFailure.rejectsAuthentication`이 더해졌다(401이거나 결과 코드 표가 세션 종료를 정한 실패). 키트 안의 세 곳이 따로 쓰던 같은 식을 이 한 곳으로 모았고 동작은 같다.
- **복사본 이름 정리(rc.4 → rc.5, 복사본 교정 필요, 기존 사용 깨짐):** 이름이 역할을 말하도록 registry 복사본의 파일과 내보내기를 바꿨다. TypeScript 기본 타입 `Record<K, V>`와 같던 `Record`는 `Detail`이 됐다. 복사본을 새 후보로 다시 설치한 뒤 프로젝트의 import를 아래 표대로 바꾸고 lint·타입·적합성 검사를 실행한다. 복사본을 직접 고친 프로젝트는 이전/새 원본 차이를 비교해 필요한 교정만 옮긴다(`--overwrite`를 기본 갱신법으로 쓰지 않는다). 동작은 바뀌지 않는다.

  | 이전                                                                         | 새 이름                                                                      |
  | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
  | `@/shared/ui/web-kit/list-ui`                                                | `@/shared/ui/web-kit/list`                                                   |
  | `@/shared/ui/web-kit/detail-ui`                                              | `@/shared/ui/web-kit/detail`                                                 |
  | `@/shared/ui/web-kit/form/ui`                                                | `@/shared/ui/web-kit/form/form`                                              |
  | `Record`·`Record.Fields`·`Record.Field`·`Record.History`                     | `Detail`·`Detail.Fields`·`Detail.Field`·`Detail.History`                     |
  | `RecordDefaults`·`RecordMessages`·`RenderRecordFailure`·`RecordFailurePlace` | `DetailDefaults`·`DetailMessages`·`RenderDetailFailure`·`DetailFailurePlace` |

  `checkRecordUiConformance`의 첫 인자는 `{ Record }`에서 `{ Detail }`로 바뀐다. 단건 상태 hook `useRecord`·`/record` 모듈 이름은 그대로다.

- **성공한 무마감 연장의 기본 길이(선택 연결):** 소비자가 `policy.extensionFallbackMs`에 기본 길이를 주고 성공 응답을 `ServerTimeSample`로 반환하면, 유효한 서버 마감이 없을 때만 로컬 기본 시한을 적용한다. `null`·실패에는 적용하지 않으며 실제 서버 마감 재수신이 로컬 기본 시한보다 우선한다. 기본 길이는 패키지가 정하지 않는다.
- **인증 완료 재시도의 입력 검사(복사본 교정 필요):** registry `auth`의 `auth.tsx`와 검사 입력 `checks/auth-six.tsx`는 `model.awaitingCompletion`일 때 코드 형식 검증을 건너뛴다. 이미 확인한 코드를 편집하거나 기한이 지나도 완료만 다시 시도할 수 있다. 이때 코드 만료 안내는 숨기며 전체 인증 기한의 만료 안내는 유지한다. 패키지만 올리면 기존 복사본은 바뀌지 않으므로 두 파일의 제출 조건을 함께 갱신하고 단위·브라우저 인증 검사를 실행한다.
- **인증 확인 뒤 완료만 다시 시도(rc.13 → rc.14, 패키지만 올리면 반영):** `useAuthChallenge`의 `onVerified`가 실패하면 확인 성공 결과를 보관하고, 같은 scope의 다음 제출은 코드를 다시 보내지 않고 `onVerified`만 다시 실행한다. 이 동안 `model.awaitingCompletion`이 true이고, 코드 기한이 지나도 전체 기한 안이면 제출할 수 있다. 무효화·scope 교체·unmount는 보관한 결과를 버린다. 다시 시도할 수 없는 결과(예: 프로젝트가 세션을 끝낸 취소)는 `onVerified`가 정리·이동을 마치고 정상 반환한다. registry 원본·복사본 변경은 없다.
- **deprecated API lint(rc.13 → rc.14, starter 기준 lint를 쓰는 프로젝트):** starter `eslint.config.js`가 타입 정보(`parserOptions.projectService`)로 `@typescript-eslint/no-deprecated`를 켠다. 같은 두 줄을 프로젝트 lint 설정에 옮기고, 걸린 호출은 라이브러리가 안내하는 대체 API로 바꾼다(예: TanStack Query `fetchQuery` → `query`).
- **설치 기록 갱신의 항목 생략(rc.12 → rc.13, CLI만 해당):** `web-kit-registry record --update`에서 `--items`를 빼면 기존 기록의 항목을 그대로 쓴다. 새로 만드는 기록은 여전히 `--items`가 필요하다.
- **폼 초기화의 기본값 동기화(rc.12 → rc.13, 패키지만 올리면 반영):** 대상 교체·원본 재도착·저장 결과 반영은 TanStack Form의 `reset(values)`로 입력과 기본값을 함께 바꾼다. hook의 다음 갱신에도 마지막 확정 기본값을 전달하며, 이를 위해 React 상태를 따로 만들거나 초기화 안에서 `flushSync`를 부르지 않는다. 저장 성공의 기준선·완료 상태 반영 뒤 후속 작업을 실행하는 순서는 유지한다. registry 복사본 교정은 없다.

- **비동기 완료의 현재 시도 확인(rc.11 → rc.12, 패키지만 올리면 반영):** `onSaved`·`onVerified`·`onResent`는 두 번째 인자 `step.isCurrent()`를 받는다. 콜백 안에서 추가 조회 등을 기다린 뒤 이동·상태 변경 직전에 확인한다. 응답이 콜백에 들어오기 전의 보호는 계속 자동 적용하며, 이미 실행 중인 임의의 JavaScript 콜백을 강제로 중단하지는 않는다. 기존 인자 하나짜리 콜백은 호환된다. registry 원본·복사본 변경은 없고 rc.11 복사본을 그대로 쓴다. 설치 기록은 패키지 `version`만 새 버전으로 맞추고 registry `sourceRef`·`sourceCommit`·지문은 보존한다.

- **앱 기본 문구 공급과 확인창 필수 선언(rc.10 → rc.11, 복사본 교정 필요, 기존 사용 깨짐):** registry `form`·`dialog`(그리고 `dialog`를 쓰는 `list`)를 같은 후보로 갱신한다. ① 앱 맨 위(Router 안) 한 곳에 `<DialogDefaults labels>`와 `<FormDefaults messages formatError? renderFailure?>`를 두고, 화면마다 넘기던 문구·`formatError`·`renderFailure` 연결을 지운다(화면 값은 그 폼에서만 앞선다). 공급이 없으면 폼·대화창이 렌더할 때 오류가 난다. 한국어 앱은 복사본이 내보내는 `defaultFormMessages`·`defaultDialogLabels`·`defaultFormGuardMessages`를 그대로 넘긴다. ② `FormGuard messages`와 `FormDefaults messages`는 전체 집합이다(참조 정리 확인창 `referenceTitle`·`referenceConfirm` 포함). 키트에 문구가 늘면 소비 앱 타입 검사가 실패한다. ③ `Form.Confirm`·`Form.Saved` 부품을 지우고 그 props를 `<Form confirm={{ title, confirmLabel, cancelLabel, body: (values) => … }}>`·`saved={{ title, confirmLabel, body }}`로 옮긴다(`children`은 `body`). `useSaveForm`의 `confirm`·`acknowledge`(두 번째 저장 포함)를 켠 폼은 그 prop이 없으면, 끈 폼은 있으면 타입 오류다. `useSaveForm`에 타입 인자를 직접 적던 곳은 인자를 지워 추론에 맡긴다. ④ 적합성 검사 연결(`checks/*`)이 공급 부품과 한국어 문구를 함께 넘기도록 같은 후보의 검사 연결 파일로 갱신하고 설치 기록을 다시 만든다. 보장은 [web-kit-form](../skills/web-kit-form/SKILL.md), 결정 이유는 [폼·대화창 결정](../references/docs/decisions/0007-form-record-dialog-progress.md)에 있다. 이전 원본 `v5.0.0-rc.10`과 새 후보 `v5.0.0-rc.11`의 해당 파일을 현재 복사본과 대조해 디자인 수정을 보존한다.

- **화면 생성기의 route 묶음(rc.10 → rc.11, 생성기만 해당):** `web-kit-new`는 더 이상 `_app`을 기본 묶음으로 쓰지 않는다. `web-kit.structure.json`에 `"screenGroup": "<_로그인 뒤 묶음>"`을 더하거나 실행마다 `--group`을 넘긴다. 둘 다 없거나 그 묶음에 `route.tsx`(진입 판정·골격)가 없으면 아무 파일도 쓰지 않고 실패한다. 묶음 이름은 프로젝트가 역할에 맞게 정한다([구조 계약](../skills/web-kit-structure/SKILL.md)).
- **완료 단계의 시도 폐기(rc.9 → rc.10, 복사본 교정 필요):** 선택적으로 `DiscardSaveAttempt`를 반환해 새 제출을 허용할 수 있다. 기존 일반 완료 오류의 재시도는 그대로다. 새 결과를 쓰는 앱은 registry `form`의 `form/ui.tsx`도 같은 후보로 갱신한다. 폐기 안내는 완료 위치에 남기되 완료 재시도 버튼을 없애고, 완료 확인을 사용한 폼도 확인창을 닫은 뒤 안내를 보이기 위한 변경이다. 프로젝트의 별도 취소 안내·source.id 교체 우회를 제거하고 [폼 계약](../skills/web-kit-form/SKILL.md)의 명시적 결과로 연결한다. 이전 원본 `v5.0.0-rc.9`와 새 후보 `v5.0.0-rc.10`의 해당 파일을 현재 복사본과 대조해 디자인 수정을 보존한다.

- **검색어·선택 칸:** 입력만 하고 [검색]을 누르면 입력 중 글자는 검색에 포함되지 않고 칸에 남는다. Enter 연결은 패키지 바인딩에서 복사본으로 이동했으므로 registry `list` 복사본을 함께 갱신한다. 기본 Enter는 추가 후 검색이며, [추가]와 Enter는 `;`로 여러 검색어를 나눈다. 전체 선택지 밖 값은 표시·검색·저장에서 빠진다. 서버 검색의 일부 결과 밖 선택은 유지한다. `Form.Choice`의 서버 선택지는 `Form.Select`와 같은 `status`·`onRetry`를 연결한다(생략은 고정 선택지 `ready`). 정리만으로 폼 원본이나 이탈 보호는 바뀌지 않는다. 보장은 [web-kit-list](../skills/web-kit-list/SKILL.md)·[web-kit-form](../skills/web-kit-form/SKILL.md), 결정 이유는 [목록·선택 결정](../references/docs/decisions/0006-list-choice-permission.md)에 있다.

- **목록 검색:** 같은 조건으로 다시 검색해도 행 체크가 모두 해제된다. 검색 응답이 성공·실패로 도착하기 전에는 이전 행을 보이면서 체크·일괄 변경·확인창 실행·다운로드를 잠근다. 배경 재조회는 선택을 유지하고 사라진 행만 정리한다. 이전 검색의 체크를 유지한다고 가정한 화면·검사를 갱신한다. 공용 `isCurrent`를 읽는 연결에는 별도 잠금 조건을 추가할 필요가 없다. 보장은 [web-kit-list](../skills/web-kit-list/SKILL.md), 결정 이유는 [목록·선택 결정](../references/docs/decisions/0006-list-choice-permission.md)에 있다.

- **검사 연결(복사본 교정 필요):** 배포 검사 파일이 기능별 작은 입구와 조합 입구(`/testing/unit/combinations`·`/testing/fixtures/combinations`)를 쓴다. 같은 후보의 registry 검사 연결 파일을 새 원본과 대조해 갱신하고 설치 기록을 다시 만든다. 두 기능을 함께 설치한 경우에만 그 조합 검사가 필수다. 제품 UI 배치·폼 저장 상태 기계 변경은 없다. 기본 등록 보호·보호 제외·후속 확장 사용 조건은 [web-kit-form](../skills/web-kit-form/SKILL.md)이 정본이다.
- **유휴 세션(`/session/idle`):** 연장·마감·만료의 제품 정책을 키트에서 빼고 프로젝트 입력으로 옮겼다. 키트는 더 이상 스스로 활동 연장·로그인 임시 마감·첫 응답 마감 채택·재개 유예·경고 닫음을 하지 않는다. 기존 동작을 유지하려면 프로젝트가 활동 부품(`/session/activity`), 0초 처리 필수 선택, 임시 마감, 채택할 응답의 명시 전달, 재개 유예 길이, 경고 닫음 UI를 직접 연결한다. 저장 형식이 바뀌었으므로 기존 브라우저 저장값의 유지·삭제는 프로젝트가 정한다. 입력·보장·이전 대응표는 [web-kit-http](../skills/web-kit-http/SKILL.md), 결정 이유는 [세션 결정](../references/docs/decisions/0004-session-lifetime.md)이 정본이다.

- **응답 해석(`/http`):** `createHttp`의 `response`가 필수가 됐고 `results` 입력과 `Http.request<T>`·`Unwrapped<T>`는 제거됐다. `results`만 넘기던 Spring 소비자는 `results: resultCodes`를 `response: springEnvelope(resultCodes)`로 바꾼다. starter처럼 손으로 `readEnvelope`·`toRequestFailure`를 합친 계약도 같은 부품으로 바꾼다. 생성 봉투 타입을 받던 mutator는 `/http`의 `SpringEnvelopeData<T>`를 가져와 `http.requestData<SpringEnvelopeData<T>>(config, options)`로 연결한다. 실제 데이터 타입을 이미 쓰는 호출은 `requestData<T>`를 유지한다. 다른 서버 형식은 자기 `ResponseContract`를 명시한다. 보장은 [web-kit-http](../skills/web-kit-http/SKILL.md), 결정 이유는 [응답 결정](../references/docs/decisions/0003-request-response-failure.md)에 있다.

- **기본 부품과 스타일(복사본 교정·화면 수정 필요):** 키트 스타일시트(`ui/styles.css`, `.wk-*`·`--wk-*`)와 키트 기본 부품(`Button`·`Input`·`TextArea`·`Select`·`Checkbox`)을 없앴다. 기본 부품은 shadcn base-nova 설치본을 쓰고 native select였던 `Select`는 shadcn Select다. 이전 대응표와 절차는 [설치 안내](installing.md#키트-스타일시트에서-shadcn-기본-부품으로-옮기기), 결정은 [배포 결정](../references/docs/decisions/0002-distribution.md#기본-부품은-shadcn-base-nova)에 있다.
- **UI 입구와 복사본:** 아래 이전 표로 제거된 UI 입구를 설치한 복사본 import로 바꾼다. 일부 체크 트리의 표시/클릭 변경, 기간 timeZone·now 선택화, /choice 입구도 확인한다. 이전 원본 A·새 원본 B·현재 복사본 C를 비교하는 [갱신 절차](installing.md#복사본-갱신)를 따라 프로젝트 수정을 보존한다. --overwrite를 기본으로 쓰지 않고 적용 뒤 동일 검사를 재실행한다.

### UI 입구 이전 표

| 이전 시험판 import               | 현재 위치(기본 설치 target 기준)                                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@boosterlab/web-kit/ui`         | registry `ui`: `@/shared/ui/web-kit`                                                                                                                 |
| `@boosterlab/web-kit/list/ui`    | registry `list`: `@/shared/ui/web-kit/list`                                                                                                          |
| `@boosterlab/web-kit/form/ui`    | registry `form`: `@/shared/ui/web-kit/form/form`                                                                                                     |
| `@boosterlab/web-kit/detail/ui`  | registry `record`: `@/shared/ui/web-kit/detail`                                                                                                      |
| `@boosterlab/web-kit/filter`     | registry `checkbox-tree`·`filter-error`: `@/shared/ui/web-kit/CheckboxTree`·`@/shared/ui/web-kit/search/filter-error`; 순수 계산은 패키지 루트       |
| `@boosterlab/web-kit/styles.css` | 없음: 키트 스타일시트를 없앴다. 프로젝트 shadcn 테마 CSS가 모양을 정한다([설치 안내](installing.md#키트-스타일시트에서-shadcn-기본-부품으로-옮기기)) |

위 6개 패키지 입구는 제거됐다. `/choice`는 공유 선택/검색의 `useChoiceBinding`을 공개하는 새 입구다. `/dialog`는 대화창 연결을, `/progress`는 진행 등록 연결을, `/form`·`/list`·`/record`는 각각의 상태·연결 hook을 제공한다.

- 목록 상태 전달은 `/list`의 `ListProvider`가 기본이며 `model` props도 허용한다. 패키지 Provider는 model·children만 받고 문구·실패 표현은 registry 표시 wrapper에 둔다.
- `Period`/`PeriodFilter`의 `timeZone`·`now`는 생략 가능하다. 기본 브라우저 시간대·현재 시각을 쓰고 넘긴 값은 그대로 쓴다. 요청 날짜 변환도 같은 시간대를 쓴다.
- 부모 아래 두 leaf 중 하나만 선택했을 때 `checkboxTreeSelection.checked`는 true에서 false로, 표시는 체크에서 `mixed`(−)로 바뀐다. 부모 클릭은 기존 선택 해제에서 모든 후손 선택으로 바뀐다. `mixed(targets)`를 indeterminate/aria-checked=mixed와 연결한다. 명시적인 set(true/false) 규칙은 유지한다. `checked`의 requireAll 인자는 타입 호환으로 받지만 이제 모두 선택됐을 때만 true다.
- 기본 Dialog 복원 교정은 패키지 갱신으로 반영된다. 중첩 대화창 위 Choice 클릭은 shadcn 팝업 층(`z-50`, 대화창보다 나중 포털)으로 지킨다. 실제 브라우저 적합성 검사를 함께 실행한다.

기존 `selection.run`의 `{ completedIds }` 계약은 유지한다. 부분 성공은 실제 성공 ID만 반환하며 Promise 완료를 전체 성공으로 해석하지 않는다. 폼의 `references`·`secondary`·확인/완료·이탈 보장은 그대로며 정확한 사용 조건은 스킬이 정본이다.

- **타입 import(복사본 교정 필요):** form/ui.tsx·list-ui.tsx·ui/dialog.tsx의 타입 전용 import를 `import type { … }`로 교정한다. 패키지 갱신만으로 기존 복사본 문법은 바뀌지 않는다. 적용 뒤 lint와 적합성 검사를 실행한다.
- **인증 실패 값(복사본 교정 필요):** `model.failure`를 `verifyFailure`·`resendFailure`로 나누고 `labels.failure`도 `labels.verifyFailure`·`labels.resendFailure`로 바꾼다. 인증 검사 연결은 `/testing/unit/auth`·`/testing/fixtures/auth`를 사용한다.

## 8.0.0 후보: 업무별 ui / model / api

구조 계약을 채택한 소비 앱은 파일·import·검사기를 함께 옮긴다. 런타임 API와 registry UI는 그대로이며 패키지만 교체하면 이전 구조가 검사에 실패한다.

| 이전 자리                                           | 새 자리                                                  |
| --------------------------------------------------- | -------------------------------------------------------- |
| `pages/`                                            | `ui/<화면>/`, 여러 화면의 배치는 `ui/`                   |
| `hooks/`, `forms/`, `rules/`, `storage/`, `search/` | `model/<함께 바꾸는 동작>/`, 공용 데이터·정책은 `model/` |
| 업무 루트의 타입·계산 파일                          | `model/`                                                 |
| `messages.ts`                                       | `ui/messages.ts`                                         |
| `permissions.ts`                                    | `model/<업무>-permissions.ts`                            |
| `public.ts`                                         | `index.ts`, 외부 import는 업무 폴더 경로                 |

상태 연결은 `*-store`, `*-state`, `*-session`, `*-permissions`, URL 선언은 `*-search`, 업무 hook은 `use-*` 이름으로 실행 역할을 드러낸다. 나머지 model 파일은 순수 코드로 검사한다. 기존 폴더를 통째로 model에 넣지 않는다. [구조 계약](../skills/web-kit-structure/SKILL.md)의 의존 방향·순수성·JSX 경계를 그대로 검증한다. 구조 검사와 생성기, 앱 등록·라우트·문구 소비·검사 import를 함께 옮긴다. 제품 URL·요청·권한·저장·세션 동작은 보존한다.

## 폼·목록 UI 내부 파일 정리

폼·목록 복사본 교정이 필요하다. `form/form.tsx`와 `list.tsx`의 공개 입구·내보내기·동작은 유지하고, 실제 입력·표·저장 동작 등 역할을 형제 파일로 옮겼다. registry `form`과 `list` 항목의 새 파일도 함께 설치해야 하며 입구 파일만 교체하면 import가 해소되지 않는다. 기존/새 원본과 프로젝트 수정본을 비교해 테마·배치 변경을 보존한다. 패키지 내부 세션·목록 파일 이동은 공개 subpath가 같으므로 소비 앱 import를 바꿀 필요가 없다.

## 구조 계약 채택

구조 계약을 담은 5.0.0-rc.9부터 폴더 책임·import 방향을 사용 계약([web-kit-structure](../skills/web-kit-structure/SKILL.md))으로 배포한다. 런타임 동작은 바뀌지 않는다. 채택하는 앱은 lint·검사 결과가 달라지므로 다음 순서로 옮긴다. 키트 일부만 쓰고 채택하지 않는 앱은 이 절을 건너뛴다.

1. **연결:** [설치 안내의 구조 계약 연결](installing.md#구조-계약-연결)대로 설정·lint·CI를 붙인다. 처음 실행한 위반 목록을 그대로 예외로 옮기지 않는다. 옮길 묶음을 정하고, 이번에 옮기지 않는 파일만 파일·규칙·이유(남기는 이유와 옮길 묶음)로 적는다.
2. **runtime 분리:** http·세션·QueryClient·서버 시계·i18n 인스턴스·전역 안내 저장소처럼 feature가 쓰는 실행 기반을 `src/runtime/`으로 옮긴다. runtime에서 feature를 부르던 연결(예: 서버 로그아웃 요청을 feature api로 보냄)은 runtime 안의 직접 요청이나 app의 구독으로 바꾼다. feature 문구 모음은 app이 runtime의 i18n 인스턴스에 등록한다. orval mutator 경로도 runtime으로 바꾸고 생성 코드를 다시 만든다. 이것이 끝나야 feature → app 위반이 사라진다.
3. **대표 화면부터:** 인증 화면 → 목록·등록/수정·상세 대표 → 나머지 순서로 옮긴다. 화면의 `useSaveForm`·`useList`·`useRecord`·`useAuthChallenge`·요청·이동을 `model/<동작>/use-<행동>.ts`로 옮기고 화면은 flow 결과만 그린다. 저장(`save`)은 요청과 응답 반환만, 세션 시작·이동·후속 조회는 완료(`onSaved`)로 나눈다. 사용자 조작 중 실행해야 하던 일(권한 요청 등)은 첫 `await` 전 위치를 지킨다. 실패 의미 판정·정책 값은 `model/<업무>-policy.ts`, 저장소는 `model/`, URL 목록 검색 선언은 `model/<동작>/*-search.ts`로 옮긴다. 옮긴 파일은 바로 예외 없이 통과시킨다.
4. **route:** `<이름>.tsx`·`$id.tsx` 화면 파일을 `<이름>/index.tsx`·`$id/index.tsx`로, 로그인 전 화면을 `_public/`로 옮기고 이미 로그인한 경우의 이동 판정을 `_public/route.tsx` 한 곳에 둔다. 앱 골격은 로그인 뒤 묶음의 `route.tsx`(묶음 이름은 프로젝트가 정한다. 예: `_authenticated/route.tsx`)로 옮기고 화면 모양은 `app/shell`에 둔다. 기존 제품 URL이 이름 관례와 다르면 URL을 지킨다. 기본 loader는 지우거나 이유와 함께 예외로 남긴다. route 진입 판정이 feature 상태를 읽으면 그 feature에 `index.ts`를 만든다. route 트리를 다시 생성한다.
5. **보고:** 구조 결과(`[구조]`)와 제품 동작 보존 결과(기존 시나리오·브라우저·실서버)를 따로 센다. 파일을 옮겨 구조가 통과해도 제품 시나리오가 확인되지 않았으면 그 화면의 이전은 완료가 아니다. 남은 예외 수와 이유를 함께 보고한다.

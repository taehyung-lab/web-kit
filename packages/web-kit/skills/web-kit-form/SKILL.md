---
name: web-kit-form
description: 등록·수정·대화창 폼의 저장·저장 뒤 추가 작업·이탈 보호 제외·저장 확인·저장 완료 확인·저장 중 표시(화면 전체 진행 덮개 포함)·이탈 보호·필드 오류·필수 표시·선택지 상태·원본 갱신·줄 추가/삭제/이동 입력·조건부 칸·파일 칸, 폼 없는 삭제·상태 변경 확인, 기본 부품(버튼·입력·대화창)을 만들거나 바꿀 때 읽는다. 요청·실패 해석은 web-kit-http, 원본 단건 상태는 web-kit-record로 보낸다.
---

# web-kit form

등록·수정의 입력이나 첫 표시를 바꿀 때는 [화면 조작 설계](../web-kit-structure/SKILL.md#화면-조작-설계)에서 시작 상태와 조작별 기대 범위를 먼저 정한다.

`/form`의 `useSaveForm`(저장 수명)·연결 hook·Provider와 registry `form`의 `Form`·`FormGuard` 복사본을 쓰는 기준이다. registry는 프로젝트에 설치해 소유하는 UI 원본 묶음이다. 버튼·입력·선택·체크박스 같은 기본 부품은 프로젝트의 shadcn(base-nova) 부품(`@/shared/ui/<부품>`)이고 키트 항목의 `registryDependencies`로 함께 설치된다. 대화창·진행 표시는 registry `dialog`·`pending`·`blocking-progress`로 설치한다. 인자와 타입은 설치된 소스를 따른다.

이 책임만 골라 사용할 수 있다. 선택한 한 책임 안에서는 키트 수명 처리와 자체 구현을 섞지 않는다. 선택 설치 peer(해당 기능을 쓸 때만 설치하는 동료 라이브러리)를 설치하지 않아 실행하지 못한 기능은 "검사하지 않음"으로 기록한다. 예시는 같은 버전의 실제 starter 코드에서 가져와 패키지에 함께 담는다. 링크로 읽고 조립 방식만 참고한다. 예제만 따로 실행하는 용도는 아니다. 이 책임을 어느 파일에 조립하는지(업무 hook은 `features/<도메인>/model/<동작>`, 화면은 `ui/<화면>`)는 [web-kit-structure](../web-kit-structure/SKILL.md)가 정한다. 아래에서 "화면"은 사용자가 보는 화면 단위를 뜻하며, 키트 수명 hook을 부르는 코드는 그 동작의 업무 hook에 둔다.

`inputs` registry의 `SelectBox`는 일반 단일 선택을 `options/value/onValueChange`로 조립한다. `null`은 미선택이고 빈 문자열 옵션은 유효한 값이다. `id/ref/aria-*`는 trigger에 연결한다. 폼의 검증·blur 수명과 목록의 전체 선택 의미는 각각 `Form.Select`·`List.Select`가 소유하며 내부 표시만 공유한다. 복잡한 그룹·사용자 정의 항목은 shadcn 원시 부품으로 조립할 수 있다.

`dialog` registry의 `ConfirmationDialog`는 `useConfirmationState` 결과를 `confirmation`으로 받아 open·pending·covered·실패 표시를 연결한다. 제목·내용은 소비자가 제공한다. 실패 문구 `renderFailure`와 `completionMessage`·`retryLabel`(요청 성공 뒤 후속 처리만 실패한 상태의 설명과 버튼 문구)은 앱 맨 위 `DialogDefaults confirmation`이 한 번 주고, 그 창만 다를 때 화면이 같은 이름으로 준다(그 창에서만 앞선다). 실패 문구가 어디에도 없으면 렌더할 때 오류가 난다. 실행과 오류 분류는 기존 flow에 남는다. 직접 open/onConfirm을 제어할 때는 기존 `ConfirmDialog`를 쓴다.

## registry 폼 UI

앱 맨 위 한 곳에 registry `dialog`의 `DialogDefaults labels`와 registry `form`의 `FormDefaults`(`messages`·선택 `formatError`·`renderFailure`)를 두고, `FormGuard messages`를 앱(Router 안)에 한 번 둔다(아래 「앱 기본 문구」). 복사본은 `/form`의 `useFormGuardBinding`과 `FormGuardProvider`, `useFormRootBinding`과 `FormBindingProvider`로 연결한다. 화면의 flow가 `const editor = useSaveForm({...})`를 만들어 돌려주고, 화면은 `<Form editor={editor}>` 안에 부품을 원하는 배치로 둔다. 각 부품은 같은 편집 상태를 context로 읽어서, 칸·버튼·오류 줄의 위치를 바꿔도 저장·검증·focus 연결을 다시 쓰지 않는다. 칸 이름을 값 타입으로 좁히려면 `const F = Form.of<Values>()`로 같은 부품을 쓴다.

- 칸: `Form.Text`·`TextArea`·`Select`·`Checkbox`·`File`·`Array`. 입력을 프로젝트 부품으로 바꿀 때는 `Form.Field`의 render 함수가 받는 `control`(id·aria·value·change·blur)을 그 입력에 건다. 값·검증·오류 표시·첫 오류 focus는 그대로 남는다. 체크박스와 옆 글자는 registry `inputs`의 `CheckboxLabel`(글자를 눌러도 체크가 바뀌고 체크박스가 id를 받는다)로 그린다. `Form.Checkbox`도 같은 부품이다. 값이 boolean 하나가 아닌 칸(체크와 함께 다른 값을 바꾸는 칸)은 `Form.Field`에 `labelTarget="group"`을 주고 control의 id·aria·blur와 값 변경을 `CheckboxLabel`에 건다. 체크박스 이름은 `CheckboxLabel`의 글자가 정하고, 글자와 다른 이름(예: 상위 경로를 붙인 이름)은 `aria-label`로 주면 옆 글자를 낭독에서 숨긴다. 글자의 손 모양 커서는 `action-cursor.css`가 준다.
- 필수 표시(별표·`aria-required`)의 출처는 schema 하나다. 칸마다 `required`를 적지 않는다. 키트는 지금 값에서 그 칸만 비운 값(문자열 '', 목록 [], 체크 false, 파일 비어 있음)을 schema로 검증해 그 칸에 오류가 나면 필수로 본다(`editor.isRequired`). 그래서 다른 칸 값에 따른 조건부 필수도 같은 규칙에서 나온다. 단, 그런 규칙은 다른 칸 오류가 있어도 돌게 쓴다(zod 4: 객체 `superRefine(fn, { when: () => true })`). 기본값이면 다른 칸이 비어 있는 동안 규칙이 건너뛰어져 별표가 빠진다.
- 값이 바뀔 때 키트가 하는 일은 칸 수만큼 늘지 않는다. `useSaveForm`을 부른 화면은 값이 바뀔 때마다 다시 그려지지 않고(고친 상태·고치면 지우는 실패·조건 칸의 보임이 바뀔 때만), 칸은 자기 값을 스스로 구독한다. 필수 판정은 값이 있는 칸만 그 칸을 비운 검증을 하고, 이미 빈 칸은 지금 값 검증 하나를 함께 쓴다. 칸을 떠나기만 하면(값은 그대로) 다시 검증하지 않는다. 그래서 화면에서 입력 값을 읽어 그리는 부분은 `useSelector(editor.form.store, (state) => state.values.x)`처럼 필요한 값만 구독한다. 렌더 중에 `editor.form.state.values`를 직접 읽으면 값이 바뀌어도 다시 그려지지 않는다.
- 고칠 수 없는 칸(`disabled`)은 오류를 숨긴다. 서버 필드 오류가 그 칸으로 대응되면 칸에 붙은 것으로 세지 않고 폼 한 줄(`Form.Failure`)로 알린다.
- `Form.Text`·`TextArea`의 `maxLength`는 길어지는 편집만 거부한다(한글 조합 커밋도). 서버가 준 초과 초기값은 줄일 수 있다. `showCount`면 글자 수를 보인다.
- `Form.Text acceptEdit={(next) => boolean}`: 타이핑·붙여넣기·삭제로 만들어진 다음 글자를 폼에 반영할지 정한다. false면 반영하지 않고 칸은 이전 값을 보인다(예: 숫자 글자만 받는 칸). 무엇을 받을지는 프로젝트 값이고 저장 검증은 schema가 맡는다.
- 모든 칸(`Form.Checkbox` 제외)의 공통 prop: `notice`는 칸 아래 안내다. 설명 뒤·오류 앞에 보이고 입력의 `aria-describedby`에 설명·안내·오류 순서로 들어가며 칸을 무효로 표시하지 않는다. `labelHidden`은 표 머리·줄 제목이 이미 칸 이름을 보일 때 라벨을 화면에서 숨긴다(화면 낭독기용으로 남아 접근 이름·필수·설명·안내·오류 연결은 그대로). 옆 칸과 높이를 맞추는 줄 배치는 프로젝트가 정한다.
- `Form.Select`는 값이 비었을 때만 빈 선택지(`placeholder`)를 둔다. 서버 선택지는 `status`('loading'·'ready'·`{ failure }`)와 `onRetry`로 그 칸 자리에 불러오는 중·실패·다시 시도를 보인다. `onChange`는 사용자가 고른 직후에만 불린다(함께 비울 값). 준비된 선택지(`ready`)에 없는 글자 값은 `Form.Choice`와 같이 빈 칸으로 보이고 검증·제출에서 빠진다(제출 값은 `''`, 폼 원본 값은 남아 이 정리만으로 이탈 보호가 생기지 않는다). 받는 중·실패 동안은 값을 그대로 둔다. 목록 밖 값을 일부러 보내야 하는 칸이면 그 값을 선택지에 넣는다.
- 선택 칸(`Form.Choice`·`Form.Select`)이 목록 밖 값을 뺐을 때 앱 문구 `messages.choiceCleared(count)`가 있으면 칸 아래 안내(`notice`)로 뺀 수를 알린다. 문구가 없으면 알리지 않는다(칸이 준 `notice`가 앞선다). 준비된 선택지가 빈 배열이면 열린 목록(Select·드롭다운·메뉴·검색)과 목록 자리(세로·가로)에 `messages.noOptions`를 보이고, 칸의 `emptyMessage`가 앞선다(로딩·실패 중에는 상태 문구가 선다).
- `Form.Section`: 칸 묶음. `fields`(이 구역 칸의 정확한 경로나 접두, 예 `['order.grades']`)를 주면 접을 수 있는 구역이다. 처음엔 펼침, 머리글 버튼으로 닫고 연다(닫혀도 칸은 마운트된 채 숨김). 열림 규칙: 제출이 거절될 때마다(클라이언트 검증 실패, 서버 필드 오류 도착, `save`가 던진 `FormRejection`) 실패한 칸을 가진 구역을 모두 펼친 다음(실패 칸이 없는 구역은 그대로) 화면 순서 첫 오류 칸에 포커스한다. 저장 중에 사용자가 닫은 구역도 그 저장의 서버 오류가 오면 펼친다. 그 밖의 열고 닫기는 사용자 상태라, 펼쳐진 구역은 고쳐도 열린 채이고 사용자가 닫으면 다음 거절까지 닫힌 채다. 머리글 오류 표시는 프로젝트가 고른다. 기본: 구역 칸에 오류(클라이언트·서버)가 있으면 머리글에 「!」, 화면 낭독기는 제목과 `messages.sectionErrors(count)`(기본 `오류 N개`)를 읽는다. `errorMarker={(errorCount) => …}`를 주면 그 표시로 바꾼다(예: 보이는 "오류 2개" 배지). 바꾼 표시는 화면 낭독기가 읽을 문구까지 책임진다. 키트 `Form` 밖의 폼은 `FormSection`(`form`·`fields`·`title`·`errorLabel`, 선택 `errorMarker`·`headingClassName`)을 같은 규칙으로 쓴다. `headingClassName`은 구역 제목 줄(접는 구역은 h2, 그 밖에는 legend)의 모양만 바꾼다. 구역 열림·오류 수를 프로젝트가 따로 만들지 않는다.
- `Form.Failure`: 폼 수준 한 줄. 칸에 붙지 못한 저장 실패와, 저장 뒤 완료 처리 실패(다시 시도 = 완료 처리만)를 보인다. 서버 필드 오류가 모두 칸에 붙은 검증 실패는 그리지 않는다. 위치는 놓는 곳이 정한다.
- `Form.File`: 값은 `FormFileValue`(`empty`·`existing{name}`·`selected{file}`·`removed`). 지금 파일 이름을 상태에서 그리고 입력의 설명으로 잇는다. 선택 창을 열었다 취소해도 값은 그대로이고, 지우는 길은 제거 버튼 하나다(기존 파일이면 `removed`). 고른 File은 다른 칸 오류·재마운트·대화창 열고 닫기·저장 실패 뒤에도 같은 객체로 남아 다시 저장하면 그대로 보낸다. 업로드와 `removed`의 요청 변환은 `save`가 한다.
- `Form.Submit`은 저장 중·확인 대기·완료 처리 중에 `aria-disabled`로 잠긴다(`disabled`로 바꾸지 않아 포커스가 남는다). `Form.Cancel`도 그동안 잠긴다. 저장 중 표시는 폼 종류로 갈린다.
  - 등록·수정 폼은 `useSaveForm({ progress: 'create' | 'edit' })`로 종류를 선언한다. 저장하는 동안(완료 창이 없으면 완료 처리·이동이 끝날 때까지) 앱 셸의 `FullPageProgress`가 화면 전체를 덮고 그 종류의 문구를 띄운다. 버튼 안 진행 표시는 그리지 않는다. 최소 표시·지연은 없다.
  - 선언하지 않은 폼(로그인·대화창 폼)은 덮개 없이 저장 요청·완료 처리 중 저장 버튼 안 글자 앞에 스피너가 선다(`ButtonProgress`). 낭독용 숨김 문구·상태 영역은 키트가 정하지 않고 프로젝트가 알맞게 표현한다. 버튼은 진행 중 클릭되지 않고(`aria-disabled`) 접근성 이름은 바뀌지 않는다.
  - 저장 함수가 저장 도중 사용자에게 묻는다면(예: 지워질 회차 확인) 그 물음을 `save`의 세 번째 인자 `step.waitForUser(물음)`으로 감싼다. 묻는 동안 덮개가 내려가고 답한 뒤 저장이 이어지면 다시 덮는다. 감싸지 않으면 물음 창 뒤에 "수정 중" 덮개가 남는다.
- `Form.Cancel to={...}`: 입력이 있으면 취소 문구로 한 번 묻고 이동한다. `Form.Dialog` 안이면 그 대화창을 닫는다. 저장 중이면 아무것도 하지 않는다.
- 저장 확인창: `useSaveForm({ confirm: true })`(또는 `secondary`의 `confirm`)의 저장 전 확인창은 `<Form>`이 그리고, 내용은 `<Form confirm={{ title?, confirmLabel?, cancelLabel?, body?: (values) => … }}>`로 준다. `body`는 제출한 값(snapshot)을 받고 그 값으로 저장한다. 덮개를 선언한 폼은 확인하면 닫히고 덮개가 저장 중을 맡는다(확인창 → 덮개 → 완료 창). 선언하지 않은 폼은 저장 중에 닫히지 않고 확인 버튼 안에 진행 표시를 둔다.
- 저장 완료 확인창: `useSaveForm({ acknowledge: true })`(또는 `secondary`의 `acknowledge`)의 완료 확인창도 `<Form>`이 그리고, 내용은 `saved={{ title?, confirmLabel?, body? }}`로 준다. 확인이 `onSaved`(보통 이동)를 한 번 실행한다. Esc·바깥 클릭으로 닫히지 않는다.
- 비동기 `onSaved(result, step)`에서 추가 조회를 기다리면, 그 뒤 이동·상태 변경 직전에 `step.isCurrent()`를 확인한다. 폼 unmount·대상 교체·해당 완료 시도 종료 뒤에는 false다. 키트가 수명을 판정하며 프로젝트가 별도 시도 번호를 만들지 않는다. 이미 실행한 효과나 서버 처리를 되돌리지는 않는다.
- 확인창 내용은 타입으로 강제한다. `useSaveForm`이 돌려주는 editor 타입이 confirm·acknowledge 선언(기본·두 번째 저장 어느 쪽이든)을 표식으로 담아, 켠 단계의 `confirm`·`saved` prop이 없으면 타입 오류, 끈(생략·`false`) 폼에 넣어도 타입 오류다. 값을 미리 알 수 없는 `boolean`은 켤 수 있는 것으로 보고 prop을 요구한다. 확인창 부품을 화면에 따로 배치하지 않는다(`Form.Confirm`·`Form.Saved`는 없다). `useSaveForm`에 타입 인자를 직접 적으면 표식을 추론하지 못하므로 적지 않는다. editor를 다른 부품에 넘길 때도 `SaveFormEditor<V>`처럼 표식 없이 적으면 두 확인창 prop을 모두 요구하므로, `ReturnType<typeof useXxx>`처럼 만든 쪽의 타입을 그대로 넘긴다.
- Enter: 폼에서 Enter는 기본적으로 제출(저장 버튼 클릭)이다. 단, 폼 안에서 입력한 값을 [추가] 버튼이 목록에 넣는 입력칸(제목 입력 + [추가]로 목록에 넣는 칸 등)에서는 Enter가 제출 대신 [추가] 클릭으로 동작한다. 줄마다 자기 칸인 배열 줄 입력(등급명·회차 날짜 등)의 글자 칸 Enter는 앱이 `FormDefaults arrayRowEnter`로 한 번 정한다: `'submit'`(기본)은 폼 제출, `'add'`는 그 배열의 새 줄 추가다(아래 「줄 추가·삭제·이동 입력」). 모달 안 입력칸의 Enter는 그 모달의 확인(모달 폼 제출)이며 바깥 폼은 제출되지 않는다. 키트에서: 일반 칸은 `Form.Submit`이 있는 `<Form>`이 받으므로 칸에서 Enter를 막지 않는다. 값을 목록에 넣는 [추가] 칸은 `onKeyDown={rows.enterAdds(add)}`. 목록 검색어 칸의 키 연결은 [web-kit-list](../web-kit-list/SKILL.md)를 따른다(기본 복사본은 Enter = 추가 후 검색). 모달은 `Form.Dialog` 안에 자기 `<Form>`과 `Form.Submit`을 둔다.
- `Form.Dialog`: 대화창 안 하위 폼(자기 `useSaveForm`). 안쪽 제출(버튼·Enter)은 안쪽만 검증·저장하고 바깥 폼의 저장·검증 오류·확인창을 건드리지 않는다. 바깥에 오류가 있어도 안쪽 제출은 막히지 않는다. 닫기·취소는 그 안의 폼만 보고 묻는다(바깥이 dirty여도 바깥 이탈 확인은 뜨지 않는다). 하위 결과를 바깥 값에 넣으면 바깥이 dirty가 되어 이후 이탈은 바깥 기준으로 묻는다. 입력이 있어도 묻지 않고 닫는 대화창은 안쪽을 `<Form protect={false}>`로 둔다.
- 이탈: `FormGuard`가 등록된 폼 중 하나라도 입력이 기준선과 다르면 Router 이동·브라우저 이탈을 한 번 묻고, 저장 중이면 묻지 않고 막는다. 저장 성공 뒤 이동은 묻지 않는다. Router를 거치지 않는 이탈(같은 메뉴 다시 누르기)은 `useLeave()(run, reason)`로 같은 판정을 받는다. 확인 뒤 `run`이 이동하면 `ignoreBlocker: true`로 이동한다. 로그인 같은 제품 예외만 `<Form protect={false}>`. 이 값은 해당 폼의 보호 등록 자체를 제외하므로 변경 경고와 저장 중 Router·브라우저 이탈 차단이 함께 빠진다. 검증·중복 제출 잠금·기준선 처리는 남고 `Form.Cancel`의 진행 중 잠금도 유지된다. 기존 등록 화면의 보호 정책을 이 예시만으로 바꾸지 않는다.
- 문구는 앱 기본(`FormDefaults`·`DialogDefaults`·`FormGuard messages`(까닭별: navigate·cancel))이 한 번 주고(`FormDefaults`에는 앱 전체의 배열 줄 Enter 정책 `arrayRowEnter`도 함께 둔다), 화면의 `<Form messages>`는 그 폼에서만 키별로 덮으며 `formatError`(칸 오류 값 → 문구)·`renderFailure(failure, place)`(place: save·completion·options, `undefined`면 키트 문구, `null`이면 그 자리에 그리지 않음)는 그 폼에서 통째로 바꾼다. 모양은 프로젝트 shadcn 테마 변수와 복사본의 Tailwind 클래스로 바꾼다(키트 스타일시트는 없다). 화면마다 다른 크기는 좁은 표시 입구로 준다: `Form.Section headingClassName`, `Form.Text`·`Form.Select controlClassName`(입력 칸 자체, 기본 클래스 뒤에 합친다). 라벨·오류·접근성 연결은 바뀌지 않으며, 감싸는 요소에서 `[&_input]`처럼 안쪽을 칠하지 않는다. 새 화면마다 Field·이탈 확인·확인창을 다시 만들지 않는다.

## 앱 기본 문구

실제 조립 예: [apps/starter/src/app/AppCopyDefaults.tsx](../../references/apps/starter/src/app/AppCopyDefaults.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

폼·대화창 기본 문구는 키트가 아니라 앱이 정한다. 앱 맨 위(대화창·폼을 그리는 모든 화면의 바깥, 보통 i18n Provider 안) 한 곳에 둔다.

- `DialogDefaults labels={{ close, confirm, cancel }} confirmation?={{ renderFailure?, completionMessage?, retryLabel?, canSendAgain? }}`: 이 아래 `Dialog`·`ConfirmDialog`·`AlertDialog`(폼·목록 일괄 작업·이탈 확인이 그리는 창 포함)의 기본 버튼·진행 문구와 `ConfirmationDialog`의 실패·완료 문구. 창에 준 `closeLabel`·`confirmLabel`·`cancelLabel`·`pendingLabel`·`renderFailure`·`completionMessage`·`retryLabel`이 그 창에서만 앞선다. 폼 없이 대화창만 설치한 앱도 이것만 둔다.
- 실패 뒤 버튼: `confirmation.canSendAgain(failure)`는 "요청이 이 실패로 끝났을 때 같은 요청을 다시 보내도 되는가"의 앱 판정이다(받는 값은 요청이 던진 실패 그대로). 앱이 이 한 곳에서 선언하고 `ConfirmationDialog`와 목록 일괄 작업 확인창(web-kit-list)이 같이 쓴다. 키트가 상태를 이 순서로 정한다(`/dialog`의 `AfterFailure`, `confirmationAfterFailure(state, canSendAgain)`): 요청은 성공하고 완료 처리(이동 등)만 실패했으면 판정과 상관없이 완료 처리만 다시 시도(`retry-completion`), 요청이 실패했으면 판정이 거절할 때 실행 버튼을 빼고 [닫기]만 남기고 초점을 [닫기]에 둔다(`close`, registry `ConfirmDialog closeOnly`), 허용하면 같은 요청을 다시 보낸다(`retry`). 선언하지 않으면 늘 `retry`다(기존 동작). 화면마다 판정을 다시 계산하지 않는다.
- `FormDefaults messages formatError? renderFailure?`: 이 아래 모든 `<Form>`의 문구(`FormMessages` 전체)·칸 오류 해소·실패 문구. `formatError`가 없으면 첫 문자열 오류(서버 필드 오류는 검증 코드), `renderFailure`가 없으면 키트 문구(`messages.saveFailed` 등)다. 폼의 확인창도 대화창 부품이므로 `DialogDefaults`도 함께 둔다.
- `FormGuard messages`: 이탈 확인 문구 전체(`navigate`·`cancel`·`navigationFailed`).
- 목록·상세의 앱 기본값은 registry `list`의 `ListDefaults`([web-kit-list](../web-kit-list/SKILL.md))·registry `record`의 `RecordViewDefaults`([web-kit-record](../web-kit-record/SKILL.md))로 같은 자리에 둔다. 이 둘은 일부 문구만 받아도 되며 빠진 키는 키트 기본(한국어) 문구다. 다른 언어 앱은 화면에 보이는 키를 모두 준다.
- 문구 집합은 모두 전체를 받는다(참조 정리 확인창 `referenceTitle(count)`·`referenceConfirm` 포함). 키트에 문구가 늘면 소비 앱 타입 검사가 실패하므로 빠진 문구가 조용히 다른 언어로 보이지 않는다. 한국어 앱은 복사본이 내보내는 `defaultFormMessages`·`defaultDialogLabels`·`defaultFormGuardMessages`를 그대로 넘긴다.
- 공급이 없으면 `<Form>`·대화창이 렌더할 때 바로 오류가 난다(`requires <FormDefaults messages>`·`requires <DialogDefaults labels>`). 단위 시험에서 부품만 그릴 때도 같은 공급으로 감싼다.
- 화면마다 문구·`formatError`·`renderFailure`를 넘기는 연결을 따로 만들지 않는다. 그 화면만 다른 값이 필요할 때만 그 `<Form>`에 준다.

## 화면 전체 진행 덮개

실제 조립 예: [apps/starter/src/app/shell/AppShell.tsx](../../references/apps/starter/src/app/shell/AppShell.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

registry `blocking-progress`의 `FullPageProgress messages={{ loading, create, edit, delete, wait? }}`를 앱 셸(로그인 뒤 화면 골격)에 한 번 두고 셸 본문을 children으로 감싼다. 공통 등록·정리·복원은 `/progress`의 `useFullPageProgressBinding`·`FullPageProgressProvider`가 맡고 복사본은 반환 속성과 ref를 연결한다. 문구는 프로젝트가 준다(`wait`는 둘째 줄).
- 무엇이 덮는가: 등록·수정 폼 저장(`useSaveForm({ progress })`), 확인창을 거친 삭제 실행(`useConfirmationState({ progress: 'delete' })`, 아래 「폼 없는 확인」), 페이지 진입 조회(`useList({ progress: 'page' })`·`useRecord(options, id, { progress: 'page' })` — 각 skill), 화면 고유의 진입 대기(`useFullPageProgress('loading', active)`, 예: 수정 폼을 열기 전 보조 조회). 쓰기(등록·수정·삭제)가 조회보다 앞선다. 덮개 밖(셸 없는 화면·단위 시험)에서는 아무 일도 하지 않는다.
- 덮는 동안 children은 `inert`·`aria-busy`(클릭·포커스·낭독에서 빠짐)이고, `role="status"` 영역이 문구를 읽는다. 대화창(portal)은 children 밖이라 덮개 위에서 조작된다(세션 경고·만료, 저장 완료 창). 덮개 층은 `z-40`(shadcn 대화창 `z-50` 아래)이고 배경은 `bg-background/80`이다. 바꾸려면 `full-page-progress.tsx` 복사본의 클래스를 고치되 프로젝트 대화창의 층보다 낮게 둔다. 가운데 진행 표시는 기본이 키트 원형 회전 표시이고 `indicator`(ReactNode)를 주면 그 표시로 바뀐다(덮개째 낭독기에서 숨김, 움직임 줄이기 설정은 표시를 준 프로젝트가 맞춘다).
- 닫힐 때 포커스가 문서 본문으로 밀려나 있으면(inert) 덮기 전 본문에서 마지막으로 포커스한 요소로 돌린다. 기록하는 것은 본문 DOM 안 요소뿐이라, 확인창(portal)을 거친 저장·삭제는 확인창을 연 버튼으로 돌아온다. 그 요소도 사라졌으면 본문 첫 `h1`, 없으면 본문 영역으로 돌린다(문서 본문에 두지 않는다). 본문에 포커스한 적이 없으면(첫 진입) 옮기지 않는다. 완료 창·오류 칸·대화창이 가진 포커스는 건드리지 않는다(칸 없는 저장 실패는 오류 문구가 `role=alert`로 읽히고 포커스는 저장 버튼에 돌아온다).
- 덮지 않는 것: 목록 검색·정렬·페이지 이동(이전 결과를 보인 채 조회), 단건 언어 전환·재조회, 선택지 조회(그 칸의 상태), 다운로드(버튼 잠금 + 옆 진행 표시), 선언하지 않은 쓰기(상태 변경·대화창 폼 저장·`List.BulkAction`).

## 기본 부품

실제 조립 예: [apps/starter/src/app/NoticeOutlet.tsx](../../references/apps/starter/src/app/NoticeOutlet.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

기본 부품(`Button`·`Input`·`Textarea`·`Select`·`Checkbox`)은 shadcn 설치본을 쓰고 registry `inputs`는 그 부품이 키트가 기대는 속성(버튼 기본 type=button 등)을 지키는지 보는 검사 연결만 둔다. `dialog`는 `Dialog`·`ConfirmDialog`·`AlertDialog`, `pending`은 `Pending`, `blocking-progress`는 `FullPageProgress`를 제공한다. 진행 등록은 `/progress`의 `useFullPageProgress`, 대화창 연결은 `useDialogBinding`·`useConfirmBinding`·`useAcknowledgeBinding`을 쓴다. 대화창은 열린 순간 첫 칸에 포커스하고 Tab·Shift+Tab 순환을 창 안에서 같은 이벤트로 처리한다(포커스가 창 밖에 한 순간도 나가지 않는다). `ConfirmDialog`는 실행 중(`pending`) 닫기·재실행을 막고, `AlertDialog`는 확인만 받으며 연타해도 한 번만 알린다. 둘 다 `pending`이면 실행 버튼 안 글자 앞에 스피너가 서고 버튼은 잠긴다.
- `ButtonProgress`(`pending`, `children` = 버튼 글자): 진행 중인 버튼 안 표시. 글자 앞에 스피너(`data-icon="inline-start"`)만 넣는다. 낭독용 문구·`role="status"`는 두지 않는다(프로젝트가 정한다). 잠금은 부르는 쪽이 `disabled` 또는 `aria-disabled`로 한다. 목록 다운로드·[목록 다시 조회]·덮개를 선언하지 않은 `Form.Submit`·확인창 실행 버튼이 쓰는 그 부품이다. 키트 폼으로 아직 옮기지 않은 화면도 같은 규칙이다: 등록·수정 저장이면 `useSaveForm`에 `progress`를 주고 버튼만 잠근다, 그 밖의 진행이면 버튼을 잠그고 그 버튼의 글자를 `ButtonProgress`로 감싼다. 버튼 옆에 따로 두지 않는다.
- `Pending`(`label`): 상태 영역 하나만 그리는 단독 부품. 버튼 동작 밖(예: 영역 로딩)에서 직접 배치할 때만 쓴다.
- 칸·구역·폼 한 줄의 기본 여백 초기화는 0 우선순위(`:where`)라 프로젝트의 간격 유틸리티(`space-y-*` 등)가 그대로 적용된다.

## headless 연결

실제 조립 예: [apps/starter/src/shared/ui/web-kit/form/form.tsx](../../references/apps/starter/src/shared/ui/web-kit/form/form.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

headless는 화면 배치 없이 상태와 연결 함수만 쓰는 방식이다. 특수 표현도 `/form`의 `useFormRootBinding`·`useFormFieldBinding`·`useFormDialogScope`·`useFormCancel`과 Provider를 사용한다. ref는 실제 요소를 가리키는 참조이고 반환된 이벤트·속성과 함께 해당 요소에 연결한다. 제출·참조 확인·값 적용·오류 focus 순서를 복사본에서 다시 만들지 않는다. registry 폼은 이 연결을 이미 포함한다.

## 화면 선언

- schema: 동기 Standard Schema(zod 4). 비동기 검증은 받지 않는다. 폼 값의 File·Blob은 복사되지 않고 그대로 저장 함수까지 간다.
- `source { id, values }`: 원본을 폼 값으로 바꾼 것. 등록 화면이면 기본값이다.
- `save(values, submitted)`: 서버가 저장 결과를 주면 폼 값으로 바꿔 `{ saved }`로 돌려준다. 요청 전에 화면 절차가 거절하면(먼저 조회가 필요한 검사·업로드 실패·확인창 취소) `throw new FormRejection(칸 목록 [{ field, message }], root?)`. 서버가 칸 정보(필드 오류) 없이 업무 거절로 답한 실패를 칸으로 보이는 일은 `save` 안의 try/catch가 아니라 아래 `rejectedField`로 선언한다. 저장이 일부라도 반영됐을 수 있는 실패에는 쓰지 않는다. 키트가 서버 필드 오류와 같은 길로 처리하므로(아래 「실패」) 화면이 칸에 오류를 직접 붙이거나 구역을 열거나 포커스를 예약하지 않는다.
- 필요할 때만 선언하는 것:
  - `confirm`: 유효한 제출을 확인 대기로 보낸다. 켜면 `<Form confirm>` 내용이 필수다(위 「저장 확인창」).
  - `fieldError`: 서버 필드 오류 가운데 기본 연결과 다른 것만 폼 경로·문구로 바꾼다. 기본 연결(옵션 없음 또는 `undefined`)은 서버 경로와 같은 폼 경로의 칸에 붙이고, 칸에는 문구 대신 검증 코드를 둔다. 문구는 앱 기본값(`FormDefaults`)의 `formatError`가 `serverFieldError(errors[0])`로 검증 코드를 읽어 고른다(`formatError`가 없거나 서버 오류에 `undefined`를 돌려주면 폼 문구 `fieldInvalid`가 보인다. 서버 원문·검증 코드는 사용자에게 보이지 않는다). `{ field }`만 돌려주면 경로만 바꾸고 문구는 기본과 같으며, `message`를 주면 그 문구다. `null`이면 칸에 붙이지 않고 폼 수준에 남긴다: 같은 이름이 다른 값을 가리킬 때(요청의 `status`가 폼의 다른 칸에서 옴)와 요청이 줄을 거르거나 모양을 바꿔 서버 줄 번호가 폼 줄과 맞지 않을 때 쓴다. 목록 전체 오류는 `Form.Array`가 같은 `formatError`를 거친 문구 `rows.message`로 넘긴다. `rows.message`를 그리지 않는 배열은 배열 이름 오류에 `null`을 돌려준다(붙이면 보이지 않는데 폼 수준 한 줄도 숨는다). 돌려준 경로는 제출 때 기준이고, 그 뒤 줄 작업은 키트가 따라간다. 칸에 붙지 못한 오류(폼에 없는 경로·숨은 칸·고칠 수 없는 칸·제출 뒤 바뀐 값)는 폼 수준 실패로 남는다.
  - `rejectedField(failure)`: 서버가 칸 정보 없이 거절한 저장 실패(예: 결과 코드·세부 코드가 "이미 있는 아이디")를 `{ field, message }`로 바꾼다. 키트는 반영되지 않은 것이 확정되고(`resultUnknown` 아님) 서버 필드 오류가 없는 `RequestFailure`에만 부른다. 돌려준 칸에는 `FormRejection`과 같은 규칙으로 붙이고 폼 수준에는 남기지 않는다. 칸에 붙지 못하면(칸이 없거나 숨었거나 제출 뒤 값이 바뀜) 원래 실패가 폼 수준에 남는다. `undefined`면 원래 실패 그대로다.
  - `reveal(fields)`: 키트 구역(`Form.Section fields`·`FormSection`)이 아닌 프로젝트 고유의 접힌 영역(탭 등)을 오류 포커스 전에 연다. 거절마다(클라이언트 검증 실패·서버 필드 오류 도착(늦은 도착 포함)·`FormRejection`) 실패 칸 목록으로 한 번 불린다. 제출 횟수를 세어 열지 않는다. 키트 구역은 스스로 열린다.
  - `onSaved(result)`: 이동·알림·추가 요청. 저장 함수가 돌려준 값을 그대로 받는다(등록 뒤 새 id 등). 완료 재시도도 처음과 같은 결과 객체(`Object.is`)를 받으므로, 완료 중 이미 한 일(안내 등)을 그 객체에 표시해 재시도에서 건너뛸 수 있다. Promise를 반환해 후속 완료까지 잠금을 유지한다. 일반 오류를 던지면 `completionFailure`이며 `Form.Failure`의 재시도(또는 `complete()`)는 저장 없이 후속만 다시 실행한다. 이미 시작한 프로젝트 async 함수 안의 추가 부수효과 취소와 여러 후속 요청 중 일부 성공의 중복 방지는 프로젝트가 책임진다.
  - 완료 과정에서 업무상 이전 결과가 무효가 됐다면 프로젝트가 정리를 끝내고 **새 저장 요청이 안전할 때만** `return new DiscardSaveAttempt(reason)`(`/form`)을 쓴다. 예: 세션을 끝낸 로그인 취소. 키트는 완료 결과를 버리고 이전 기준선을 복원하며 현재 입력을 보존해 `idle`로 돌린다. 저장 성공으로 반영한 정규화만 되돌리고 진행 중 편집은 보존한다. `reason`은 `completionFailure`와 `renderFailure(reason, 'completion')`으로 안내하되 완료 재시도 버튼·저장 완료 확인창은 닫는다. 자동 제출하지 않으며 사용자가 새로 제출한다. `clearFailureOnEdit(reason)`이 true면 제출 입력과 달라진 동안 안내를 숨기고 새 제출 때 지운다. source.id를 바꿔 폼을 새로 만들거나 폼 잠금을 직접 풀지 않는다. 정리가 실패하면 일반 오류를 던져 완료만 다시 시도한다.
  - `acknowledge`: 저장 뒤 사용자 확인(`complete()`)을 기다린 다음 `onSaved`를 실행한다. 켜면 `<Form saved>` 내용이 필수다.
- 입력 control의 id는 `fieldId(name)`을 쓰고, 같은 id를 `FieldFrame`에 넘긴다. 체크 트리(`CheckboxTree`)는 그 id를 `id`로 받으며, 검증 오류의 focus가 그 그룹으로 온다.
- 줄을 추가·삭제하는 입력은 아래 「줄 추가·삭제 입력」을 따른다.

## 선택과 추가 행동

보호 제외는 입력이 남아도 떠날 때 묻지 않는 화면(로그인 등)에 `<Form protect={false}>`로 선언한다. 저장(요청·응답 반환)과 완료(세션 시작·이동)는 `save`가 응답만 돌려주고 `onSaved`가 세션 시작·이동을 하는 것으로 나눈다. 저장 후 추가 조회는 `onSaved`가 하고, 그 조회가 실패하면 키트가 완료 단계만 다시 시도한다(저장 요청은 다시 보내지 않는다). 완료 확인(`acknowledge`)을 켜면 확인 창을 닫은 뒤 `onSaved`의 이동이 실행된다. 저장 뒤 효과(세션 시작·이동·후속 조회)는 `save`에 넣지 않고 `onSaved`에 둔다. schema·서버 요청·후속 업무는 프로젝트가 정하고 저장 상태 기계를 새로 만들지 않는다. primary와 secondary의 완료 선언은 각 동작에 따로 준다.

폼과 `blocking-progress` 또는 `checkbox-tree`를 함께 설치하면 registry 검사 연결이 `/testing/unit/combinations`로 자기 UI 복사본의 조합 검사도 등록한다. 둘 중 하나만 설치한 프로젝트에는 그 조합을 요구하지 않는다. 덮개와 폼의 서버 오류 초점 브라우저 화면은 `/testing/fixtures/combinations`를 쓴다.

폼만 채택한 소비 검사는 `/testing/unit/form`과 registry가 연결한 의존 검사 입구를 쓴다. 작은 검사 입구와 실제 최소 소비의 기준은 [소비 안내](../../docs/checking.md)를 따른다.

## 줄 추가·삭제·이동 입력

연락처·회차처럼 줄을 늘렸다 줄이는 입력은 항상 `Form.Array`(부품 없이 쓰면 `FormArrayField`)로 만든다. 폼 라이브러리의 배열 필드(`mode="array"`)를 직접 조립하지 않는다.

- 줄 작업은 `rows.append`·`rows.remove`·`rows.move(from, to)`로 한다. 부품 밖(headless 화면)에서는 `/form`의 `appendRow`·`removeRow`·`moveRow(form, path, …)`를 이벤트 처리 안에서 부른다. TanStack의 `pushFieldValue`·`removeFieldValue`·`moveFieldValues`를 직접 쓰지 않는다: 중첩 배열에서 경로의 첫 번호(바깥 줄)를 바꿔 다른 줄의 오류를 옮기고, 줄 key가 고정된 화면에서는 다시 마운트되는 칸이 옮긴 오류를 지운다.
- 새 줄과 함께 다른 칸을 바꾸면 `appendRow(form, path, row, [{ field, value }])`로 두 값을 같은 변경에 담는다. 프로젝트가 연결할 값을 정하고, 키트가 참조 판정 뒤 저장소에 함께 반영한다.
- 키트 줄 작업 뒤에는 칸 오류(클라이언트·서버)가 각자 줄을 따라간다(중첩 배열 포함). 저장 중에 줄을 지우거나 옮긴 뒤 온 서버 필드 오류는 제출한 그 줄의 지금 위치에 붙고, 그 줄이 지워졌으면 칸 대신 폼 한 줄(`unattachedFieldErrors`)로 간다. 줄 정체성은 키트 줄 작업 기록으로 판단한다(값 안의 key로 추측하지 않는다).
- React key는 값 안의 줄 식별(예: 새 줄을 만들 때 넣은 `key`)을 쓴다.

- 삭제 버튼은 `rows.canRemove`가 참일 때 각 줄에 그린다. 현재 줄 수가 `minItems`보다 클 때만 삭제할 수 있다. 최소 한 줄이 필요한 프로젝트는 `minItems={1}`을 지정한다. 최소 줄 수를 생략하면 마지막 줄도 삭제할 수 있다.
- 줄이 많아 한 칸을 바꿀 때 다른 줄까지 다시 그리면 안 되는 입력은 [web-kit-list의 반복 줄](../web-kit-list/SKILL.md)대로 줄 부품을 나누고 `watchRenders`로 센다.
- 빈 줄 하나를 더하는 배열은 `Form.Array add={() => appendRow(editor.form, name, 빈줄())}`를 주고 [추가] 버튼은 `rows.add`를 부른다. `rows.add`가 상한(`maxItems`)·추가 전 검사·초점을 맡는다: 최대 줄 수면 아무것도 하지 않는다. `checkAdd={(items) => 거절 ? { field, message } : undefined}`(예: 같은 이름 줄)가 거절하면 줄을 더하지 않고 그 칸 오류 자리에 `message`(폼 `formatError`를 거친다)를 보이며 그 칸으로 초점을 옮긴다. 이 오류는 그 칸이 고쳐져 검사가 통과하면 사라진다. 통과하면 `add`를 부르고(Promise면 끝난 뒤) 새 줄의 첫 입력칸으로 초점을 옮긴다. 초점은 그 배열을 감싼 요소 안에서만 찾는다(같은 칸 이름의 다른 폼·배열로 가지 않는다). `add`는 끝에 한 줄을 더한다.
- 줄 안 글자 칸의 Enter: `FormDefaults arrayRowEnter="add"`인 앱에서는 제출하지 않고 가장 안쪽 배열의 `rows.add`를 부른다. `add`가 없는 배열(화면에서 줄을 더하지 않는 목록)이나 최대 줄 수면 줄도 더하지 않고 제출도 하지 않는다. 여러 줄 칸(줄바꿈)·체크·검색 선택·버튼의 Enter, 한글 조합 중이거나 수정키와 함께 누른 Enter, 줄 안에서 연 대화창(포털) 폼의 Enter는 배열이 받지 않는다. 기본(`'submit'`)에서는 줄 안 글자 칸의 Enter도 폼 제출이다. 배열마다 정책을 적지 않는다. registry `Form.Array`는 `add`가 있거나 정책이 `'add'`일 때만 줄들을 `display: contents` 요소(`data-slot="form-array"`)로 감싸 초점 범위와 Enter를 받는다(그 밖의 배열은 DOM을 바꾸지 않는다). 부품 없이 `FormArrayField`를 쓰면 `add`·`checkAdd`·`rowEnter`를 직접 넘기고 줄을 감싼 요소에 `{...rows.scope}`를 펼치며, 추가 거절 문구는 칸에서 `useFormArrayAddIssue(name)`로 읽는다.
- 입력한 값을 [추가]가 새 줄로 넣는 입력칸(예: 제목 입력 + [추가])에는 `onKeyDown={rows.enterAdds(add)}`를 건다. Enter는 추가 버튼의 `add`를 그대로 부른다. 그래서 추가 버튼이 빈 값에서 오류를 보이면 Enter도 같은 오류를 보인다. 폼 제출은 하지 않고, 한글 조합 중이거나 최대 줄 수일 때는 추가하지 않는다. 줄마다 자기 칸인 배열 줄 입력에는 걸지 않는다(그 칸의 Enter는 위의 앱 정책을 따른다).
- `rows.items`는 줄 안의 값이 바뀔 때도 새로 그려져, 추가 버튼이 낡은 값을 보지 않는다.
- 목록 전체 오류(줄 수 검사, 서버가 배열 이름으로 거절한 오류)는 `rows.message`(폼 `formatError`를 거친 문구, 없으면 `undefined`)로 그린다. registry `Form.Array`는 원본 오류 값을 넘기지 않는다. 부품 없이 `FormArrayField`를 쓰면 `rows.errors`를 받으므로 폼과 같은 변환으로 문구를 고른다.
- 프로젝트가 정하는 것: 빈 줄의 값(`add`), 추가 전 업무 검사와 그 문구(`checkAdd`), 최소·최대 줄 수(`minItems`·`maxItems`), 줄 안 Enter 정책(앱 한 곳), 줄의 모양과 문구.

## 키트 보장

- 제출 흐름:
  - 제출은 `submit()` 하나다. 이미 떠 있는 blur 오류가 있어도 전체 검증을 다시 돌린다. 검증에 실패하면 저장과 확인창이 0건이고, 화면 순서상 첫 오류 입력으로 focus한다. 칸을 떠날 때의 검증은 TanStack 필드 `validators.onBlur`로 둔다.
  - 진행 중이거나 확인 대기 중일 때의 재제출은 무시한다.
  - 확인창이 있든 없든 저장 경로는 하나다. 확인창에 보여 준 snapshot S와 실행하는 S는 같다(`stage.values`).
- 성공:
  - 저장 결과가 있으면 그것이, 없으면 S가 기준선이 된다.
  - 저장 중에 입력이 그대로였다면 저장 결과를 입력에도 넣는다. 바뀌었다면 입력을 보존하고 기준선만 바꾼다.
  - `isDirty`는 현재 값이 기준선과 다른지를 뜻한다. 차이로 요청을 만드는 화면은 `baseline`을 읽는다(직접 따로 들지 않는다).
  - 저장이 끝나면 단계는 `saved`다. `onSaved`는 그 직후(`acknowledge`면 `complete()` 때) 한 번 실행되고 재조회를 기다리지 않는다. 끝날 때까지(Promise면 settle까지) 제출은 잠긴다.
  - 완료 처리(`onSaved`) 실패는 `completionFailure`이며 성공한 저장을 되돌리지 않는다. 단계는 `saved`에 남아 다시 저장 요청이 나가지 않고, `complete()`가 완료 처리만 다시 한다.
- 실패:
  - 실패는 `failure`에 그대로 담기고 `cancelled`만 빠진다. 입력과 기준선은 유지된다.
  - 서버 필드 오류는 화면에 있고 고칠 수 있으며 제출 값과 현재 값이 같은 필드에만 붙는다(배열 경로는 제출 뒤 줄 작업을 따라 옮긴 위치). 붙지 못한 오류(저장 중 바뀐 필드, 지워진 줄, 폼 경로로 바꾸지 못한 것, 화면에 없는 필드, disabled 칸)는 `unattachedFieldErrors`로 나온다. 다음 제출이 지난 서버 오류를 지운다.
  - `save`가 던진 `FormRejection`도 같다: 칸 문구는 서버 오류와 같은 자리에 같은 조건(제출 값 = 지금 값, 줄 작업 추적, 화면에 있고 고칠 수 있는 칸)으로 붙고, 구역·`reveal`을 펼친 뒤 화면 순서 첫 오류 칸에 포커스한다. 다음 제출이 지운다.
  - `formFailure`는 폼 수준에 보일 실패다. 서버 필드 오류가 모두 칸에 붙은 검증 실패면 `undefined`다. `FormRejection`은 root가 있거나 붙지 못한 칸이 있으면 남고, 칸이 모두 붙고 root가 없으면(칸도 없으면 조용한 중단) `undefined`다. `Form.Failure`는 `renderFailure`가 정하지 않으면 root 문구를 보인다.
  - 입력 탓인 실패(예: 로그인 아이디·비밀번호 불일치)는 `clearFailureOnEdit(failure)`가 true를 돌려주게 하면, 지금 입력이 실패한 제출 때 입력과 달라지는 동안 `failure`·`unattachedFieldErrors`에서 빠진다. 연결 실패처럼 입력과 무관한 실패는 false로 두어 남긴다. 기본은 지우지 않는다.
  - `failure.resultUnknown`이면 반영 여부를 확인할 수 없다는 뜻이다. 다시 저장하기 전에 다시 읽기를 안내하는 일은 화면이 정한다.
- 원본 재도착(같은 `id`의 새 `values`):
  - 입력이 기준선과 같으면 교체한다.
  - 다르면 입력을 유지한다.
  - 확인 대기·저장 중이면 끝난 뒤에 판단한다.
- `id`가 바뀌거나 화면을 떠나면 진행 중이던 저장 결과(기준선·오류·focus·`onSaved`)를 적용하지 않는다.
- 실행 수명을 연결한 앱(web-kit-http 「실행 수명」)에서는 방문이 바뀐 경우도 같다. 저장 실패는 앱의 `onFailure`에 `action`으로 먼저 알리고, `'handled'`면 폼에 실패 줄을 만들지 않는다(입력은 그대로, 다시 저장할 수 있다). `FormRejection`은 요청 실패가 아니라 알리지 않는다. 저장 함수의 `step.isCurrent()`는 이 저장이 아직 현재 제출이고 시작한 화면에 있는지 답한다: 사전 조회 뒤에 쓰기를 보내는 저장(아이디 확인 → 등록)은 거짓이면 쓰기를 시작하지 않는다. 방문이 끝났는데(앱이 `leave`를 부른 순간) 같은 폼이 남아 있으면 확인 대기·저장 중·완료 확인·완료 처리 중을 모두 풀고 안내와 서버 칸 오류를 지운다(입력은 둔다). `onSaved` 안의 `step.isCurrent()`도 거짓이 된다. 저장한 로그인이 바뀐 뒤에는 완료 확인을 눌러도 `onSaved`를 실행하지 않는다. 확인창(`useConfirmationState`)도 같다: 방문이 끝나면 열린 확인·진행·완료 기록을 버려 새 방문이 바로 새 확인을 열 수 있다. 완료 처리만 다시 시도하는 보장은 방문이 그대로인 경우(주소를 바꾸기 전에 이동이 실패)의 것이다.

## 프로젝트 연결

- headless 화면도 패키지 hook·Provider의 확인창·이탈 판정을 표현에 연결한다(이탈은 `useLeave`·`FormGuard`의 판정). registry 폼을 쓰는 화면에는 별도 보호를 겹치지 않는다. `onSaved`가 불리는 순간 화면은 이미 저장 결과를 반영한다(저장 중 입력이 그대로면 clean, 바뀌었으면 입력을 보존한 dirty). 그러므로 저장 직후 이동에서 이탈 보호를 우회하지 않는다.
- 오류 문구는 `createFormMessages(prefix)`로 번역 참조를 저장하고, 렌더할 때 해소한다.
- 서버 필드 이름이 폼 경로와 같으면 연결을 적지 않는다. 다를 때(이름이 다름·같은 이름이 다른 값·줄을 걸러 보냄)만 `fieldError`가 대응이나 `null`을 정하고, 칸 정보 없는 서버 거절과 칸의 대응은 `rejectedField`가 정한다. 검증 코드별 문구는 폼마다 두지 않고 앱의 `formatError` 한 곳에서 고른다.

## 폼 없는 확인 실행

실제 조립 예: [starter의 확인창 복사본 검사](../../references/apps/starter/src/shared/ui/web-kit/checks/dialog.test.tsx.txt)에서 `useConfirmationState`와 `ConfirmationDialog`를 함께 쓰는 부분. 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

삭제·상태 변경처럼 입력 없이 확인만 받는 작업은 `/dialog`의 `useConfirmationState`에 실행 함수와 실패 처리를 연결하고, `request`로 대상을 정한다. registry `dialog`의 `<ConfirmationDialog confirmation={confirmation} title={…}>`에 그 결과를 넘기면 열기·닫기, 진행·실패 표시, 확인 버튼을 연결한다. 삭제면 `progress: 'delete'`를 선언한다. 실행 중 화면 전체 진행 덮개가 `messages.delete` 문구로 덮는 동안 확인창은 내려가고, 실패가 이 창에 남는 경우 덮개가 닫히면 확인창과 실패 문구가 다시 보인다. 그 밖의 확인 실행은 덮개를 선언하지 않으며 확인창 안에 진행을 표시한다.

`run`에는 서버 요청을, 선택 `onSuccess`에는 요청 성공 뒤 무효화·알림·화면 이동을 둔다. 후속 처리가 실패하면 결과를 보관하므로 다음 확인은 `onSuccess`만 재실행한다. 재실행은 `run`이 돌려준 같은 결과 객체(`Object.is`)를 받는다(복사본이 아니다). 이때 `state.completed`가 참이다. 후속 실패 창을 닫았다 다시 열어도 같은 `identity`와 같은 확인 값(`Object.is`, id 같은 안정적인 값 권장)이면 요청 결과를 유지한다. 후속 처리까지 성공하거나 대상이 바뀌면 기록을 버린다. 후속 처리만 재시도할 때는 삭제 덮개 대신 확인창 안 진행 표시를 쓴다. 후속 처리의 여러 단계 중 이미 끝난 알림 등은 소비자가 중복되지 않게 연결한다. `identity`에는 현재 상세 id처럼 대상을 구별하는 값을 준다. 값 변경과 unmount는 이전 확인의 늦은 완료를 무효화하지만 이미 전송한 서버 요청을 취소하지 않는다. `onSuccess`가 기다리는 작업 뒤에 화면 이동·알림을 실행한다면 전달된 `isCurrent()`를 먼저 확인한다. 함수 안에서 시작한 외부 부수효과를 키트가 되돌려 주지는 않는다.

## 확인 방법

실제 조립 예: [apps/starter/src/shared/ui/web-kit/checks/form-ui.test.tsx](../../references/apps/starter/src/shared/ui/web-kit/checks/form-ui.test.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

registry 항목을 채택하면 함께 설치한 검사 연결 파일을 자기 단위·브라우저 CI에서 실행하고 `web-kit-check`를 필수 단계로 둔다. starter 통과로 대신하지 않는다. 실제 사용 UI와 검사 대상의 일치는 별도 검토로 판정한다. 설치·결과 파일 연결은 [소비 안내](../../docs/checking.md)를 따른다.

- 프로젝트가 자기 칸 틀·확인창을 만들면 `/testing`의 `checkFieldAdapter`·`checkConfirmDialogAdapter`로 연결을 확인하고, 공통 적합성 검사를 자기 CI에서 계속 실행한다.
- 화면 흐름에서 관찰할 것:
  - 클라이언트 검증 실패 시 요청 0건과 첫 오류 focus
  - 저장 중 중복 요청 0건
  - 저장 중 입력 보존
  - 레코드 전환 뒤 이전 결과 미적용
- focus·키보드·Dialog는 실제 브라우저로도 확인한다.

## 공용 선택과 읽기 쉬운 연결

`Form.Choice`는 같은 필드 검증·별표·오류 초점에 registry `choice`의 `Choice`를 연결한다. 공통 선택·검색 수명은 `/choice`의 `useChoiceBinding`이 맡는다. 값은 단일 leaf ID 또는 다중 leaf ID 배열이며 가지는 값이 아니다. 전체 선택지를 `nodes`로 받는 칸은 준비된 선택지 밖 값을 표시·검증·제출에서 뺀다. 폼 원본 값은 유지하고 표시·제출 값을 계산하므로 이 정리만으로 사용자 변경이나 이탈 보호가 생기지 않는다. `Form.Select`와 같은 `status`(`ready`·`loading`·`{ failure }`)·`onRetry`로 선택지 상태를 연결한다. 생략 시 `ready`인 고정 선택지로 간주하므로 서버 선택지는 상태를 반드시 넘긴다. 로딩·실패 중에는 저장값을 유지하며 칸 자리에 불러오는 중·실패·재시도를 보인다. `search` 함수로 일부 결과만 받는 서버 검색 모양은 결과 밖 기존 선택을 유지한다. 다른 칸의 편집과 명시적 폼 참조 검증은 그대로 지킨다. `nodes`에 트리, `appearance`에 vertical/horizontal/dropdown/menu/search를 준다. 단일 menu에서 가지는 탐색만, 다중 트리에서 가지는 전체·일부·없음을 구분한다. leaf의 `label`은 펼친 목록에, `summaryLabel`(없으면 `label`)은 닫힌 칸 요약과 선택 칩에 보인다. 가지 제목 아래에서는 짧은 이름으로 충분하지만 닫힌 칸에서는 어느 가지인지 함께 보여야 할 때 준다. `search(text, signal)`을 주면 기본 250ms 입력 정지 후 서버를 조회하며 늦은 이전 결과는 버린다. 서버 코드·선택지 내용·표시 문구는 프로젝트가 제공한다.

저장 요청 변환과 후속 처리는 `saveProduct`처럼 책임을 드러내는 이름 있는 함수로 연결한다. 한 줄 값 선택·인자 전달까지 별도 함수로 만들지는 않는다. 화면 배치, 업무 연결, 반복 UI는 책임에 따라 분리하고 파일 개수를 강제하지 않는다.

`Choice`의 단일 선택 해제는 `clearLabel`을 지정했을 때만 제공한다. `placeholder`만으로 해제를 허용하지 않는다. 검색 상자(`appearance="search"`)는 목록이 닫힌 채 Esc를 눌러도 고른 값을 지우지 않는다(단일·다중 모두). 지우는 길은 해제 버튼과 입력 비우기다. Esc는 위로 전해져 대화창 닫기 같은 바깥 동작에 쓰인다. 서버 검색 함수가 다시 만들어져도 진행 중 검색은 유지한다. 검색 범위가 상위 값에 따라 달라지면 `searchKey`에 해당 원시 값 배열을 전달해 이전 검색을 취소하고 다시 조회한다.

## 같은 폼의 두 번째 저장

`useSaveForm({ schema, save, secondary: { schema: draftSchema, save: saveDraft, onSaved } })`로 임시저장처럼 다른 검증을 선언하고 `<Form.Submit mode="secondary">임시 저장</Form.Submit>`으로 실행한다. `secondary`의 schema 출력 타입은 해당 save에 추론된다. 두 저장은 제출 잠금·오류 처리·기준선·이탈 보호를 공유한다. 기본 저장의 필수 오류가 남아 있어도 두 번째 검증이 통과하면 저장할 수 있다. 두 번째 동작의 `confirm`·`acknowledge`·`onSaved`는 기본 동작에서 상속하지 않는다. 확인창·완료 확인창 내용은 같은 `<Form>`의 `confirm`·`saved` prop으로 준다(두 저장 중 하나라도 켜면 필수). 실제 필수 칸·요청·성공 뒤 이동은 프로젝트 서버 계약으로 정한다.

## 폼 안 원본과 참조

`references`에 `{ source: values => 원본ID목록, fields: values => 참조필드경로목록, onRemove, message }`를 선언한다. 참조 칸 값은 문자열 ID 또는 ID 배열이며 빈 문자열은 참조 없음이다. 원본 이름은 현재 원본에서 표시하고 이름을 ID로 삼지 않는다. 원본 칸 값 자체가 참조 기준이면 그 값을 ID로 선언한다.

- `clear`(기본): 삭제·해제·값 교체로 끊기는 참조를 세고 확인 후 원본 변경과 함께 정리한다. 단일 값은 빈 문자열, 배열은 제거된 ID만 뺀다. 연쇄 참조도 함께 정리하며 삭제될 행 안의 참조는 세지 않는다.
- `block`: 영향을 받는 참조가 있으면 변경을 적용하지 않고 `message`를 표시한다.
- `validate`: 변경은 허용하고 두 저장 모두 끊긴 참조를 칸 오류로 거절한다.
- `clearSilently(value, previous)`: `clear`에서 이 칸을 묻지 않고 비울지 칸마다 정한다. `value`는 정리 전 칸 값, `previous`는 변경 전 원본 ID다. 참이면 확인 수에 넣지 않고 같은 변경에서 정리한다. 예: 원본을 모두 고른 칸(「전체」)은 지워도 잃는 선택이 없어 묻지 않는다. 묻는 칸이 함께 있으면 한 번 묻고 모두 정리한다. 이 칸을 `fields`에서 빼고 따로 정리하지 않는다(빼면 저장 검사도 보지 못한다).

상위 칸을 바꾸면 하위 칸을 비워야 하는 관계(국가 → 지역, 유형 → 권한, 고른 항목이 허용하지 않는 옵션)는 `clearOnChange: (field, values) => 비울칸경로목록`으로 선언한다. `field`는 사용자가 바꾼 칸 경로(줄 안이면 `blocks[2].ticketType`처럼 줄 경로까지), `values`는 바꾼 뒤 값이다. 내용이 실제로 바뀔 때만 불리고 같은 변경에서 비우므로 상위만 바뀐 중간 상태가 없으며, 참조 정리도 같은 후보로 판정한다. 비운 값은 배열 `[]`, 글자 `''`, 체크 `false`, 그 밖 `undefined`다. 비운 칸의 하위 칸은 따라가지 않으므로 연쇄는 모두 나열한다. 칸 부품의 `onChange`에서 `setFieldValue`로 따로 비우지 않는다.

키트 `Form.Field`의 `change`, 입력 부품, `Form.Array`와 공개 줄 작업은 이 경로를 쓴다. 직접 값을 변경하는 자체 입력은 `requestFormChange(form, 변경후전체값, accepted => 값반영)`을 사용한다. `writeFormValues`는 허용된 전체 값 중 바뀐 루트 칸만 반영하는 도우미다. raw TanStack 값 변경은 확인 절차를 우회하지만 두 저장의 최종 참조 검사에서는 거절된다. 관계 선언을 바꾸는 것은 프로젝트 정책 변경이며 원본·관계 함수는 값을 수정하지 않는 순수 함수로 제공한다.

확인 중 값이 한 번이라도 달라지거나 편집 대상이 바뀌거나 폼이 내려가면 이전 확인은 취소된다. 저장·저장 확인 중에는 참조 정리 확인이 필요한 새 변경을 시작하지 않는다. 관계가 없는 기존 입력 변경과 늦은 응답 보호는 유지한다. 확인 문구는 앱 기본 `FormDefaults messages`의 `referenceTitle(count)`·`referenceConfirm`(그 폼만 다르면 `<Form messages>`), 거절 문구는 관계의 `message`로 준다.


## 조건부로 숨기는 칸

`useSaveForm`의 `conditionalFields(values)`에 현재 칸마다 `{ field, visible, emptyValue }`를 돌려준다. 칸 경로와 빈 값은 입력 타입으로 검사한다. `visible`은 현재 값으로 계산하고, 숨긴 칸도 선언 목록에 유지한다. 배열 줄은 ``values.rows.map((row, index) => ({ field: `rows[${index}].detail`, visible: showDetail(row), emptyValue: '' }))``처럼 줄마다 선언한다. 폼 칸은 이 선언을 읽어 그리지 않으므로 화면에서 조건을 다시 쓰지 않는다. 직접 만든 표현은 `editor.isVisible(name)` 또는 `useFormFieldBinding`의 `visible`을 읽는다. `Form.Section` 접기는 칸·값·검증을 유지하는 별개 동작이다.

키트는 원시 입력을 숨기는 순간 비우지 않는다. 검증·필수 판정·제출에는 숨긴 칸을 `emptyValue`로 바꾼 계산 값을 쓴다. 빈 값의 모양은 프로젝트 서버 계약으로 정한다. 숨긴 부모 아래 경로도 표시·필수 판정·오류 부착에서 제외한다. 숨긴 칸에 도착한 서버 오류는 기존 붙지 못한 오류로 폼 한 줄에 보인다.

검증 규칙은 schema 하나가 정본이다. 조건부 필수는 **같은 조건 함수**를 표시 선언과 schema에서 참조해 표현한다. 키트는 schema를 재작성하거나 실패한 입력을 성공한 출력이라고 간주하지 않는다. 따라서 보이는 칸의 schema 변환 출력도 보존한다. 예:

```ts
const showDetail = (values: { enabled: boolean }) => values.enabled;
const schema = z.object({ enabled: z.boolean(), detail: z.string() }).superRefine((values, context) => {
  if (showDetail(values) && values.detail === '') {
    context.addIssue({ code: 'custom', path: ['detail'], message: '내용을 입력해 주세요.' });
  }
});
const editor = useSaveForm({
  schema, source, save,
  conditionalFields: values => [{ field: 'detail', visible: showDetail(values), emptyValue: '' }],
});
```

숨긴 칸의 빈 값을 schema가 거절하면 저장하지 않고 폼 한 줄로 알린다. 오류를 조용히 지워 저장하지 않는다. 두 저장 모두 각자의 schema가 같은 조건 함수를 참조해 숨김의 빈 값을 받아야 한다. 다른 칸 오류가 있어도 조건부 규칙이 돌아야 하는 경우는 위 필수 표시 절을 따른다.

숨김→보임 때는 마지막 기준선의 값으로 복원한다. 등록은 처음 기본값, 수정은 불러온 값, 저장 성공 뒤에는 저장된 값이다. 새 배열 줄은 `append`에 넘긴 최초 줄 값이 원래 값이며 저장 뒤에는 저장된 줄 값이다. 기존 줄은 키트 줄 작업 기록을 따라 원래 줄 값을 복원한다(값 안 key로 추측하지 않는다).

이탈 보호는 **현재 제출에 쓰는 계산 값과 저장 기준선의 차이**를 본다. 숨김 때문에 원래 있던 값 대신 빈 값을 보내게 되면 변경이다. 다른 변경 없이 숨김→보임으로 원래 값으로 돌아오면 변경이 아니다. 준비된 선택지 밖 값 정리는 기존처럼 양쪽에 같은 선택지 투영을 적용하므로 그 정리만으로 변경이 되지 않는다.

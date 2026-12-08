// 파일 책임: 줄을 늘리고 줄이고 옮기는 배열 입력의 규칙을 한 곳에 둔다 — 삭제 가능 여부, 새 줄 하나 더하기(`rows.add`: 상한·추가 전 검사·
// 거절 칸 오류와 초점·새 줄 첫 입력칸 초점), 줄 안 글자 칸의 Enter 정책(앱이 정하는 'submit' | 'add'), 값을 목록에 넣는 [추가] 칸의 Enter = 추가.
// 줄의 모양과 문구는 프로젝트가 그린다. 줄 작업은 rows.ts가 맡아 칸 오류·서버 오류가 줄을 따라간다(중첩 배열 포함).
import { useStore, type AnyFieldApi, type DeepKeysOfType, type DeepValue, type FieldComponent } from '@tanstack/react-form';
import { createContext, createElement, useContext, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { appendRow, moveRow, removeRow } from './rows';
import { formFieldControlId } from './save-form';

type ArrayItem<TValues, TName extends DeepKeysOfType<TValues, unknown[]>> =
  DeepValue<TValues, TName> extends (infer TItem)[] ? TItem : never;

/** useSaveForm의 form처럼 배열 필드를 그릴 수 있는 폼. 검증기 인자는 의도적으로 지운다. */
export interface ArrayForm<TValues> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly Field: FieldComponent<TValues, any, any, any, any, any, any, any, any, any, any, any>;
}

/**
 * 줄 안 글자 칸에서 누른 Enter의 뜻. 앱이 한 곳(registry `FormDefaults`의 `arrayRowEnter`)에서 정하고 배열마다 적지 않는다.
 * - `'submit'`(기본): 일반 칸처럼 페이지 폼 제출이다.
 * - `'add'`: 제출하지 않고 그 배열의 `rows.add`를 부른다. `add`가 없는 배열이거나 최대 줄 수면 줄도 더하지 않고 제출도 하지 않는다.
 */
export type FormArrayRowEnter = 'submit' | 'add';

/** 추가 전 검사가 거절한 이유: 오류를 보일 칸(폼 칸 경로)과 문구. 문구는 칸 오류처럼 폼의 formatError를 거쳐 보인다(번역 참조 가능). */
export interface FormArrayAddIssue {
  readonly field: string;
  readonly message: string;
}

export interface FormArrayRows<TItem> {
  readonly items: readonly TItem[];
  readonly errors: readonly unknown[];
  /** 지금 줄을 더할 수 있는지(최대 줄 수 미만). */
  readonly canAdd: boolean;
  /** 지금 줄을 지울 수 있는지(최소 줄 수 초과). 거짓이면 삭제 버튼을 그리지 않는다. */
  readonly canRemove: boolean;
  /**
   * 새 줄 하나를 더한다. [추가] 버튼과 줄 안 Enter('add' 정책)가 같은 이 입구를 쓴다. 배열에 `add`를 주지 않았으면 아무것도 하지 않는다.
   * 최대 줄 수면 아무것도 하지 않는다. `checkAdd`가 거절하면 줄을 더하지 않고 그 칸에 오류를 보이며 초점을 옮긴다(오류는 그 칸이 고쳐질 때까지 남는다).
   * 통과하면 `add`를 부르고(Promise면 끝난 뒤) 새 줄의 첫 입력칸으로 초점을 옮긴다. 초점은 이 배열을 감싼 요소(`scope`) 안에서만 찾는다.
   */
  readonly add: () => void;
  readonly append: (value: TItem) => void;
  readonly remove: (index: number) => void;
  /** 줄 하나를 from에서 to로 옮긴다. 칸 오류는 각자 줄을 따라간다. */
  readonly move: (from: number, to: number) => void;
  /**
   * 입력한 값을 [추가]가 목록에 넣는 칸(예: 제목 입력 + [추가])의 onKeyDown. Enter가 그 [추가]의 일을 그대로 부르게 한다.
   * 줄마다 자기 칸인 배열 줄 입력에는 걸지 않는다(그 칸의 Enter는 앱의 줄 안 Enter 정책을 따른다).
   * 폼 제출은 막고, 한글 조합 중이거나 수정키가 함께 눌렸으면 아무것도 하지 않는다.
   * 최대 줄 수에서는 추가하지 않으며 제출도 하지 않는다.
   */
  readonly enterAdds: (add: () => void) => (event: KeyboardEvent) => void;
  /**
   * 배열 줄을 감싸는 요소에 펼친다(registry `Form.Array`가 이미 한다). 새 줄 초점을 찾는 범위이고, 'add' 정책의 줄 안 Enter를 받는다.
   * 이 요소 밖(포털로 그린 대화창 등)에서 올라온 키, 다른 폼의 칸 키는 받지 않는다.
   */
  readonly scope: {
    readonly ref: (node: HTMLElement | null) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
}

/** 배열 안 칸이 읽는 추가 거절. 가장 안쪽 배열의 거절이 앞선다. */
const AddIssueContext = createContext<FormArrayAddIssue | undefined>(undefined);

/** 이 칸에 보일 추가 거절 문구(없으면 undefined). registry 칸 부품이 칸 오류 대신 보인다. */
export function useFormArrayAddIssue(field: string): string | undefined {
  const issue = useContext(AddIssueContext);
  return issue?.field === field ? issue.message : undefined;
}

export function FormArrayField<TValues, const TName extends DeepKeysOfType<TValues, unknown[]>>({
  form,
  name,
  minItems = 0,
  maxItems = Number.POSITIVE_INFINITY,
  add,
  checkAdd,
  rowEnter = 'submit',
  children,
}: {
  readonly form: ArrayForm<TValues>;
  readonly name: TName;
  readonly minItems?: number;
  readonly maxItems?: number;
  /** 새 줄 하나를 끝에 더하는 일(예: `() => appendRow(form, name, 빈줄())`). 상한·추가 전 검사·초점은 키트가 감싼다. */
  readonly add?: () => unknown;
  /** 추가 전 업무 검사(예: 같은 이름 줄). 거절이면 `{ field, message }`, 통과면 undefined. */
  readonly checkAdd?: (items: readonly ArrayItem<TValues, TName>[]) => FormArrayAddIssue | undefined;
  /** 줄 안 글자 칸 Enter의 뜻. registry `Form.Array`는 앱 설정(`FormDefaults arrayRowEnter`)을 넘긴다. */
  readonly rowEnter?: FormArrayRowEnter;
  readonly children: (rows: FormArrayRows<ArrayItem<TValues, TName>>) => ReactNode;
}) {
  return (
    <form.Field name={name} mode="array">
      {(field) => (
        <Rows
          field={field}
          name={name}
          minItems={minItems}
          maxItems={maxItems}
          add={add}
          checkAdd={checkAdd as ((items: readonly unknown[]) => FormArrayAddIssue | undefined) | undefined}
          rowEnter={rowEnter}
        >
          {children}
        </Rows>
      )}
    </form.Field>
  );
}

/** 브라우저가 Enter로 폼을 제출하는 글자 입력 종류. 체크·라디오·파일·버튼류는 Enter의 뜻이 다르다. */
const TEXT_INPUT_TYPES = new Set(['text', 'email', 'password', 'tel', 'url', 'search', 'number', 'date', 'time', 'datetime-local', 'month', 'week']);

/** 이 배열 범위 안, 같은 폼의 글자 입력칸에서 수정키·한글 조합 없이 누른 Enter인가. 여러 줄 칸·검색 선택(combobox)·포털 안 칸은 아니다. */
function isRowTextEnter(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing) return false;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || !event.currentTarget.contains(target)) return false;
  if (target.getAttribute('role') === 'combobox' || !TEXT_INPUT_TYPES.has(target.type)) return false;
  // 범위 안에 DOM으로 그린 다른 폼(포털이 아닌 하위 폼)의 칸은 그 폼의 Enter다.
  return target.form === event.currentTarget.closest('form');
}

/** 범위 안에서 줄 index의 첫 입력칸. 칸 id는 `formFieldControlId(formId, 경로)`라 그 줄 경로로 시작하는 control id를 찾는다. */
function rowControl(scope: HTMLElement, formId: string, name: string, index: number): HTMLElement | undefined {
  const prefix = formFieldControlId(formId, `${name}[${index}]`);
  return Array.from(scope.querySelectorAll<HTMLElement>('input, textarea, select, button, [tabindex]')).find((element) => {
    if (!element.id.startsWith(prefix)) return false;
    const rest = element.id.slice(prefix.length);
    // 칸 경로가 줄 경로에서 끝나거나 `.칸`·`[n]`으로 이어지는 control만(라벨·오류·설명 요소는 위 선택자에서 이미 빠진다).
    if (rest !== '' && !rest.startsWith('.') && !rest.startsWith(encodeURIComponent('['))) return false;
    if (element instanceof HTMLInputElement && element.type === 'hidden') return false;
    return !(element as HTMLInputElement).disabled && element.getAttribute('aria-hidden') !== 'true';
  });
}

/**
 * TanStack Form의 배열 필드는 줄 안의 값만 바뀌면 다시 그려지지 않는다. 추가 버튼이 읽는 items가 낡은 값이 되지 않도록
 * 폼 저장소를 직접 구독해 값과 오류가 바뀔 때마다 새로 그린다.
 */
function Rows<TItem>({
  field,
  name,
  minItems,
  maxItems,
  add,
  checkAdd,
  rowEnter,
  children,
}: {
  readonly field: AnyFieldApi;
  readonly name: string;
  readonly minItems: number;
  readonly maxItems: number;
  readonly add: (() => unknown) | undefined;
  readonly checkAdd: ((items: readonly unknown[]) => FormArrayAddIssue | undefined) | undefined;
  readonly rowEnter: FormArrayRowEnter;
  readonly children: (rows: FormArrayRows<TItem>) => ReactNode;
}) {
  const items = useStore(field.form.store, () => field.form.getFieldValue(name as never) as TItem[]);
  const errors = useStore(field.store, (state) => state.meta.errors);
  const scope = useRef<HTMLElement | null>(null);
  // 추가를 거절한 뒤에만 검사 결과를 칸에 보인다. 그 칸이 고쳐져 검사가 통과하면 표시를 거둔다(다음 거절까지 다시 보이지 않는다).
  const [issueShown, setIssueShown] = useState(false);
  const issue = issueShown ? checkAdd?.(items) : undefined;
  if (issueShown && issue === undefined) setIssueShown(false);
  const parentIssue = useContext(AddIssueContext);
  const canAdd = items.length < maxItems;
  const canRemove = items.length > minItems;
  const formId = (field.form as { readonly formId: string }).formId;

  /** 새 줄(index)이 그려질 때까지 몇 프레임 기다려 그 줄의 첫 입력칸에 초점을 둔다. */
  function focusRow(index: number, frames = 10) {
    const node = scope.current;
    const control = node === null ? undefined : rowControl(node, formId, name, index);
    if (control !== undefined) control.focus();
    else if (frames > 0 && node !== null) requestAnimationFrame(() => focusRow(index, frames - 1));
  }

  function addRow() {
    if (add === undefined || !canAdd) return;
    const rejected = checkAdd?.(items);
    if (rejected !== undefined) {
      // 오류 문구를 먼저 그려야 초점을 받은 칸이 그 오류를 설명으로 읽힌다.
      flushSync(() => setIssueShown(true));
      document.getElementById(formFieldControlId(formId, rejected.field))?.focus();
      return;
    }
    setIssueShown(false);
    const index = items.length;
    // add가 거부되면 줄이 늘지 않았으니 초점을 옮기지 않는다. 거부는 add 쪽이 알리고 여기서는 처리하지 않은 거부로 남기지 않는다.
    void Promise.resolve(add()).then(
      () => focusRow(index),
      () => undefined,
    );
  }

  const rows: FormArrayRows<TItem> = {
    items,
    errors,
    canAdd,
    canRemove,
    add: addRow,
    append: (value) => {
      if (canAdd) void appendRow(field.form, name, value);
    },
    remove: (index) => {
      if (canRemove) void removeRow(field.form, name, index);
    },
    move: (from, to) => {
      void moveRow(field.form, name, from, to);
    },
    enterAdds: (enterAdd) => (event) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (canAdd) enterAdd();
    },
    scope: {
      ref: (node) => {
        scope.current = node;
      },
      onKeyDown: (event) => {
        if (rowEnter !== 'add' || !isRowTextEnter(event)) return;
        // 가장 안쪽 배열이 먼저 받는다. 막은 Enter는 바깥 배열이 다시 처리하지 않는다(defaultPrevented).
        event.preventDefault();
        addRow();
      },
    },
  };
  return createElement(AddIssueContext.Provider, { value: issue ?? parentIssue }, children(rows));
}

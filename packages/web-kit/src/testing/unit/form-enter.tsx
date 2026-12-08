// 파일 책임: form-enter 복사본의 공통 적합성 기준과 단언을 소유한다.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeAll, expect, it as baseIt, vi } from 'vitest';
import { z } from 'zod';
import { appendRow, useSaveForm, type FormArrayAddIssue, type FormArrayRowEnter } from '../../form';
import type * as Contract0 from '../contracts/form/ui';
import { conformanceTitle, type ConformanceTarget } from '../target.mjs';
import { formDefaultsWrapper, renderUnder, type FormDefaultsParts } from '../copy-defaults';

/** 소비처가 넘긴 실제 복사본으로 form-enter 보장 전체를 등록한다. */
export function checkFormEnterConformance({ Form, FormGuard, ...copy }: { Form: typeof Contract0.Form; FormGuard: typeof Contract0.FormGuard } & FormDefaultsParts, target: ConformanceTarget) {
  const render = renderUnder(formDefaultsWrapper(copy));
  const it = baseIt;
  const title = (id: string, label: string) => conformanceTitle(id, target, label);
// @vitest-environment jsdom
// 파일 책임: 폼 안 Enter 규칙을 실제 DOM으로 검사한다 — 일반 칸 Enter는 제출, [추가] 버튼이 딸린 칸(`rows.enterAdds`)의 Enter는 [추가],
// 대화창(`Form.Dialog`) 안 칸의 Enter는 그 대화창 폼의 확인이며 바깥 폼은 제출·검증되지 않는다.
// jsdom은 Enter로 폼을 제출하지 않으므로, 브라우저처럼 "막히지 않은 Enter는 그 칸의 폼을 제출한다"를 `pressEnter`가 흉내 낸다.

afterEach(cleanup);
beforeAll(() => {
  window.scrollTo = vi.fn();
});

/** 브라우저의 Enter: keydown이 막히지 않으면 그 칸이 속한 폼을 제출한다(암묵 제출). */
async function pressEnter(input: HTMLElement) {
  await act(async () => {
    const notPrevented = fireEvent.keyDown(input, { key: 'Enter' });
    if (notPrevented) (input as HTMLInputElement).form?.requestSubmit();
  });
}

const schema = z.object({
  title: z.string().min(1, '제목 필요'),
  tags: z.array(z.object({ key: z.string(), value: z.string() })),
  code: z.string(),
});
type Values = z.input<typeof schema>;
const F = Form.of<Values>();
const inner = z.object({ code: z.string().min(1, '코드 필요') });
const I = Form.of<z.input<typeof inner>>();

/** 일반 칸(제목), [추가]가 딸린 태그 칸, 대화창 안 코드 칸을 가진 화면. */
async function mount(title: string) {
  const outerSave = vi.fn(async () => undefined);
  const innerSave = vi.fn(async () => undefined);
  function Screen() {
    const [open, setOpen] = useState(false);
    const editor = useSaveForm({ schema, source: { id: 1, values: { title, tags: [], code: '' } }, save: outerSave });
    const [draft, setDraft] = useState('');
    return (
      <F editor={editor}>
        <F.Text name="title" label="제목" />
        <F.Array name="tags">
          {(rows) => {
            const add = () => {
              if (draft.trim() === '') return;
              rows.append({ key: draft, value: draft });
              setDraft('');
            };
            return (
              <div>
                <input aria-label="태그" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={rows.enterAdds(add)} />
                <button type="button" onClick={add}>
                  추가
                </button>
                <ul aria-label="태그 목록">
                  {rows.items.map((item) => (
                    <li key={item.key}>{item.value}</li>
                  ))}
                </ul>
              </div>
            );
          }}
        </F.Array>
        <p>코드: {editor.form.state.values.code}</p>
        <button type="button" onClick={() => setOpen(true)}>
          코드 입력
        </button>
        <F.Submit />
        {open ? (
          <F.Dialog title="코드 입력" onClose={() => setOpen(false)}>
            <CodeForm
              save={async (code) => {
                await innerSave();
                editor.form.setFieldValue('code', code);
                setOpen(false);
              }}
            />
          </F.Dialog>
        ) : null}
      </F>
    );
  }
  function CodeForm({ save }: { readonly save: (code: string) => Promise<void> }) {
    const editor = useSaveForm({ schema: inner, source: { id: 'c', values: { code: '' } }, save: async (values) => save(values.code) });
    return (
      <I editor={editor} protect={false}>
        <I.Text name="code" label="코드" />
        <I.Submit>확인</I.Submit>
      </I>
    );
  }
  const root = createRootRoute({ component: () => <FormGuard messages={copy.defaultFormGuardMessages}><Outlet /></FormGuard> });
  const page = createRoute({ getParentRoute: () => root, path: '/', component: Screen });
  const router = createRouter({ routeTree: root.addChildren([page]), history: createMemoryHistory({ initialEntries: ['/'] }) });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
  return { outerSave, innerSave };
}

const invalidCount = () => document.querySelectorAll('[aria-invalid="true"]').length;

it(title('G051', '일반 칸의 Enter는 폼을 한 번 제출한다'), async () => {
  const { outerSave } = await mount('공연');
  await pressEnter(screen.getByLabelText('제목', { exact: false }));
  await waitFor(() => expect(outerSave).toHaveBeenCalledTimes(1));
});

it(title('G052', '[추가]가 딸린 칸의 Enter는 [추가]를 한 번 누른 것과 같고, 폼은 제출·검증되지 않는다'), async () => {
  // 제목이 비어 있어 제출되면 검증 오류가 생긴다.
  const { outerSave } = await mount('');
  fireEvent.change(screen.getByLabelText('태그'), { target: { value: 'VIP' } });
  await pressEnter(screen.getByLabelText('태그'));
  expect(within(screen.getByRole('list', { name: '태그 목록' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['VIP']);
  expect((screen.getByLabelText('태그') as HTMLInputElement).value).toBe('');
  await act(async () => undefined);
  expect(outerSave).not.toHaveBeenCalled();
  expect(invalidCount()).toBe(0);
  expect(screen.queryByText('제목 필요')).toBeNull();
});

it(title('G053', '대화창 안 칸의 Enter는 그 대화창 폼의 확인이고, 바깥 폼은 제출·검증되지 않는다'), async () => {
  const { outerSave, innerSave } = await mount('');
  fireEvent.click(screen.getByText('코드 입력'));
  const dialog = await screen.findByRole('dialog', { name: '코드 입력' });
  fireEvent.change(within(dialog).getByLabelText('코드', { exact: false }), { target: { value: 'K1' } });
  await pressEnter(within(dialog).getByLabelText('코드', { exact: false }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '코드 입력' })).toBeNull());
  expect(innerSave).toHaveBeenCalledTimes(1);
  expect(screen.getByText('코드: K1')).toBeTruthy();
  expect(outerSave).not.toHaveBeenCalled();
  expect(invalidCount()).toBe(0);
});

// ── 배열 줄 추가와 Enter. 줄 안 Enter 정책은 앱이 FormDefaults의 arrayRowEnter 한 곳에서 정한다(기본 'submit').
const rowSchema = z.object({
  title: z.string(),
  grades: z.array(z.object({ name: z.string().min(1, '등급명 필요'), note: z.string(), vip: z.boolean(), kind: z.string().optional() })),
  items: z.array(z.object({ name: z.string() })),
  groups: z.array(z.object({ name: z.string(), seats: z.array(z.object({ code: z.string() })) })),
});
type RowValues = z.input<typeof rowSchema>;
const R = Form.of<RowValues>();
const grade = (name = '') => ({ name, note: '', vip: false });
const startRows: RowValues = { title: '공연', grades: [grade('R')], items: [{ name: 'A' }], groups: [{ name: '1층', seats: [{ code: 'A1' }] }] };

/** FormGuard·Router 아래에 화면 하나를 그린다(대화창 폼은 FormGuard가 필요하다). */
async function mountScreen(node: () => ReactNode) {
  const root = createRootRoute({ component: () => <FormGuard messages={copy.defaultFormGuardMessages}><Outlet /></FormGuard> });
  const page = createRoute({ getParentRoute: () => root, path: '/', component: node });
  const router = createRouter({ routeTree: root.addChildren([page]), history: createMemoryHistory({ initialEntries: ['/'] }) });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
}

/**
 * 등급(add·상한 2·추가 전 검사)·항목(add 없음)·그룹(줄 안에 좌석 배열) 배열을 가진 화면.
 * 등급 줄에는 글자 칸·여러 줄 칸·체크·검색 선택이 있다.
 */
async function mountRows({ rowEnter, values = startRows, checkAdd, dialog = false }: { readonly rowEnter?: FormArrayRowEnter; readonly values?: RowValues; readonly checkAdd?: (items: readonly RowValues['grades'][number][]) => FormArrayAddIssue | undefined; readonly dialog?: boolean }) {
  const save = vi.fn(async () => undefined);
  const innerSave = vi.fn(async () => undefined);
  function Screen() {
    const editor = useSaveForm({ schema: rowSchema, source: { id: 'rows', values }, save });
    const [open, setOpen] = useState(false);
    return (
      <copy.FormDefaults messages={copy.defaultFormMessages} arrayRowEnter={rowEnter}>
        <R editor={editor}>
          <R.Text name="title" label="제목" />
          <R.Array name="grades" maxItems={2} add={() => appendRow(editor.form, 'grades', grade())} checkAdd={checkAdd}>
            {(rows) => (
              <div>
                {rows.items.map((_, index) => (
                  <div key={index}>
                    <R.Text name={`grades[${index}].name`} label={`등급 ${index + 1}`} />
                    <R.TextArea name={`grades[${index}].note`} label={`등급 메모 ${index + 1}`} />
                    <R.Checkbox name={`grades[${index}].vip`} label={`VIP ${index + 1}`} />
                    <R.Choice name={`grades[${index}].kind`} label={`분류 ${index + 1}`} appearance="search" nodes={[{ value: 'a', label: 'Alpha' }]} />
                    {dialog && index === 0 ? (
                      <button type="button" onClick={() => setOpen(true)}>
                        코드 입력
                      </button>
                    ) : null}
                    {dialog && index === 0 && open ? (
                      <R.Dialog title="코드 입력" onClose={() => setOpen(false)}>
                        <CodeForm
                          save={async () => {
                            await innerSave();
                            setOpen(false);
                          }}
                        />
                      </R.Dialog>
                    ) : null}
                  </div>
                ))}
                <button type="button" disabled={!rows.canAdd} onClick={rows.add}>
                  등급 추가
                </button>
              </div>
            )}
          </R.Array>
          <R.Array name="items">{(rows) => rows.items.map((_, index) => <R.Text key={index} name={`items[${index}].name`} label={`항목 ${index + 1}`} />)}</R.Array>
          <R.Array name="groups" add={() => appendRow(editor.form, 'groups', { name: '', seats: [{ code: '' }] })}>
            {(groups) =>
              groups.items.map((group, g) => (
                <div key={g}>
                  <R.Text name={`groups[${g}].name`} label={`그룹 ${g + 1}`} />
                  <R.Array name={`groups[${g}].seats` as never} add={() => appendRow(editor.form, `groups[${g}].seats`, { code: '' })}>
                    {(seats) => seats.items.map((_, s) => <R.Text key={s} name={`groups[${g}].seats[${s}].code` as never} label={`좌석 ${g + 1}-${s + 1}`} />)}
                  </R.Array>
                  <output aria-label={`좌석 수 ${g + 1}`}>{group.seats.length}</output>
                </div>
              ))
            }
          </R.Array>
          <R.Submit />
        </R>
      </copy.FormDefaults>
    );
  }
  function CodeForm({ save: saveCode }: { readonly save: () => Promise<void> }) {
    const editor = useSaveForm({ schema: inner, source: { id: 'code', values: { code: '' } }, save: async () => saveCode() });
    return (
      <I editor={editor} protect={false}>
        <I.Text name="code" label="코드" />
        <I.Submit>확인</I.Submit>
      </I>
    );
  }
  await mountScreen(() => <Screen />);
  return { save, innerSave };
}
const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

it(title('form-array-enter-add', "줄 안 Enter 정책이 'add'면 줄 안 글자 칸의 Enter는 제출·검증 없이 새 줄을 더하고 새 줄의 첫 입력칸으로 초점을 옮긴다"), async () => {
  const { save } = await mountRows({ rowEnter: 'add' });
  fireEvent.change(field('등급 1'), { target: { value: 'S' } });
  await pressEnter(field('등급 1'));
  const second = await screen.findByRole('textbox', { name: '등급 2' });
  await waitFor(() => expect(document.activeElement).toBe(second));
  await settle();
  expect(save).not.toHaveBeenCalled();
  expect(invalidCount()).toBe(0);
});

it(title('form-array-add-limit', "'add' 정책에서 상한에 이른 배열과 add가 없는 배열의 줄 안 Enter는 줄도 더하지 않고 폼도 제출하지 않는다"), async () => {
  const { save } = await mountRows({ rowEnter: 'add', values: { ...startRows, grades: [grade('R'), grade('S')] } });
  await pressEnter(field('등급 2'));
  await pressEnter(field('항목 1'));
  await settle();
  expect(screen.queryByRole('textbox', { name: '등급 3' })).toBeNull();
  expect(screen.queryByRole('textbox', { name: '항목 2' })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it(title('form-array-add-button', '[추가](rows.add)는 Enter와 같은 입구다: 새 줄을 더하고 그 줄의 첫 입력칸으로 초점을 옮기며, 상한이면 더하지 않는다'), async () => {
  const { save } = await mountRows({});
  fireEvent.click(screen.getByRole('button', { name: '등급 추가' }));
  const second = await screen.findByRole('textbox', { name: '등급 2' });
  await waitFor(() => expect(document.activeElement).toBe(second));
  fireEvent.click(screen.getByRole('button', { name: '등급 추가' }));
  await settle();
  expect(screen.queryByRole('textbox', { name: '등급 3' })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it(title('form-array-check-add', '추가 전 검사(checkAdd)가 거절하면 줄을 더하지 않고 그 칸에 오류를 보이며 초점을 옮긴다. 고치면 오류가 사라지고 다음 추가는 새 줄로 간다'), async () => {
  const checkAdd = (items: readonly RowValues['grades'][number][]) => {
    const index = items.findIndex((item) => item.name === 'R');
    return index < 0 ? undefined : { field: `grades[${index}].name`, message: '같은 등급명이 있습니다' };
  };
  const { save } = await mountRows({ rowEnter: 'add', checkAdd });
  for (const attempt of ['button', 'enter'] as const) {
    if (attempt === 'button') fireEvent.click(screen.getByRole('button', { name: '등급 추가' }));
    else await pressEnter(field('등급 1'));
    await settle();
    expect(screen.queryByRole('textbox', { name: '등급 2' })).toBeNull();
    expect(field('등급 1').getAttribute('aria-invalid')).toBe('true');
    const describedBy = field('등급 1').getAttribute('aria-describedby') ?? '';
    const error = screen.getByText('같은 등급명이 있습니다');
    expect(describedBy.split(' ')).toContain(error.id);
    expect(document.activeElement).toBe(field('등급 1'));
  }
  fireEvent.change(field('등급 1'), { target: { value: 'VIP' } });
  await waitFor(() => expect(screen.queryByText('같은 등급명이 있습니다')).toBeNull());
  expect(field('등급 1').getAttribute('aria-invalid')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: '등급 추가' }));
  const second = await screen.findByRole('textbox', { name: '등급 2' });
  await waitFor(() => expect(document.activeElement).toBe(second));
  expect(save).not.toHaveBeenCalled();
});

it(title('form-array-enter-targets', "'add' 정책에서도 여러 줄 칸·체크·검색 선택의 Enter, 한글 조합 중·수정키 Enter는 줄을 더하지 않고(여러 줄 칸·조합·수정키는 제출도 아니다), 배열 밖 칸의 Enter는 폼 제출이다"), async () => {
  const { save } = await mountRows({ rowEnter: 'add' });
  // 여러 줄 칸은 줄바꿈, 한글 조합 중·수정키 Enter는 아무 일도 아니다(배열이 막지 않는다).
  expect(fireEvent.keyDown(field('등급 메모 1'), { key: 'Enter' })).toBe(true);
  expect(fireEvent.keyDown(field('등급 1'), { key: 'Enter', isComposing: true })).toBe(true);
  expect(fireEvent.keyDown(field('등급 1'), { key: 'Enter', shiftKey: true })).toBe(true);
  await settle();
  expect(screen.queryByRole('textbox', { name: '등급 2' })).toBeNull();
  expect(save).not.toHaveBeenCalled();
  // 체크·검색 선택의 Enter는 그 부품 자신의 동작이다(제출·목록에서 고르기 등). 배열은 그 Enter로 줄을 더하지 않는다.
  fireEvent.keyDown(screen.getByRole('checkbox', { name: 'VIP 1' }), { key: 'Enter' });
  fireEvent.keyDown(screen.getByRole('combobox', { name: '분류 1' }), { key: 'Enter' });
  await settle();
  expect(screen.queryByRole('textbox', { name: '등급 2' })).toBeNull();
  const before = save.mock.calls.length;
  await pressEnter(field('제목'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(before + 1));
});

it(title('form-array-enter-nested', "'add' 정책에서 배열 안 배열의 칸 Enter는 가장 안쪽 배열만 줄을 더하고 그 줄로 초점을 옮긴다"), async () => {
  await mountRows({ rowEnter: 'add' });
  await pressEnter(field('좌석 1-1'));
  const seat = await screen.findByRole('textbox', { name: '좌석 1-2' });
  await waitFor(() => expect(document.activeElement).toBe(seat));
  expect(screen.getByRole('status', { name: '좌석 수 1' }).textContent).toBe('2');
  expect(screen.queryByRole('textbox', { name: '그룹 2' })).toBeNull();
  await pressEnter(field('그룹 1'));
  const group = await screen.findByRole('textbox', { name: '그룹 2' });
  await waitFor(() => expect(document.activeElement).toBe(group));
});

it(title('form-array-enter-portal', "'add' 정책에서 줄 안에서 연 대화창(포털) 폼의 Enter는 그 대화창 폼의 확인이고 배열 줄은 늘지 않는다"), async () => {
  const { save, innerSave } = await mountRows({ rowEnter: 'add', dialog: true });
  fireEvent.click(screen.getByRole('button', { name: '코드 입력' }));
  const dialog = await screen.findByRole('dialog', { name: '코드 입력' });
  const code = within(dialog).getByRole('textbox', { name: '코드' });
  fireEvent.change(code, { target: { value: 'K1' } });
  await pressEnter(code);
  await waitFor(() => expect(innerSave).toHaveBeenCalledTimes(1));
  await settle();
  expect(screen.queryByRole('textbox', { name: '등급 2' })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it(title('form-array-enter-submit', '줄 안 Enter 정책의 기본값(submit)에서는 줄 안 글자 칸의 Enter가 폼 제출이다(add를 준 배열도 같다)'), async () => {
  const { save } = await mountRows({});
  await pressEnter(field('등급 1'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('textbox', { name: '등급 2' })).toBeNull();
});

it(title('form-array-focus-scope', '새 줄 초점은 그 배열 안에서만 찾는다: 같은 칸 이름의 배열이 앞에 있어도 추가한 배열의 새 줄로 간다'), async () => {
  const schema = z.object({ grades: z.array(z.object({ name: z.string() })) });
  const S = Form.of<z.input<typeof schema>>();
  /** 같은 칸 이름을 쓰는 독립 폼. */
  function Part({ label, rows: initial }: { readonly label: string; readonly rows: number }) {
    const editor = useSaveForm({ schema, source: { id: label, values: { grades: Array.from({ length: initial }, () => ({ name: '' })) } }, save: async () => undefined });
    return (
      <section aria-label={label}>
        <S editor={editor} protect={false}>
          <S.Array name="grades" add={() => appendRow(editor.form, 'grades', { name: '' })}>
            {(rows) => (
              <>
                {rows.items.map((_, index) => (
                  <S.Text key={index} name={`grades[${index}].name`} label={`등급 ${index + 1}`} />
                ))}
                <button type="button" onClick={rows.add}>
                  등급 추가
                </button>
              </>
            )}
          </S.Array>
        </S>
      </section>
    );
  }
  await mountScreen(() => (
    <>
      <Part label="앞 폼" rows={2} />
      <Part label="뒤 폼" rows={1} />
    </>
  ));
  const back = screen.getByRole('region', { name: '뒤 폼' });
  fireEvent.click(within(back).getByRole('button', { name: '등급 추가' }));
  const second = await within(back).findByRole('textbox', { name: '등급 2' });
  await waitFor(() => expect(document.activeElement).toBe(second));
});
}

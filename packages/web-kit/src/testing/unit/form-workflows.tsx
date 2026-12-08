// 파일 책임: form-workflows 복사본의 공통 적합성 기준과 단언을 소유한다.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it as baseIt, vi } from 'vitest';
import { z } from 'zod';
import type * as Contract0 from '../contracts/form/ui';
import { RequestFailure } from '../../failure';
import { useSaveForm, type SaveFormEditor } from '../../form/save-form';
import { moveRow, appendRow } from '../../form/rows';
import type { FormReference } from '../../form/references';
import type { DeepKeys } from '@tanstack/react-form';
import { conformanceTitle, type ConformanceTarget } from '../target.mjs';
import { formDefaultsWrapper, renderUnder, type FormDefaultsParts } from '../copy-defaults';

/** 소비처가 넘긴 실제 복사본으로 form-workflows 보장 전체를 등록한다. */
export function checkFormWorkflowsConformance({ Form, ...copy }: { Form: typeof Contract0.Form } & FormDefaultsParts, target: ConformanceTarget) {
  const render = renderUnder(formDefaultsWrapper(copy));
  const it = baseIt;
  const title = (id: string, label: string) => conformanceTitle(id, target, label);
// @vitest-environment jsdom
// 파일 책임: 두 저장 방식과 폼 내부 참조의 입력·확인·요청·저장 기준선을 실제 공용 부품으로 검사한다.

afterEach(cleanup);

it.each(['text', 'checkbox'] as const)(title('G077', '%s 원본의 참조 정리는 제출 전 조용하고 제출 실패 후 최종 값의 오류를 표시한다'), async (kind) => {
  const schema = z.object({ enabled: z.boolean(), code: z.string(), selected: z.string().min(1, '선택 필요') });
  const C = Form.of<z.input<typeof schema>>();
  /** 참조 정리 뒤에도 기본 폼의 제출 전후 검증 시점을 따른다. */
  function ReferenceValidation() {
    const current = useSaveForm({
      schema,
      source: { id: 1, values: { enabled: true, code: 'a', selected: 'a' } },
      save: async () => { throw new Error('offline'); },
      references: [{ source: (v) => (v.enabled ? [v.code] : []), fields: () => ['selected'], message: '원본 필요' }],
    });
    return (
      <C editor={current} protect={false}>
        <C.Text name="code" label="원본" />
        <C.Checkbox name="enabled" label="사용" />
        <C.Text name="selected" label="참조" />
        <C.Submit>저장</C.Submit>
      </C>
    );
  }
  for (const submitted of [false, true]) {
    const view = render(<ReferenceValidation />);
    if (submitted) await act(async () => fireEvent.click(screen.getByText('저장')));
    if (kind === 'text') fireEvent.change(screen.getByLabelText('원본'), { target: { value: 'b' } });
    else fireEvent.click(screen.getByLabelText('사용'));
    await act(async () => fireEvent.click(screen.getByText('함께 정리')));
    expect((screen.getByLabelText(/^참조/) as HTMLInputElement).value).toBe('');
    if (submitted) expect(screen.getByRole('alert').textContent).toBe('선택 필요');
    else expect(screen.queryByRole('alert')).toBeNull();
    view.unmount();
  }
});

it(title('G078', '두 번째 검증 실패는 오류 칸에 초점을 주고 입력 교정 후 기본 추가 필수 없이 저장한다'), async () => {
  const draftSave = vi.fn(async () => undefined);
  /** 임시 저장은 제목만 요구하고 기본 저장은 코드도 요구한다. */
  function DraftValidation() {
    const current = useSaveForm({
      schema: strict,
      source: { id: 1, values: initial },
      save: primary,
      secondary: { schema: loose.extend({ title: z.string().min(1, '임시 제목 필요') }), save: draftSave },
    });
    return (
      <F editor={current} protect={false}>
        <F.Text name="title" label="제목" />
        <F.Text name="code" label="코드" />
        <F.Submit mode="secondary">임시 저장</F.Submit>
      </F>
    );
  }
  render(<DraftValidation />);
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  expect(screen.getByRole('alert').textContent).toBe('임시 제목 필요');
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^제목/)));
  expect(draftSave).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '임시 제목' } });
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  expect(draftSave).toHaveBeenCalledTimes(1);
  expect(primary).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});
const loose = z.object({
  title: z.string(),
  code: z.string(),
  sources: z.array(z.object({ id: z.string(), label: z.string() })),
  choice: z.string(),
  mirror: z.array(z.string()),
});
const strict = loose.extend({ title: z.string().min(1, '제목 필요'), code: z.string().min(1, '코드 필요') });
type Values = z.input<typeof loose>;
const initial: Values = {
  title: '',
  code: '',
  sources: [
    { id: 'a', label: '첫 항목' },
    { id: 'b', label: '둘째 항목' },
  ],
  choice: 'a',
  mirror: ['a', 'b'],
};
const F = Form.of<Values>();
let editor: SaveFormEditor<Values>;
const primary = vi.fn(async (_values: Values): Promise<void> => undefined);
const secondary = vi.fn(async (_values: Values): Promise<void> => undefined);
afterEach(() => {
  primary.mockClear();
  secondary.mockClear();
});

/** 같은 저장 상태를 사용하는 예시이며 관계와 두 검증만 프로젝트 값으로 제공한다. */
function Example({
  mode = 'clear',
  id = 1,
  confirm = false,
  source = initial,
  rules,
  onSecondarySaved,
  clearOnChange,
}: {
  rules?: readonly FormReference<Values>[];
  clearOnChange?: (field: DeepKeys<Values>, values: Values) => readonly DeepKeys<Values>[];
  onSecondarySaved?: () => void;
  mode?: 'clear' | 'block' | 'validate';
  id?: number;
  confirm?: boolean;
  source?: Values;
}) {
  const references: readonly FormReference<Values>[] = [
    {
      source: (v) => v.sources.map((row) => row.id),
      fields: () => ['choice', 'mirror'],
      onRemove: mode,
      message: '참조를 먼저 바꿔 주세요.',
    },
  ];
  const current = useSaveForm({
    schema: strict,
    source: { id, values: source },
    references: rules ?? references,
    clearOnChange,
    save: primary,
    secondary: { schema: loose, save: secondary, confirm, onSaved: onSecondarySaved },
  });
  editor = current;
  return (
    <F editor={current} protect={false} confirm={{}}>
      <F.Text name="title" label="제목" />
      <F.Text name="code" label="코드" />
      <F.Array name="sources">
        {(rows) => (
          <>
            {rows.items.map((row, index) => (
              <div key={row.id}>
                <F.Text name={`sources[${index}].label`} label={`이름 ${row.id}`} />
                <F.Text name={`sources[${index}].id`} label={`ID ${row.id}`} />
                <button type="button" onClick={() => rows.remove(index)}>
                  삭제 {row.id}
                </button>
              </div>
            ))}
          </>
        )}
      </F.Array>
      <F.Choice name="choice" label="선택" nodes={current.form.state.values.sources.map((row) => ({ value: row.id, label: row.label }))} />
      <F.Choice
        name="mirror"
        label="다중"
        multiple
        nodes={current.form.state.values.sources.map((row) => ({ value: row.id, label: row.label }))}
      />
      <F.Failure />
      <F.Submit>정식 저장</F.Submit>
      <F.Submit mode="secondary">임시 저장</F.Submit>
      <output data-testid="dirty">{String(current.isDirty)}</output>
    </F>
  );
}

it(title('G079', '기본 저장의 필수 오류 뒤에도 두 번째 검증만 통과하면 저장하고 새 입력은 다시 변경 상태다'), async () => {
  render(<Example />);
  await act(async () => fireEvent.click(screen.getByText('정식 저장')));
  expect(primary).not.toHaveBeenCalled();
  await screen.findByText('코드 필요');
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  expect(secondary).toHaveBeenCalledTimes(1);
  expect(secondary.mock.calls[0]?.[0]).toMatchObject({ title: '', code: '' });
  expect(screen.getByTestId('dirty').textContent).toBe('false');
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '새 입력' } });
  expect(screen.getByTestId('dirty').textContent).toBe('true');
});

it(title('G080', '삭제 확인은 남는 두 참조 칸을 세고 취소는 원본을 보존하며 확인은 한 번에 정리한다'), async () => {
  render(<Example />);
  fireEvent.click(screen.getByText('삭제 a'));
  await screen.findByRole('alertdialog', { name: '2곳에서 쓰고 있습니다. 함께 정리할까요?' });
  expect(editor.form.state.values.sources).toHaveLength(2);
  fireEvent.click(screen.getByText('취소'));
  expect(editor.form.state.values.choice).toBe('a');
  fireEvent.click(screen.getByText('삭제 a'));
  await act(async () => fireEvent.click(screen.getByText('함께 정리')));
  expect(editor.form.state.values).toMatchObject({ sources: [{ id: 'b' }], choice: '', mirror: ['b'] });
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  expect(secondary.mock.calls[0]?.[0]).toMatchObject({ choice: '', mirror: ['b'] });
});

it(title('G081', '막기는 원본과 참조를 보존하고 저장 시 오류 방식은 원본 삭제를 허용하되 두 번째 저장도 막는다'), async () => {
  const view = render(<Example mode="block" />);
  fireEvent.click(screen.getByText('삭제 a'));
  expect(screen.getByRole('alert').textContent).toBe('참조를 먼저 바꿔 주세요.');
  expect(editor.form.state.values.sources).toHaveLength(2);
  view.rerender(<Example mode="validate" />);
  await act(async () => fireEvent.click(screen.getByText('삭제 a')));
  expect(editor.form.state.values.sources).toHaveLength(1);
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  expect(secondary).not.toHaveBeenCalled();
  expect(screen.getAllByRole('alert').some((node) => node.textContent === '참조를 먼저 바꿔 주세요.')).toBe(true);
});

it(title('G082', '이름 변경은 선택을 유지하고 ID 변경은 참조 정리를 물으며 다른 입력을 바꾸면 지난 확인은 취소된다'), async () => {
  render(<Example />);
  fireEvent.change(screen.getByLabelText('이름 a'), { target: { value: '새 이름' } });
  expect(screen.getByRole('button', { name: '선택' }).textContent).toBe('새 이름');
  expect(editor.form.state.values.choice).toBe('a');
  fireEvent.change(screen.getByLabelText('ID a'), { target: { value: 'c' } });
  const pending = editor.referenceChange!;
  expect(pending.count).toBe(2);
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '다른 입력' } });
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '' } });
  await act(async () => pending.confirm());
  expect(editor.form.state.values.sources[0]?.id).toBe('a');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it(title('G083', '두 번째 저장 확인값은 고정되고 연속·교차 제출은 하나의 저장만 보낸다'), async () => {
  let finish!: () => void;
  secondary.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  render(<Example confirm />);
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  const submitted = editor.stage.kind === 'confirming' ? editor.stage.values : undefined;
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '후속 입력' } });
  await act(async () => {
    void editor.confirm();
    void editor.submit();
    void editor.submitSecondary?.();
  });
  expect(secondary).toHaveBeenCalledTimes(1);
  expect(primary).not.toHaveBeenCalled();
  expect(secondary.mock.calls[0]?.[0]).toEqual(submitted);
  await act(async () => finish());
  expect(editor.form.state.values.title).toBe('후속 입력');
  expect(editor.isDirty).toBe(true);
});

it(title('G084', '확인 중 레코드가 바뀌면 이전 참조 변경을 새 폼에 반영하지 않는다'), async () => {
  const view = render(<Example />);
  fireEvent.click(screen.getByText('삭제 a'));
  const pending = editor.referenceChange!;
  view.rerender(<Example id={2} source={{ ...initial, title: '다른 원본' }} />);
  await act(async () => pending.confirm());
  await waitFor(() => expect(editor.form.state.values.title).toBe('다른 원본'));
  expect(editor.form.state.values.sources).toHaveLength(2);
});

it(title('G085', '연쇄 참조는 한 번 확인해 모두 정리하고 직접 바꾼 끊긴 참조는 두 저장에서 거절한다'), async () => {
  const rules: readonly FormReference<Values>[] = [
    { source: (v) => v.sources.map((row) => row.id), fields: () => ['choice'], message: '원본 필요' },
    { source: (v) => (v.choice === '' ? [] : [v.choice]), fields: () => ['mirror'], message: '선택 필요' },
  ];
  render(<Example rules={rules} source={{ ...initial, title: '제목', code: '코드', mirror: ['a'] }} />);
  fireEvent.click(screen.getByText('삭제 a'));
  expect(editor.referenceChange?.count).toBe(2);
  await act(async () => editor.referenceChange?.confirm());
  expect(editor.form.state.values).toMatchObject({ choice: '', mirror: [] });
  act(() => editor.form.setFieldValue('choice', 'gone'));
  await act(async () => editor.submit());
  await act(async () => editor.submitSecondary?.());
  expect(primary).not.toHaveBeenCalled();
  expect(secondary).not.toHaveBeenCalled();
});

it(title('G086', '함께 삭제되는 행 안의 참조는 남는 참조 칸 수에 넣지 않는다'), async () => {
  render(
    <Example
      source={{
        ...initial,
        choice: '',
        mirror: [],
        sources: [
          { id: 'a', label: 'a' },
          { id: 'b', label: 'b' },
        ],
      }}
      rules={[
        {
          source: (v) => v.sources.map((row) => row.id),
          fields: (v) => v.sources.map((_, index) => `sources[${index}].label` as const),
          message: '원본 필요',
        },
      ]}
    />,
  );
  await act(async () => fireEvent.click(screen.getByText('삭제 a')));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(editor.form.state.values.sources).toEqual([{ id: 'b', label: 'b' }]);
});

it(title('G087', '두 번째 저장 실패는 입력과 dirty를 보존하고 언마운트 뒤 성공은 완료 작업을 하지 않는다'), async () => {
  secondary.mockRejectedValueOnce(new Error('offline'));
  const completed = vi.fn();
  const view = render(<Example onSecondarySaved={completed} />);
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '보존' } });
  await act(async () => editor.submitSecondary?.());
  expect(editor.isDirty).toBe(true);
  expect(editor.form.state.values.title).toBe('보존');
  expect(screen.getByRole('alert').textContent).toContain('저장하지 못했습니다');
  let finish!: () => void;
  secondary.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () => {
    void editor.submitSecondary?.();
  });
  view.unmount();
  await act(async () => finish());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(completed).not.toHaveBeenCalled();
});

it(title('G088', '체크 해제도 같은 확인을 거쳐 참조를 정리한다'), async () => {
  const schema = z.object({ enabled: z.boolean(), selected: z.string() });
  const C = Form.of<z.input<typeof schema>>();
  let current!: SaveFormEditor<z.input<typeof schema>>;
  /** 체크로 제공되는 원본과 그 원본을 고른 칸을 연결한다. */
  function CheckboxSource() {
    const next = useSaveForm({
      schema,
      source: { id: 1, values: { enabled: true, selected: 'x' } },
      save: async () => undefined,
      references: [{ source: (v) => (v.enabled ? ['x'] : []), fields: () => ['selected'], message: '원본 필요' }],
    });
    current = next;
    return (
      <C editor={next} protect={false}>
        <C.Checkbox name="enabled" label="원본 사용" />
        <C.Text name="selected" label="참조" />
      </C>
    );
  }
  render(<CheckboxSource />);
  fireEvent.click(screen.getByLabelText('원본 사용'));
  expect(current.form.state.values.enabled).toBe(true);
  await act(async () => fireEvent.click(screen.getByText('함께 정리')));
  expect(current.form.state.values).toEqual({ enabled: false, selected: '' });
});

it(title('G089', '두 번째 저장의 폼 전체 검증 문구를 화면에 표시한다'), async () => {
  /** 특정 칸이 아닌 작성 내용 전체를 거절하는 프로젝트 검증이다. */
  function RootValidation() {
    const current = useSaveForm({
      schema: loose,
      source: { id: 1, values: initial },
      save: primary,
      secondary: { schema: loose.refine(() => false, '최소 한 가지 내용을 작성해 주세요.'), save: secondary },
    });
    return (
      <F editor={current} protect={false} formatError={() => undefined}>
        <F.Failure />
        <F.Submit mode="secondary">임시 저장</F.Submit>
      </F>
    );
  }
  render(<RootValidation />);
  await act(async () => fireEvent.click(screen.getByText('임시 저장')));
  expect(screen.getByRole('alert').textContent).toBe('최소 한 가지 내용을 작성해 주세요.');
  expect(secondary).not.toHaveBeenCalled();
});

it(title('G090', '다른 응답을 반환하는 두 저장의 완료 처리는 제출 시점의 동작을 유지한다'), async () => {
  const completed = vi.fn();
  /** 게시 결과와 임시 저장 결과의 모양 및 완료 동작은 서로 독립적이다. */
  function SeparateResults({ label }: { label: string }) {
    const current = useSaveForm({
      schema: loose,
      source: { id: 1, values: initial },
      save: async () => ({ id: 42 }),
      onSaved: (result) => completed(`publish:${result.id.toFixed(0)}`),
      secondary: {
        schema: loose,
        save: async () => ({ draftId: 'draft-1' }),
        confirm: true,
        acknowledge: true,
        onSaved: (result) => completed(`${label}:${result.draftId.toUpperCase()}`),
      },
    });
    editor = current;
    return (
      <F editor={current} protect={false} confirm={{}} saved={{}}>
        <F.Submit mode="secondary">임시 저장</F.Submit>
      </F>
    );
  }
  const view = render(<SeparateResults label="first" />);
  await act(async () => editor.submitSecondary?.());
  view.rerender(<SeparateResults label="later" />);
  await act(async () => editor.confirm());
  expect(completed).not.toHaveBeenCalled();
  await act(async () => editor.complete());
  expect(completed).toHaveBeenCalledExactlyOnceWith('first:DRAFT-1');
  await act(async () => editor.submit());
  expect(completed).toHaveBeenLastCalledWith('publish:42');
});

/** 원본 줄을 지우기 전에 그 칸이 원본을 모두 골랐는가(「전체」). */
const selectedAll = (value: unknown, previous: readonly string[]) =>
  Array.isArray(value) && previous.length > 0 && previous.every((id) => value.includes(id));

it(title('G113', '묻지 않고 비우기로 선언한 칸은 확인 없이 정리하고, 묻는 칸이 함께 있으면 한 번 물어 모두 정리한다'), async () => {
  const rules: readonly FormReference<Values>[] = [
    { source: (v) => v.sources.map((row) => row.id), fields: () => ['choice', 'mirror'], clearSilently: selectedAll, message: '원본 필요' },
  ];
  const view = render(<Example rules={rules} source={{ ...initial, choice: '' }} />);
  await act(async () => fireEvent.click(screen.getByText('삭제 a')));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(editor.form.state.values).toMatchObject({ sources: [{ id: 'b' }], mirror: ['b'] });
  view.unmount();

  render(<Example id={2} rules={rules} />);
  fireEvent.click(screen.getByText('삭제 a'));
  await screen.findByRole('alertdialog', { name: '1곳에서 쓰고 있습니다. 함께 정리할까요?' });
  fireEvent.click(screen.getByText('취소'));
  expect(editor.form.state.values).toMatchObject({ sources: [{ id: 'a' }, { id: 'b' }], choice: 'a', mirror: ['a', 'b'] });
  fireEvent.click(screen.getByText('삭제 a'));
  await screen.findByRole('alertdialog', { name: '1곳에서 쓰고 있습니다. 함께 정리할까요?' });
  expect(editor.form.state.values.mirror).toEqual(['a', 'b']);
  await act(async () => fireEvent.click(screen.getByText('함께 정리')));
  expect(editor.form.state.values).toMatchObject({ sources: [{ id: 'b' }], choice: '', mirror: ['b'] });
});

it(title('G114', '모두 고른 칸에서 원본 줄을 지운 뒤 새 줄을 더해도 지운 ID가 남지 않아 두 저장이 거절되지 않는다'), async () => {
  const rules: readonly FormReference<Values>[] = [
    { source: (v) => v.sources.map((row) => row.id), fields: () => ['mirror'], clearSilently: selectedAll, message: '원본 필요' },
  ];
  render(<Example rules={rules} source={{ ...initial, title: '제목', code: '코드', choice: '' }} />);
  await act(async () => fireEvent.click(screen.getByText('삭제 a')));
  await act(async () => {
    await appendRow(editor.form, 'sources', { id: 'c', label: '새 항목' });
  });
  expect(editor.form.state.values.mirror).toEqual(['b']);
  await act(async () => editor.submitSecondary?.());
  await act(async () => editor.submit());
  expect(secondary.mock.calls[0]?.[0]).toMatchObject({ mirror: ['b'] });
  expect(primary).toHaveBeenCalledTimes(1);
});

it(title('G115', '상위 칸을 바꾸면 선언한 하위 칸을 같은 변경에서 비우고 다른 칸 입력은 하위 칸을 두며 중간 상태를 알리지 않는다'), async () => {
  const clearOnChange = (field: DeepKeys<Values>): DeepKeys<Values>[] => (field === 'code' ? ['choice', 'mirror'] : []);
  render(<Example clearOnChange={clearOnChange} source={{ ...initial, code: 'k' }} />);
  fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '새 제목' } });
  expect(editor.form.state.values).toMatchObject({ choice: 'a', mirror: ['a', 'b'] });
  const seen: { code: string; choice: string }[] = [];
  const subscription = editor.form.store.subscribe(() => {
    const { code, choice } = editor.form.state.values;
    seen.push({ code, choice });
  });
  fireEvent.change(screen.getByLabelText(/^코드/), { target: { value: 'k2' } });
  subscription.unsubscribe();
  expect(editor.form.state.values).toMatchObject({ code: 'k2', choice: '', mirror: [] });
  expect(seen.some((state) => state.code === 'k2' && state.choice === 'a')).toBe(false);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it(title('G116', '하위 칸 비우기는 바뀐 뒤 값으로 판정하고, 내용이 같은 값을 다시 고르면 비우지 않으며, 체크는 해제로 비운다'), async () => {
  const schema = z.object({ items: z.array(z.string()), item: z.string(), extra: z.boolean() });
  type V = z.input<typeof schema>;
  const C = Form.of<V>();
  let current!: SaveFormEditor<V>;
  /** 여럿 고르는 상위 칸(items). 목록이 바뀌면 extra를 비우고, 고른 목록에 'x'가 없을 때만 item도 비운다. */
  function Dependent() {
    const next = useSaveForm({
      schema,
      source: { id: 1, values: { items: ['x', 'y'], item: 'x', extra: true } },
      save: async () => undefined,
      clearOnChange: (field: DeepKeys<V>, values: V): DeepKeys<V>[] =>
        field !== 'items' ? [] : values.items.includes('x') ? ['extra'] : ['item', 'extra'],
    });
    current = next;
    return (
      <C editor={next} protect={false}>
        <C.Field name="items" label="항목">
          {(control) => (
            <>
              <button type="button" onClick={() => control.change(['x', 'y'])}>
                같은 목록
              </button>
              <button type="button" onClick={() => control.change(['x'])}>
                x 남김
              </button>
              <button type="button" onClick={() => control.change(['y'])}>
                x 뺌
              </button>
            </>
          )}
        </C.Field>
      </C>
    );
  }
  render(<Dependent />);
  fireEvent.click(screen.getByText('같은 목록'));
  expect(current.form.state.values).toEqual({ items: ['x', 'y'], item: 'x', extra: true });
  fireEvent.click(screen.getByText('x 남김'));
  expect(current.form.state.values).toEqual({ items: ['x'], item: 'x', extra: false });
  fireEvent.click(screen.getByText('x 뺌'));
  expect(current.form.state.values).toEqual({ items: ['y'], item: '', extra: false });
});

{
const showDetail = (values: { enabled: boolean }) => values.enabled;
const schema = z.object({ enabled: z.boolean(), detail: z.string() }).superRefine((values, context) => {
  if (showDetail(values) && values.detail === '') context.addIssue({ code: 'custom', path: ['detail'], message: '내용 필요' });
});
type Values = z.input<typeof schema>;
const F = Form.of<Values>();
let editor: SaveFormEditor<Values>;
const save = vi.fn(async (_values: Values): Promise<void> => undefined);
afterEach(() => { cleanup(); save.mockClear(); });

/** 조건은 폼 정의 한 곳에만 두고 칸은 같은 선언을 읽어 표시한다. */
function Example({ detail = '10', visible }: { detail?: string; visible?: boolean }) {
  const current = useSaveForm({
    schema,
    source: { id: 1, values: { enabled: true, detail } },
    conditionalFields: (values: Values) => [{ field: 'detail', visible: visible ?? showDetail(values), emptyValue: '' }],
    save,
    fieldError: (error) => ({ field: error.field as 'detail', message: '서버 거절' }),
  });
  editor = current;
  return <F editor={current} protect={false}>
    <F.Checkbox name="enabled" label="사용" />
    <F.Text name="detail" label="내용" />
    <F.Submit>저장</F.Submit>
  </F>;
}

it(title('form-conditional-1', 'F2 숨긴 칸은 원시 입력을 보존하고 빈 값으로 저장한다'), async () => {
  render(<Example />);
  fireEvent.change(screen.getByLabelText(/^내용/), { target: { value: '20' } });
  fireEvent.click(screen.getByLabelText('사용'));
  expect(screen.queryByLabelText(/^내용/)).toBeNull();
  expect(editor.form.state.values.detail).toBe('20');
  await act(async () => { await editor.submit(); });
  expect(save).toHaveBeenCalledWith({ enabled: false, detail: '' }, { enabled: false, detail: '' }, expect.anything());
});

it(title('form-conditional-2', 'F3 숨긴 필수 칸은 저장을 막지 않고 다시 보이면 검증한다'), async () => {
  render(<Example detail="" />);
  fireEvent.click(screen.getByLabelText('사용'));
  expect(editor.isRequired('detail')).toBe(false);
  await act(async () => { await editor.submit(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByLabelText('사용'));
  await act(async () => { await editor.submit(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alert').textContent).toBe('내용 필요');
});

it.each(['', '10'])(title('form-conditional-3', 'F4/F5 숨김→보임은 기준선 %j를 복원하고 변경이 사라진다'), async (detail) => {
  render(<Example detail={detail} />);
  fireEvent.change(screen.getByLabelText(/^내용/), { target: { value: '20' } });
  expect(editor.getState().isDirty).toBe(true);
  fireEvent.click(screen.getByLabelText('사용'));
  fireEvent.click(screen.getByLabelText('사용'));
  expect((screen.getByLabelText(/^내용/) as HTMLInputElement).value).toBe(detail);
  expect(editor.getState().isDirty).toBe(false);
});

it(title('form-conditional-4', 'F5 원래 값이 있는 칸을 숨기면 제출 차이를 변경으로 센다'), () => {
  const view = render(<Example />);
  view.rerender(<Example visible={false} />);
  expect(editor.getState().isDirty).toBe(true);
});

it(title('form-conditional-5', 'F4 저장 성공 뒤에는 저장된 기준선 값으로 복원한다'), async () => {
  render(<Example />);
  fireEvent.change(screen.getByLabelText(/^내용/), { target: { value: '30' } });
  await act(async () => { await editor.submit(); });
  fireEvent.change(screen.getByLabelText(/^내용/), { target: { value: '40' } });
  fireEvent.click(screen.getByLabelText('사용'));
  fireEvent.click(screen.getByLabelText('사용'));
  expect((screen.getByLabelText(/^내용/) as HTMLInputElement).value).toBe('30');
  expect(editor.getState().isDirty).toBe(false);
});

it(title('form-conditional-6', 'F3 계약을 어긴 schema의 숨긴 필수 오류는 폼 한 줄로 보이며 저장하지 않는다'), async () => {
  /** 잘못 연결한 검증을 조용히 성공으로 바꾸지 않는다. */
  function InvalidSchema() {
    const current = useSaveForm({
      schema: z.object({ detail: z.string().min(1, '빈 값 계약 확인') }),
      source: { id: 1, values: { detail: '10' } },
      conditionalFields: () => [{ field: 'detail', visible: false, emptyValue: '' }],
      save: async () => { throw new Error('저장되면 안 됨'); },
    });
    return <Form editor={current} protect={false}><Form.Text name="detail" label="숨긴 내용" /><Form.Failure /><Form.Submit>잘못된 저장</Form.Submit></Form>;
  }
  render(<InvalidSchema />);
  await act(async () => fireEvent.click(screen.getByText('잘못된 저장')));
  expect(screen.queryByLabelText('숨긴 내용')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('빈 값 계약 확인');
});

it(title('form-conditional-7', 'F6 숨긴 칸으로 온 서버 오류는 칸 대신 폼 한 줄로 보인다'), async () => {
  let reject: (reason: unknown) => void = () => undefined;
  save.mockImplementationOnce(() => new Promise<void>((_resolve, fail) => { reject = fail; }));
  render(<Example />);
  let pending: Promise<void>;
  await act(async () => { pending = editor.submit(); });
  fireEvent.click(screen.getByLabelText('사용'));
  await act(async () => { reject(new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'detail', code: 'Bad' }] })); await pending; });
  expect(editor.formFailure).toBeInstanceOf(RequestFailure);
  expect(editor.unattachedFieldErrors).toEqual([{ field: 'detail', code: 'Bad' }]);
  expect(screen.queryByLabelText(/^내용/)).toBeNull();
});

it(title('form-conditional-8', 'F6 줄 이동과 새 줄의 숨김→보임은 각 줄의 최초 값으로 복원한다'), async () => {
  const rowSchema = z.object({ rows: z.array(z.object({ key: z.string(), enabled: z.boolean(), detail: z.string() })) });
  type Rows = z.input<typeof rowSchema>;
  const R = Form.of<Rows>();
  const rowSave = vi.fn(async (_values: Rows) => undefined);
  let rowsEditor: SaveFormEditor<Rows>;
  /** 줄마다 같은 선언 한 곳에서 조건을 계산한다. */
  function RowsExample() {
    const current = useSaveForm({
      schema: rowSchema,
      source: { id: 1, values: { rows: [{ key: 'a', enabled: true, detail: 'A' }, { key: 'b', enabled: true, detail: 'B' }] } },
      conditionalFields: (values) => values.rows.map((row, index) => ({ field: `rows[${index}].detail` as const, visible: row.enabled, emptyValue: '' })),
      save: rowSave,
    });
    rowsEditor = current;
    return <R editor={current} protect={false}><R.Array name="rows">{(rows) => rows.items.map((row, index) => <div key={row.key}>
      <R.Checkbox name={`rows[${index}].enabled`} label={`사용 ${row.key}`} />
      <R.Text name={`rows[${index}].detail`} label={`내용 ${row.key}`} />
    </div>)}</R.Array></R>;
  }
  render(<RowsExample />);
  fireEvent.change(screen.getByLabelText(/^내용 a/), { target: { value: 'edited A' } });
  fireEvent.click(screen.getByLabelText('사용 a'));
  await act(async () => { await moveRow(rowsEditor.form, 'rows', 0, 1); });
  fireEvent.click(screen.getByLabelText('사용 a'));
  expect((screen.getByLabelText(/^내용 a/) as HTMLInputElement).value).toBe('A');
  expect((screen.getByLabelText(/^내용 b/) as HTMLInputElement).value).toBe('B');
  await act(async () => { await appendRow(rowsEditor.form, 'rows', { key: 'c', enabled: true, detail: 'C' }); });
  fireEvent.change(screen.getByLabelText(/^내용 c/), { target: { value: 'edited C' } });
  fireEvent.click(screen.getByLabelText('사용 c'));
  fireEvent.click(screen.getByLabelText('사용 c'));
  expect((screen.getByLabelText(/^내용 c/) as HTMLInputElement).value).toBe('C');
  fireEvent.click(screen.getByLabelText('사용 b'));
  await act(async () => { await rowsEditor.submit(); });
  expect(rowSave.mock.calls[0]?.[0].rows.map((row) => row.detail)).toEqual(['', 'A', 'C']);
  let finish: () => void = () => undefined;
  rowSave.mockImplementationOnce(() => new Promise<undefined>((resolve) => { finish = () => resolve(undefined); }));
  let pending: Promise<void>;
  await act(async () => { pending = rowsEditor.submit(); });
  await act(async () => { await appendRow(rowsEditor.form, 'rows', { key: 'd', enabled: true, detail: 'D' }); });
  fireEvent.change(screen.getByLabelText(/^내용 d/), { target: { value: 'edited D' } });
  await act(async () => { finish(); await pending; });
  fireEvent.click(screen.getByLabelText('사용 d'));
  fireEvent.click(screen.getByLabelText('사용 d'));
  expect((screen.getByLabelText(/^내용 d/) as HTMLInputElement).value).toBe('D');
});

it(title('form-conditional-9', 'F3 숨긴 부모 아래 필수 칸을 제외하면서 보이는 값의 schema 변환은 보존한다'), async () => {
  const transformSave = vi.fn(async (_values: { title: string; detail: { text: string } }) => undefined);
  /** 숨김을 반영하는 검증과 출력 변환을 함께 쓰는 폼이다. */
  function Transformed() {
    const current = useSaveForm({
      schema: z.object({ title: z.string().transform((value) => value.toUpperCase()), detail: z.object({ text: z.string() }) }),
      source: { id: 1, values: { title: 'hello', detail: { text: 'secret' } } },
      conditionalFields: () => [{ field: 'detail', visible: false, emptyValue: { text: '' } }],
      save: transformSave,
    });
    return <Form editor={current} protect={false}><Form.Text name="detail.text" label="하위 내용" /><Form.Submit>변환 저장</Form.Submit></Form>;
  }
  render(<Transformed />);
  expect(screen.queryByLabelText('하위 내용')).toBeNull();
  await act(async () => fireEvent.click(screen.getByText('변환 저장')));
  expect(transformSave).toHaveBeenCalledWith({ title: 'HELLO', detail: { text: '' } }, { title: 'hello', detail: { text: '' } }, expect.anything());
});

}
}

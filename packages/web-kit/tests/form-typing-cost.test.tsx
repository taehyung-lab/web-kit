// @vitest-environment jsdom
// 파일 책임: 칸이 많은 폼에서 글자 하나를 칠 때 드는 일을 센다. 걸린 시간은 실행 환경마다 흔들리므로
// 다시 그린 칸 수(render-watch)와 schema 검증 횟수로 잰다. 줄이 늘어도 한 글자의 일은 늘지 않아야 한다.
import { watchRenders } from '../src/testing/render-watch';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { StandardSchemaV1 } from '@tanstack/react-form';
import { afterEach, expect, it } from 'vitest';
import { z } from 'zod';
import { useFormRootBinding, useSaveForm, type ConditionalField } from '../src/form';
import { Form, FormDefaults, defaultFormMessages } from '../../ui-registry/src/form/form';
import { DialogDefaults, defaultDialogLabels } from '../../ui-registry/src/dialog';

afterEach(cleanup);

const base = z
  .object({
    title: z.string().min(1, '제목 필요'),
    rows: z.array(z.object({ name: z.string().min(1, '이름 필요') })),
    needed: z.boolean(),
    contact: z.string(),
  })
  .superRefine(
    (value, ctx) => {
      if (value.needed && value.contact === '') ctx.addIssue({ code: 'custom', path: ['contact'], message: '연락처 필요' });
    },
    { when: () => true },
  );
type Values = z.input<typeof base>;
const F = Form.of<Values>();

/** schema 검증 횟수를 센다(저장 폼이 받는 표준 schema 그대로). */
function countedSchema() {
  const counter = { calls: 0 };
  const schema: StandardSchemaV1<Values, Values> = {
    '~standard': {
      ...base['~standard'],
      validate: (value) => {
        counter.calls += 1;
        return base['~standard'].validate(value) as ReturnType<StandardSchemaV1<Values, Values>['~standard']['validate']>;
      },
    },
  };
  return { schema, counter };
}

/** 앱이 주는 칸 문구 변환(실제 앱처럼 FormDefaults에 둔다). 키트가 이것을 감싸도 칸마다 다시 그리지 않아야 한다. */
const appFormatError = (errors: readonly unknown[]) => (typeof errors[0] === 'string' ? errors[0] : undefined);

async function mount(
  schema: StandardSchemaV1<Values, Values>,
  rows = 30,
  conditionalFields?: (values: Values) => readonly ConditionalField<Values>[],
) {
  function Editor() {
    const editor = useSaveForm({
      schema,
      source: { id: 1, values: { title: '공연', rows: Array.from({ length: rows }, () => ({ name: '' })), needed: false, contact: '' } },
      save: async () => undefined,
      conditionalFields,
    });
    return (
      <F editor={editor} protect={false}>
        <F.Text name="title" label="제목" />
        <F.Array name="rows">
          {(rows) => rows.items.map((_, index) => <F.Text key={index} name={`rows[${index}].name`} label={`이름 ${index + 1}`} />)}
        </F.Array>
        <F.Checkbox name="needed" label="필요" />
        <F.Text name="contact" label="연락처" />
      </F>
    );
  }
  const root = createRootRoute({ component: () => (
      <DialogDefaults labels={defaultDialogLabels}>
        <FormDefaults messages={defaultFormMessages} formatError={appFormatError}>
          <Editor />
        </FormDefaults>
      </DialogDefaults>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
}

const title = () => screen.getByRole('textbox', { name: '제목' });

it('글자 하나를 치면 그 칸만 다시 그린다(다른 칸 30개는 그대로)', async () => {
  const { schema } = countedSchema();
  await mount(schema);
  // 첫 글자는 고친 상태(isDirty)를 바꿔 폼 전체가 한 번 다시 그려진다. 그 뒤 글자부터 센다.
  fireEvent.change(title(), { target: { value: '공연A' } });
  const watch = watchRenders('Text');
  fireEvent.change(title(), { target: { value: '공연AB' } });
  watch.stop();
  // 친 칸도 키트 칸 부품(Text)은 다시 그리지 않는다(안쪽 입력만 값이 바뀐다). 다른 칸 30개는 그대로다.
  expect(watch.renders.length).toBeLessThanOrEqual(1);
});

it('글자 하나에 schema 검증 횟수는 줄 수와 상관없다(이미 빈 칸의 필수 판정은 지금 값 검증 하나를 함께 쓴다)', async () => {
  const callsWith = async (rows: number) => {
    const { schema, counter } = countedSchema();
    await mount(schema, rows);
    fireEvent.change(title(), { target: { value: '공연A' } });
    counter.calls = 0;
    fireEvent.change(title(), { target: { value: '공연AB' } });
    cleanup();
    return counter.calls;
  };
  const few = await callsWith(5);
  expect(await callsWith(30)).toBe(few);
});

it('칸을 떠나기만 하면(값은 그대로) 필수 판정을 다시 검증하지 않는다(숨긴 조건부 칸이 있어도)', async () => {
  const { schema, counter } = countedSchema();
  // 연락처는 '필요'를 체크할 때만 보인다. 숨긴 칸은 제출 값에서 빈 값으로 바뀌어(투영) 값 객체가 판정마다 새로 생긴다.
  await mount(schema, 30, (values) => [{ field: 'contact', visible: values.needed, emptyValue: '' }]);
  counter.calls = 0;
  fireEvent.blur(title());
  expect(counter.calls).toBeLessThanOrEqual(1);
});

it('줄 이름을 채운 뒤에도 필수 표시는 그대로다(값이 있는 칸은 비운 값으로 판정한다)', async () => {
  const { schema } = countedSchema();
  await mount(schema);
  const first = screen.getByRole('textbox', { name: '이름 1' });
  expect(first.getAttribute('aria-required')).toBe('true');
  fireEvent.change(first, { target: { value: '김' } });
  expect(screen.getByRole('textbox', { name: '이름 1' }).getAttribute('aria-required')).toBe('true');
  expect(screen.getByRole('textbox', { name: '연락처' }).getAttribute('aria-required')).toBe('false');
  fireEvent.click(screen.getByLabelText('필요', { exact: false }));
  expect(screen.getByRole('textbox', { name: '연락처' }).getAttribute('aria-required')).toBe('true');
});

it('앱 formatError가 같으면 폼이 다시 그려져도 칸 문구 변환은 같은 함수다(줄 추가처럼 폼 전체가 다시 그려질 때 다른 칸을 다시 그리지 않게)', () => {
  const editor = { isDirty: false, isSaving: false, identity: 1 } as unknown as Parameters<typeof useFormRootBinding>[0];
  const { result, rerender } = renderHook(() => useFormRootBinding(editor, false, appFormatError, '입력 값을 확인해 주세요.'));
  const first = result.current.formatError;
  rerender();
  expect(result.current.formatError).toBe(first);
});

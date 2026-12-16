// 파일 책임: form-ui 복사본의 공통 적합성 기준과 단언을 소유한다.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeAll, expect, it as baseIt, vi } from 'vitest';
import { z } from 'zod';
import { RequestFailure } from '../../failure';
import { DiscardSaveAttempt, useSaveForm, type SaveFormOptions } from '../../form/save-form';
import { createFormMessages } from '../../form/messages';
import { serverFieldError } from '../../form/server-field';
import type * as Contract0 from '../contracts/form/ui';
import { conformanceTitle, type ConformanceTarget } from '../target.mjs';
import { formDefaultsWrapper, renderUnder, type FormDefaultsParts } from '../copy-defaults';

/** 소비처가 넘긴 실제 복사본으로 form-ui 보장 전체를 등록한다. */
export function checkFormUiConformance({ Form, FormGuard, useLeave, ...copy }: { Form: typeof Contract0.Form; FormGuard: typeof Contract0.FormGuard; useLeave: typeof Contract0.useLeave } & FormDefaultsParts, target: ConformanceTarget) {
  const render = renderUnder(formDefaultsWrapper(copy));
  const it = baseIt;
  const title = (id: string, label: string) => conformanceTitle(id, target, label);
// @vitest-environment jsdom
// 파일 책임: Form 묶음 부품과 FormGuard를 실제 메모리 Router 위에서 소비해 입력·저장·확인·이탈의 화면 결과를 검사한다.

afterEach(cleanup);
beforeAll(() => {
  window.scrollTo = vi.fn();
});

// 연락처는 '필요'를 체크했을 때만 필수다(다른 칸 오류가 있어도 도는 규칙).
const schema = z
  .object({ name: z.string().min(1, '이름 필요'), contact: z.string(), needed: z.boolean(), kind: z.string().min(1, '종류 필요') })
  .superRefine(
    (value, ctx) => {
      if (value.needed && value.contact === '') ctx.addIssue({ code: 'custom', path: ['contact'], message: '연락처 필요' });
    },
    { when: () => true },
  );
type Values = z.input<typeof schema>;
const values: Values = { name: 'A', contact: '', needed: false, kind: 'x' };
const F = Form.of<Values>();
/** 문자열로 저장된 칸 오류(schema 문구)를 그대로 보인다. */
const firstText = (error: unknown) => (typeof error === 'string' ? error : undefined);
/** 화면 낭독기가 읽는 영역(aria-live)의 글자. 선택 요약의 배치와 무관하게 읽히는 내용을 본다. */
const announcedSelection = () => Array.from(document.querySelectorAll('[aria-live]')).map((node) => node.textContent ?? '').join(' ');

/** 편집 화면과 완료 화면 두 경로를 실제 Router에 연결한다. */
// 검사 전용 memory router의 /done은 소비처 Register 타입과 별개다.
async function mount(node: () => ReactNode) {
  const root = createRootRoute({
    component: () => (
      <FormGuard messages={copy.defaultFormGuardMessages}>
        <Link to={'/done' as never}>다른 화면</Link>
        <Outlet />
      </FormGuard>
    ),
  });
  const edit = createRoute({ getParentRoute: () => root, path: '/', component: node });
  const done = createRoute({ getParentRoute: () => root, path: '/done', component: () => <h1>완료 화면</h1> });
  const router = createRouter({ routeTree: root.addChildren([edit, done]), history: createMemoryHistory({ initialEntries: ['/'] }) });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
  return router;
}

/** 이 파일의 기본 화면: 이름·체크·연락처(조건부 필수)·저장·취소. */
function Editor(props: Partial<Omit<SaveFormOptions<Values, z.output<typeof schema>>, 'confirm' | 'acknowledge' | 'secondary'>> & { readonly children?: ReactNode; readonly protect?: boolean }) {
  const editor = useSaveForm({ schema, source: { id: 1, values }, save: async () => undefined, ...props });
  return (
    <F editor={editor} protect={props.protect} renderFailure={(failure) => (failure instanceof RequestFailure && failure.kind === 'forbidden' ? null : undefined)}>
      <F.Failure />
      <F.Text name="name" label="이름" />
      <F.Checkbox name="needed" label="필요" />
      <F.Text name="contact" label="연락처" />
      <F.Submit />
      <F.Cancel to={{ to: '/done' as never }} />
      {props.children}
    </F>
  );
}

it(title('G063', 'F4 검증 실패는 저장 0건이고 화면 순서의 첫 오류 칸으로 focus하며, 입력 중 칸을 다시 만들지 않는다'), async () => {
  const save = vi.fn(async () => undefined);
  await mount(() => <Editor save={save} />);
  const input = screen.getByRole('textbox', { name: '이름' });
  fireEvent.change(input, { target: { value: '' } });
  expect(screen.getByRole('textbox', { name: '이름' })).toBe(input);
  // 필수 표시는 schema에서 나온다: 이름은 늘, 연락처는 '필요'를 체크했을 때만.
  expect(screen.getByRole('textbox', { name: '이름' }).getAttribute('aria-required')).toBe('true');
  expect(screen.getByRole('textbox', { name: '연락처' }).getAttribute('aria-required')).toBe('false');
  fireEvent.click(screen.getByLabelText('필요', { exact: false }));
  expect(screen.getByRole('textbox', { name: '연락처' }).getAttribute('aria-required')).toBe('true');
  expect(screen.getByText('연락처').querySelector('[data-slot="field-required"]')).not.toBeNull();
  fireEvent.click(screen.getByLabelText('필요', { exact: false }));
  expect(screen.getByRole('textbox', { name: '연락처' }).getAttribute('aria-required')).toBe('false');
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(document.activeElement).toBe(input));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toBe('이름 필요');
  expect(input.getAttribute('aria-invalid')).toBe('true');
});

it(title('G064', 'F4(5단계 교정) 서버 필드 오류가 고칠 수 없는(disabled) 칸으로 대응되면 칸에 붙은 것으로 세지 않고 폼 한 줄로 알린다'), async () => {
  function Screen() {
    const editor = useSaveForm({
      schema,
      source: { id: 1, values },
      save: async () => {
        throw new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'contact', code: 'Bad' }] });
      },
      fieldError: (error) => (error.field === 'contact' ? { field: 'contact', message: '연락처 거절' } : undefined),
    });
    return (
      <F editor={editor} renderFailure={() => '저장 실패 한 줄'}>
        <F.Failure />
        <F.Text name="name" label="이름" />
        <F.Text name="contact" label="연락처" disabled />
        <F.Submit />
      </F>
    );
  }
  await mount(() => <Screen />);
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await screen.findByText('저장 실패 한 줄');
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.queryByText('연락처 거절')).toBeNull();
});

it(title('G117', 'F4 서버 필드 오류는 연결이 없어도 같은 경로 칸에 붙고 문구는 앱 formatError가 검증 코드로 고른다. 경로만 바꾼 연결·문구를 준 연결·붙이지 않는 연결(null)·문구를 고르지 않은 formatError'), async () => {
  let failure: unknown;
  let formatError = (errors: readonly unknown[]) => {
    const server = serverFieldError(errors[0]);
    return server === undefined ? firstText(errors[0]) : `규칙:${server.code}`;
  };
  let fieldError: NonNullable<SaveFormOptions<Values, Values, unknown>['fieldError']> = (error) =>
    error.field === 'phone' ? { field: 'contact' } : undefined;
  function Screen() {
    const editor = useSaveForm({
      schema,
      source: { id: 1, values: { ...values, needed: true, contact: 'x' } },
      save: async () => {
        throw failure;
      },
      fieldError,
    });
    return (
      <F editor={editor} formatError={formatError} renderFailure={() => '저장 실패 한 줄'}>
        <F.Failure />
        <F.Text name="name" label="이름" />
        <F.Text name="contact" label="연락처" />
        <F.Submit />
      </F>
    );
  }
  const submit = async (next: unknown) => {
    failure = next;
    cleanup();
    await mount(() => <Screen />);
    await act(async () => fireEvent.click(screen.getByText('저장')));
  };
  const rejected = (...fieldErrors: { field: string; code: string }[]) =>
    new RequestFailure({ kind: 'validation', status: 400, fieldErrors });

  // 연결 없는 같은 경로(name)와 경로만 바꾼 연결(phone → contact): 둘 다 칸에 규칙 문구, 모두 붙어 폼 한 줄은 없다.
  await submit(rejected({ field: 'name', code: 'NotBlank' }, { field: 'phone', code: 'Size' }));
  await screen.findByText('규칙:NotBlank');
  expect(screen.getByRole('textbox', { name: '이름' }).getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByRole('textbox', { name: '연락처' }).getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('규칙:Size')).not.toBeNull();
  expect(screen.queryByText('저장 실패 한 줄')).toBeNull();

  // 폼에 없는 경로(memo)는 칸에 붙지 못해 폼 한 줄로 남는다.
  await submit(rejected({ field: 'name', code: 'NotBlank' }, { field: 'memo', code: 'Size' }));
  await screen.findByText('규칙:NotBlank');
  expect(screen.getByText('저장 실패 한 줄')).not.toBeNull();

  // null은 같은 이름의 칸이 있어도 붙이지 않는다(요청의 name이 다른 값을 가리키는 폼).
  fieldError = (error) => (error.field === 'name' ? null : undefined);
  await submit(rejected({ field: 'name', code: 'NotBlank' }));
  await screen.findByText('저장 실패 한 줄');
  expect(screen.queryByText('규칙:NotBlank')).toBeNull();
  expect(screen.getByRole('textbox', { name: '이름' }).getAttribute('aria-invalid')).not.toBe('true');

  // 연결이 문구를 주면 그 문구다.
  fieldError = (error) => (error.field === 'phone' ? { field: 'contact', message: '연락처 거절' } : undefined);
  await submit(rejected({ field: 'phone', code: 'Size' }));
  await screen.findByText('연락처 거절');
  expect(screen.queryByText('저장 실패 한 줄')).toBeNull();

  // 앱 formatError가 서버 오류의 문구를 고르지 않으면 폼 문구 fieldInvalid다(칸이 비지 않고, 검증 코드·서버 원문은 보이지 않는다).
  formatError = firstText;
  await submit(rejected({ field: 'name', code: 'NotBlank' }));
  await screen.findByText(copy.defaultFormMessages.fieldInvalid);
  expect(screen.getByRole('textbox', { name: '이름' }).getAttribute('aria-invalid')).toBe('true');
  expect(screen.queryByText('NotBlank')).toBeNull();
});

it(title('G118', 'F4 목록 전체 오류(줄 수 검사·서버가 배열 이름으로 거절)는 Form.Array가 폼 formatError를 거친 문구(rows.message)로 넘기고, 고르지 않은 서버 오류는 fieldInvalid다'), async () => {
  const listSchema = z.object({ tags: z.array(z.object({ name: z.string() })).min(1, '줄 필요') });
  type ListValues = z.input<typeof listSchema>;
  const L = Form.of<ListValues>();
  let failure: unknown;
  /** schema 검사 오류(문구를 가진 issue)의 문구. */
  const issueText = (error: unknown) =>
    typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string' ? error.message : undefined;
  let formatError = (errors: readonly unknown[]) => {
    const server = serverFieldError(errors[0]);
    return server === undefined ? issueText(errors[0]) : `규칙:${server.code}`;
  };
  function Screen({ start }: { readonly start: ListValues }) {
    const editor = useSaveForm({
      schema: listSchema,
      source: { id: 1, values: start },
      save: async () => {
        throw failure;
      },
    });
    return (
      <L editor={editor} formatError={formatError}>
        <L.Array name="tags">
          {(rows) => (
            <div>
              {rows.items.map((_, index) => (
                <L.Text key={index} name={`tags[${index}].name`} label={`태그 ${index + 1}`} />
              ))}
              {rows.message !== undefined && <p data-testid="list-message">{rows.message}</p>}
            </div>
          )}
        </L.Array>
        <L.Submit />
      </L>
    );
  }
  const submit = async (start: ListValues, next?: unknown) => {
    failure = next;
    cleanup();
    await mount(() => <Screen start={start} />);
    await act(async () => fireEvent.click(screen.getByText('저장')));
  };

  // 줄 수 검사(schema)의 목록 오류는 formatError가 고른 문구다.
  await submit({ tags: [] });
  expect((await screen.findByTestId('list-message')).textContent).toBe('줄 필요');

  // 서버가 배열 이름(tags)으로 거절하면 같은 formatError가 검증 코드로 고른 문구다.
  await submit({ tags: [{ name: 'a' }] }, new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'tags', code: 'Size' }] }));
  expect((await screen.findByTestId('list-message')).textContent).toBe('규칙:Size');

  // 앱이 고르지 않으면 폼 문구 fieldInvalid이고 검증 코드는 보이지 않는다.
  formatError = (errors) => issueText(errors[0]);
  await submit({ tags: [{ name: 'a' }] }, new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'tags', code: 'Size' }] }));
  expect((await screen.findByTestId('list-message')).textContent).toBe(copy.defaultFormMessages.fieldInvalid);
  expect(screen.queryByText('Size')).toBeNull();
});

it(title('G065','F5 입력칸을 프로젝트 부품으로 바꿔도 값·검증·오류 focus가 그대로다'), async () => {
  const save = vi.fn(async () => undefined);
  function Custom() {
    const editor = useSaveForm({ schema, source: { id: 1, values }, save });
    return (
      <F editor={editor}>
        <F.Field name="name" label="사용자 이름">
          {(control) => (
            <input
              id={control.id}
              aria-invalid={control['aria-invalid']}
              aria-describedby={control['aria-describedby']}
              data-custom
              value={control.value}
              onChange={(event) => control.change(event.target.value)}
              onBlur={control.blur}
            />
          )}
        </F.Field>
        <F.Submit />
      </F>
    );
  }
  await mount(() => <Custom />);
  const input = screen.getByLabelText('사용자 이름', { exact: false });
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(document.activeElement).toBe(input));
  expect(save).not.toHaveBeenCalled();
  expect(input.getAttribute('aria-describedby')).toContain('-error');
  fireEvent.change(input, { target: { value: 'B' } });
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
});

it(title('G066', 'F4 필드 오류가 모두 칸에 붙으면 폼 한 줄은 없고, 붙지 못한 실패는 한 줄, renderFailure가 null이면 그리지 않는다. 고칠 수 없는 칸은 오류를 숨긴다'), async () => {
  let failure: unknown = new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'name', code: 'Dup' }] });
  function Screen() {
    const editor = useSaveForm({
      schema,
      source: { id: 1, values },
      save: async () => {
        throw failure;
      },
      fieldError: (error) => (error.field === 'name' ? { field: 'name', message: '중복' } : undefined),
    });
    return (
      <F
        editor={editor}
        renderFailure={(value) => (value instanceof RequestFailure && value.kind === 'forbidden' ? null : '저장 실패 한 줄')}
      >
        <F.Failure />
        <F.Text name="name" label="이름" />
        <F.Text name="contact" label="연락처" disabled />
        <F.Submit />
      </F>
    );
  }
  await mount(() => <Screen />);
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await screen.findByText('중복');
  expect(screen.queryByText('저장 실패 한 줄')).toBeNull();
  failure = new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'contact', code: 'Bad' }] });
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await screen.findByText('저장 실패 한 줄');
  failure = new RequestFailure({ kind: 'forbidden', status: 403 });
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await waitFor(() => expect(screen.queryByText('저장 실패 한 줄')).toBeNull());
  expect(screen.queryAllByRole('alert')).toHaveLength(0);
});

it(title('G067', 'F6 입력이 있으면 Router 이동을 이동 문구로, 취소 버튼을 취소 문구로 한 번 묻고, 답에 따라 머물거나 떠난다'), async () => {
  const router = await mount(() => <Editor />);
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: 'B' } });
  fireEvent.click(screen.getByText('다른 화면'));
  await screen.findByText('입력을 버리고 이동할까요?');
  fireEvent.click(screen.getByText('계속 편집'));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(router.state.location.pathname).toBe('/');
  fireEvent.click(screen.getByText('취소'));
  await screen.findByText('작성을 취소할까요?');
  fireEvent.click(screen.getByText('취소하기'));
  await screen.findByText('완료 화면');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it(title('G068', 'F6 입력이 없으면 묻지 않고, 저장 중 이동은 묻지 않고 거부하며, 저장 성공 뒤 이동은 묻지 않는다'), async () => {
  let resolve!: () => void;
  const pending = new Promise<void>((ok) => {
    resolve = ok;
  });
  const router = await mount(() => <Editor save={() => pending} />);
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: 'B' } });
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await act(async () => fireEvent.click(screen.getByText('다른 화면')));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(router.state.location.pathname).toBe('/');
  await act(async () => resolve());
  fireEvent.click(screen.getByText('다른 화면'));
  await screen.findByText('완료 화면');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it(title('form-protection-optional', '보호를 제외해도 검증·중복 제출·취소 잠금은 남고, dirty·저장 중 Router 이탈은 등록하지 않는다'), async () => {
  let finish!: () => void;
  const save = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const onSaved = vi.fn();
  const router = await mount(() => <Editor protect={false} save={save} onSaved={onSaved} />);
  const input = screen.getByRole('textbox', { name: '이름' });
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(document.activeElement).toBe(input));
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: 'B' } });
  const leave = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leave);
  expect(leave.defaultPrevented).toBe(false);
  await act(async () => { fireEvent.click(screen.getByText('저장')); fireEvent.click(screen.getByText('저장')); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByText('취소').getAttribute('aria-disabled')).toBe('true');
  await act(async () => fireEvent.click(screen.getByText('취소')));
  expect(router.state.location.pathname).toBe('/');
  await act(async () => fireEvent.click(screen.getByText('다른 화면')));
  await screen.findByText('완료 화면');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await act(async () => finish());
  expect(onSaved).not.toHaveBeenCalled();
});

it(title('form-protection-optional', '보호를 제외한 dirty 폼의 취소는 확인 없이 이동한다'), async () => {
  await mount(() => <Editor protect={false} />);
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: 'B' } });
  fireEvent.click(screen.getByText('취소'));
  await screen.findByText('완료 화면');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it(title('G069', 'F7 저장 완료 확인을 두 번 눌러도 다음 이동은 한 번이고, 그 이동은 묻지 않는다'), async () => {
  const onSaved = vi.fn(async () => {
    await router.navigate({ to: '/done' as never });
  });
  function Screen() {
    const editor = useSaveForm({ schema, source: { id: 1, values }, save: async () => undefined, acknowledge: true, onSaved });
    return (
      <F editor={editor} saved={{ body: '저장했습니다.' }}>
        <F.Text name="name" label="이름" />
        <F.Submit />
      </F>
    );
  }
  const router = await mount(() => <Screen />);
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: 'B' } });
  await act(async () => fireEvent.click(screen.getByText('저장')));
  const dialog = await screen.findByRole('alertdialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByText('확인'));
    fireEvent.click(screen.getByText('확인'));
  });
  await screen.findByText('완료 화면');
  expect(onSaved).toHaveBeenCalledTimes(1);
});

it(title('G070', 'F3 저장 뒤 완료 처리가 실패하면 저장을 다시 눌러도 요청이 나가지 않고, 다시 시도는 완료 처리만 한다'), async () => {
  const save = vi.fn(async () => undefined);
  let fail = true;
  const onSaved = vi.fn(() => {
    if (fail) throw new Error('이동 실패');
  });
  await mount(() => <Editor save={save} onSaved={onSaved} />);
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: 'B' } });
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await screen.findByText('저장은 완료됐지만 다음 작업을 진행하지 못했습니다.');
  await act(async () => fireEvent.click(screen.getByText('저장')));
  expect(save).toHaveBeenCalledTimes(1);
  fail = false;
  await act(async () => fireEvent.click(screen.getByText('다시 시도')));
  expect(onSaved).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText('저장은 완료됐지만 다음 작업을 진행하지 못했습니다.')).toBeNull());
  cleanup();
  // 일반 완료 오류와 달리, 명시적 폐기는 완료 재시도 없이 새 제출을 연다(완료 확인창 유무 공통).
  for (const acknowledge of [false, true]) {
    const discardedSave = vi.fn(async () => undefined);
    const discarded = vi.fn(() => new DiscardSaveAttempt(new Error('시도 폐기')));
    function DiscardScreen() {
      const editor = useSaveForm({ schema, source: { id: 1, values }, save: discardedSave, acknowledge, onSaved: discarded, clearFailureOnEdit: () => true });
      return <F editor={editor} protect={false} renderFailure={() => '시도 폐기'} saved={{ body: '저장했습니다.' }}>
        <F.Text name="name" label="이름" /><F.Submit /><F.Failure />
      </F>;
    }
    await mount(() => <DiscardScreen />);
    await act(async () => fireEvent.click(screen.getByText('저장')));
    if (acknowledge) await act(async () => fireEvent.click(await screen.findByText('확인')));
    await screen.findByText('시도 폐기');
    expect(screen.queryByText('다시 시도')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: '저장' }).getAttribute('aria-disabled')).not.toBe('true');
    expect(discardedSave).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: '고친 입력' } });
    expect(screen.queryByText('시도 폐기')).toBeNull();
    await act(async () => fireEvent.click(screen.getByText('저장')));
    expect(discardedSave).toHaveBeenCalledTimes(2);
    cleanup();
  }
});

it(title('G071', 'F8 저장 확인창은 제출 값을 보이고, 저장 중에는 Esc로 닫히지 않으며, 저장 버튼은 disabled가 아니라 aria-disabled로 잠긴다'), async () => {
  let resolve!: () => void;
  const promise = new Promise<void>((ok) => {
    resolve = ok;
  });
  function Screen() {
    const editor = useSaveForm({ schema, source: { id: 1, values }, save: () => promise, confirm: true });
    return (
      <F editor={editor} confirm={{ confirmLabel: '저장하기', body: (v) => <p>{v.name}</p> }}>
        <F.Text name="name" label="이름" />
        <F.Submit>폼 저장</F.Submit>
      </F>
    );
  }
  await mount(() => <Screen />);
  const submit = screen.getByText('폼 저장') as HTMLButtonElement;
  await act(async () => fireEvent.click(submit));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog.textContent).toContain('A');
  expect(submit.disabled).toBe(false);
  expect(submit.getAttribute('aria-disabled')).toBe('true');
  expect(dialog.contains(document.activeElement)).toBe(true);
  fireEvent.click(screen.getByText('저장하기'));
  await waitFor(() => expect((screen.getByText('취소') as HTMLButtonElement).disabled).toBe(true));
  fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  await act(async () => resolve());
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});

it(title('G072', 'F8 확인창은 마지막 버튼의 Tab을 같은 이벤트 안에서 첫 버튼으로, 첫 버튼의 Shift+Tab을 마지막으로 옮긴다(창 밖 guard를 거치지 않는다)'), async () => {
  function Screen() {
    const editor = useSaveForm({ schema, source: { id: 1, values }, save: async () => undefined, confirm: true });
    return (
      <F editor={editor} confirm={{ confirmLabel: '저장하기' }}>
        <F.Submit>폼 저장</F.Submit>
      </F>
    );
  }
  await mount(() => <Screen />);
  await act(async () => fireEvent.click(screen.getByText('폼 저장')));
  const dialog = await screen.findByRole('alertdialog');
  const cancel = screen.getByText('취소');
  const confirm = screen.getByText('저장하기');
  // jsdom에는 배치 계산이 없다. 이 검사에서 보이는 두 버튼의 기하만 제공하며 실제 표시 여부는 브라우저 검사로 검증한다.
  for (const button of [cancel, confirm]) button.getClientRects = () => [new DOMRect(0, 0, 80, 32)] as unknown as DOMRectList;
  confirm.focus();
  const forward = fireEvent.keyDown(confirm, { key: 'Tab' });
  expect(forward).toBe(false);
  expect(document.activeElement).toBe(cancel);
  const backward = fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
  expect(backward).toBe(false);
  expect(document.activeElement).toBe(confirm);
  expect(dialog.contains(document.activeElement)).toBe(true);
});

it(title('G073', '대화창 안 폼의 닫기·취소는 그 안 폼만 보고 묻고, 바깥 폼은 남는다. 안쪽 제출은 바깥 폼을 제출하지 않는다'), async () => {
  const outerSave = vi.fn(async () => undefined);
  const innerSave = vi.fn(async () => undefined);
  function Example() {
    const [open, setOpen] = useState(true);
    const outer = useSaveForm({ schema, source: { id: 'outer', values }, save: outerSave });
    return (
      <F editor={outer}>
        <F.Text name="name" label="바깥" />
        {open ? (
          <F.Dialog title="편집" onClose={() => setOpen(false)}>
            <Inner />
          </F.Dialog>
        ) : null}
      </F>
    );
  }
  function Inner() {
    const inner = useSaveForm({ schema, source: { id: 'inner', values }, save: innerSave });
    return (
      <F editor={inner}>
        <F.Text name="name" label="안쪽" />
        <F.Submit>안쪽 저장</F.Submit>
        <F.Cancel>닫기</F.Cancel>
      </F>
    );
  }
  await mount(() => <Example />);
  fireEvent.change(screen.getByLabelText('바깥', { exact: false }), { target: { value: 'O' } });
  await act(async () => fireEvent.click(screen.getByText('안쪽 저장')));
  expect(innerSave).toHaveBeenCalledTimes(1);
  expect(outerSave).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('안쪽', { exact: false }), { target: { value: 'B' } });
  fireEvent.click(screen.getByText('닫기'));
  await screen.findByText('작성을 취소할까요?');
  fireEvent.click(screen.getByText('취소하기'));
  await waitFor(() => expect(screen.queryByText('편집')).toBeNull());
  expect((screen.getByLabelText('바깥', { exact: false }) as HTMLInputElement).value).toBe('O');
});

it(title('G074', '선택은 값이 비었을 때만 안내 문구를 보이고 고른 뒤 비우는 선택지를 두지 않으며, 선택지 상태(불러오는 중·실패·재시도)를 그 칸 자리에 보인다'), async () => {
  const retry = vi.fn();
  const changed = vi.fn();
  function Screen() {
    const [status, setStatus] = useState<'ready' | 'loading' | { failure: unknown }>('loading');
    const editor = useSaveForm({ schema, source: { id: 1, values: { ...values, kind: '' } }, save: async () => undefined });
    return (
      <F editor={editor} renderFailure={() => '선택지 실패'}>
        <button type="button" onClick={() => setStatus({ failure: new Error('x') })}>
          실패로
        </button>
        <button type="button" onClick={() => setStatus('ready')}>
          준비로
        </button>
        <F.Select name="kind" label="종류" options={[{ value: 'x', label: '엑스' }]} status={status} onRetry={retry} onChange={changed} />
        <F.Submit />
      </F>
    );
  }
  await mount(() => <Screen />);
  expect(screen.getByRole('status').textContent).toBe('불러오는 중입니다.');
  fireEvent.click(screen.getByText('실패로'));
  expect(screen.getByRole('alert').textContent).toContain('선택지 실패');
  fireEvent.click(screen.getByText('다시 시도'));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(document.activeElement?.getAttribute('role')).toBe('group');
  fireEvent.click(screen.getByText('준비로'));
  // 선택 칸(shadcn Select): 값이 비었으면 트리거가 안내 문구를 보이고, 선택지에는 빈 값이 없다(고른 뒤 다시 비우는 길이 없다).
  const select = screen.getByRole('combobox', { name: '종류' });
  const options = () => screen.getAllByRole('option').map((option) => option.textContent);
  expect(select.textContent).toContain('선택');
  await act(async () => fireEvent.click(select));
  expect(options()).toEqual(['엑스']);
  await act(async () => fireEvent.click(screen.getByRole('option', { name: '엑스' })));
  expect(changed).toHaveBeenCalledWith('x');
  await waitFor(() => expect(select.getAttribute('aria-expanded')).toBe('false'));
  expect(select.textContent).toContain('엑스');
  expect(select.textContent).not.toContain('선택');
  await act(async () => fireEvent.click(select));
  expect(options()).toEqual(['엑스']);
});

it(title('G075', 'useLeave는 Router 밖 이탈(같은 메뉴 다시 누르기)을 같은 판정으로 묻는다'), async () => {
  const run = vi.fn();
  function Menu() {
    const leave = useLeave();
    return (
      <button type="button" onClick={() => leave(run)}>
        메뉴
      </button>
    );
  }
  await mount(() => (
    <>
      <Menu />
      <Editor />
    </>
  ));
  fireEvent.click(screen.getByText('메뉴'));
  expect(run).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: 'B' } });
  fireEvent.click(screen.getByText('메뉴'));
  await screen.findByText('입력을 버리고 이동할까요?');
  expect(run).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('이동'));
  expect(run).toHaveBeenCalledTimes(2);
});

it(title('G076', 'Form.Choice는 필수 오류에 초점을 주고 고른 leaf 값으로 저장한다'), async () => {
  const save = vi.fn(async (_values: Values) => undefined);
  /** 공용 선택 입력의 검증과 제출을 실제 폼에 연결한다. */
  function ChoiceEditor() {
    const editor = useSaveForm({ schema, source: { id: 'choice', values: { ...values, kind: '' } }, save });
    return (
      <F editor={editor}>
        <F.Choice name="kind" label="종류" nodes={[{ value: 'x', label: '엑스' }]} appearance="dropdown" placeholder="선택" />
        <F.Submit />
      </F>
    );
  }
  await mount(() => <ChoiceEditor />);
  fireEvent.click(screen.getByText('저장'));
  const trigger = screen.getByRole('button', { name: '종류' });
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(screen.getByRole('alert').textContent).toBe('종류 필요');
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole('radio', { name: '엑스' }));
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0]?.[0]).toMatchObject({ kind: 'x' });
});
it.each(['vertical', 'horizontal', 'dropdown', 'menu'] as const)(title('form-choice-prune', 'Form.Choice %s는 트리 밖 저장값을 사용자 변경 없이 제출에서 뺀다'), async (appearance) => {
  const choiceSchema = z.object({ ids: z.array(z.string()) });
  const C = Form.of<z.input<typeof choiceSchema>>();
  let current!: ReturnType<typeof useSaveForm<z.input<typeof choiceSchema>, z.output<typeof choiceSchema>>>;
  const save = vi.fn(async (_value: z.output<typeof choiceSchema>) => undefined);
  /** 저장된 값에 현재 선택지 밖 ID를 포함한 실제 편집 화면이다. */
  function ChoiceEditor() {
    const editor = useSaveForm({ schema: choiceSchema, source: { id: 'preserve', values: { ids: ['a', 'b', 'x'] } }, save });
    current = editor;
    return <C editor={editor}><C.Choice name="ids" label="분류" multiple appearance={appearance} nodes={[
      { value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' },
    ]} /><C.Submit /></C>;
  }
  const router = await mount(() => <ChoiceEditor />);
  expect(current.form.state.values.ids).toEqual(['a', 'b', 'x']);
  if (appearance === 'dropdown' || appearance === 'menu') expect(screen.getByRole('button', { name: '분류' }).textContent).toBe('Alpha, Beta');
  fireEvent.click(screen.getByRole('link', { name: '다른 화면' }));
  await screen.findByRole('heading', { name: '완료 화면' });
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await act(async () => { await router.navigate({ to: '/' as never }); });
  expect(current.isDirty).toBe(false);
  expect(current.getState().isDirty).toBe(false);
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0]?.[0]).toEqual({ ids: ['a', 'b'] });
  fireEvent.click(screen.getByRole('link', { name: '다른 화면' }));
  await screen.findByRole('heading', { name: '완료 화면' });
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it(title('form-choice-retry-focus', '선택지 재시도에 성공하면 포커스가 준비된 선택 칸으로 돌아온다'), async () => {
  const schema = z.object({ ids: z.array(z.string()) });
  const C = Form.of<z.input<typeof schema>>();
  function Editor() {
    const [status, setStatus] = useState<'ready' | { failure: unknown }>({ failure: new Error('options') });
    const editor = useSaveForm({ schema, source: { id: 'retry-focus', values: { ids: [] } }, save: async () => undefined });
    return <C editor={editor}><C.Choice name="ids" label="분류" multiple status={status} onRetry={() => setStatus('ready')} nodes={status === 'ready' ? [{ value: 'a', label: 'Alpha' }] : []} /></C>;
  }
  await mount(() => <Editor />);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '분류' })));
});

it(title('form-choice-status', '선택지 로딩·실패는 원본·제출을 유지하고 재시도 성공 때만 정리한다'), async () => {
  const schema = z.object({ ids: z.array(z.string()), note: z.string() });
  const C = Form.of<z.input<typeof schema>>();
  const save = vi.fn(async (_input: z.output<typeof schema>) => undefined);
  let current!: ReturnType<typeof useSaveForm<z.input<typeof schema>, z.output<typeof schema>>>;
  let state!: (value: 'loading' | 'ready' | { failure: unknown }) => void;
  /** 같은 칸에서 지연·실패·재시도·성공을 관찰한다. */
  function Editor() {
    const [status, setStatus] = useState<'loading' | 'ready' | { failure: unknown }>('loading');
    state = setStatus;
    current = useSaveForm({ schema, source: { id: 'status', values: { ids: ['a', 'x'], note: '' } }, save });
    return <C editor={current}><C.Text name="note" label="메모" /><C.Choice name="ids" label="분류" multiple status={status} onRetry={() => setStatus('ready')} nodes={status === 'ready' ? [{ value: 'a', label: 'Alpha' }] : []} /><C.Submit /></C>;
  }
  await mount(() => <Editor />);
  expect(screen.getByRole('status').textContent).toBe('불러오는 중입니다.');
  expect(current.form.state.values.ids).toEqual(['a', 'x']);
  await act(async () => current.submit());
  expect(save.mock.lastCall?.[0]).toMatchObject({ ids: ['a', 'x'] });
  act(() => state({ failure: new Error('options') }));
  expect(screen.getByRole('alert').textContent).toContain('선택지를 불러오지 못했습니다.');
  await act(async () => current.submit());
  expect(save.mock.lastCall?.[0]).toMatchObject({ ids: ['a', 'x'] });
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(current.form.state.values.ids).toEqual(['a', 'x']);
  expect(current.getState().isDirty).toBe(false);
  fireEvent.change(screen.getByRole('textbox', { name: '메모' }), { target: { value: 'edit' } });
  expect(current.getState().isDirty).toBe(true);
  await act(async () => current.submit());
  expect(save.mock.lastCall?.[0]).toEqual({ ids: ['a'], note: 'edit' });
});
it(title('form-choice-search', '서버 검색 결과 밖의 기존 선택은 표시·제출에서 유지한다'), async () => {
  const schema = z.object({ ids: z.array(z.string()) });
  const C = Form.of<z.input<typeof schema>>();
  const save = vi.fn(async (_input: z.output<typeof schema>) => undefined);
  /** 현재 결과에 없는 x도 저장된 선택으로 보여 준다. */
  function Editor() {
    const editor = useSaveForm({ schema, source: { id: 'search', values: { ids: ['a', 'x'] } }, save });
    return <C editor={editor}><C.Choice name="ids" label="분류" multiple appearance="search" nodes={[{ value: 'a', label: 'Alpha' }]} search={async () => [{ value: 'b', label: 'Beta' }]} debounceMs={0} /><C.Submit /></C>;
  }
  await mount(() => <Editor />);
  // 화면 낭독기가 읽는 선택 요약에 결과 밖 값도 들어 있다. 요약을 어디에 어떤 모양(칸 옆 글자·칸 안 꼬리표)으로 보일지는 묻지 않는다.
  expect(announcedSelection()).toMatch(/Alpha/);
  expect(announcedSelection()).toMatch(/\bx\b/);
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.lastCall?.[0]).toEqual({ ids: ['a', 'x'] });
});

it.each(['vertical', 'horizontal', 'dropdown', 'menu', 'search'] as const)(title('form-choice-single', '단일 %s의 없는 저장값은 빈 선택으로 제출한다'), async (appearance) => {
  const schema = z.object({ id: z.string().optional() });
  const C = Form.of<z.input<typeof schema>>();
  const save = vi.fn(async (_input: z.output<typeof schema>) => undefined);
  /** 단일 저장값이 전체 선택지 밖인 화면이다. */
  function Editor() {
    const editor = useSaveForm({ schema, source: { id: 'single', values: { id: 'x' } }, save });
    return <C editor={editor}><C.Choice name="id" label="분류" appearance={appearance} nodes={[{ value: 'a', label: 'Alpha' }]} /><C.Submit /></C>;
  }
  await mount(() => <Editor />);
  if (appearance === 'dropdown' || appearance === 'menu') expect(screen.getByRole('button', { name: '분류' }).textContent).toBe('분류');
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.lastCall?.[0]).toEqual({ id: undefined });
});
it(title('form-choice-empty', '성공한 빈 전체 선택지는 기존 다중 저장값을 빈 배열로 제출한다'), async () => {
  const schema = z.object({ ids: z.array(z.string()) });
  const C = Form.of<z.input<typeof schema>>();
  const save = vi.fn(async (_input: z.output<typeof schema>) => undefined);
  /** ready의 빈 목록은 로딩 중 빈 목록과 구별한다. */
  function Editor() {
    const editor = useSaveForm({ schema, source: { id: 'empty', values: { ids: ['a', 'x'] } }, save });
    return <C editor={editor}><C.Choice name="ids" label="분류" multiple nodes={[]} status="ready" /><C.Submit /></C>;
  }
  await mount(() => <Editor />);
  fireEvent.click(screen.getByText('저장'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.lastCall?.[0]).toEqual({ ids: [] });
});

// 결정 0007: 프로젝트가 배치하는 블록(칸·구역·폼 한 줄)이 클래스 우선순위 여백을 가지면 프로젝트의 간격 유틸리티(space-y 등, 0 우선순위)를 지운다.
it(title('G110', '칸·구역·폼 한 줄은 바깥 여백(margin) 클래스를 두지 않아 프로젝트 간격 유틸리티를 지우지 않는다'), async () => {
  function Screen() {
    const editor = useSaveForm({ schema, source: { id: 1, values }, save: async () => Promise.reject(new Error('x')) });
    return (
      <F editor={editor} className="space-y-4" renderFailure={() => '저장 실패 한 줄'}>
        <F.Failure />
        <F.Section title="기본">
          <F.Text name="name" label="이름" />
          <F.Checkbox name="needed" label="필요" />
        </F.Section>
        <F.Section title="접힘" fields={['contact']}>
          <F.Text name="contact" label="연락처" />
        </F.Section>
        <F.Submit />
      </F>
    );
  }
  await mount(() => <Screen />);
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await screen.findByText('저장 실패 한 줄');
  const blocks = Array.from(document.querySelectorAll('[data-slot="form-field"], [data-slot="form-section"], [data-slot="form-failure"]'));
  expect(new Set(blocks.map((block) => block.getAttribute('data-slot')))).toEqual(new Set(['form-field', 'form-section', 'form-failure']));
  for (const block of blocks) {
    const margins = Array.from(block.classList).filter((name) => /^-?m[trblxyse]?-/.test(name.split(':').pop()!));
    expect(margins, block.outerHTML.slice(0, 80)).toEqual([]);
    expect((block as HTMLElement).style.margin).toBe('');
  }
});

// 2026-11-05 사용자 결정: 폼·대화창 기본 문구는 앱 맨 위 한 곳(FormDefaults·DialogDefaults)에서 받고, 화면이 준 값은 그 폼에서만 앞선다.
it(title('G111', '앱 기본 문구만 공급한 영어 앱의 폼은 문구 prop 없이 그 문구를 보이고(번역 참조 해소·실패 문구 포함), 화면 값은 그 폼에서만 앞선다'), async () => {
  const english: Contract0.FormMessages = {
    saveFailed: 'Could not save.', completionFailed: 'Saved, but the next step failed.', retry: 'Retry', loading: 'Loading', optionsFailed: 'Could not load options.',
    choose: 'Choose', submit: 'Save', cancel: 'Back', confirmTitle: 'Save this?', confirm: 'Save now', savedTitle: 'Saved.', savedConfirm: 'Done',
    removeFile: 'Remove file', count: (current, max) => `${current} of ${max}`, sectionErrors: (count) => `${count} errors`,
    referenceTitle: (count) => `Used in ${count} places. Clean up?`, referenceConfirm: 'Clean up', noOptions: 'No options.', fieldInvalid: 'Check this value.',
  };
  // 프로젝트의 번역 참조('i18n:' 표식)를 그 앱 언어로 해소한다. 무엇으로 번역할지는 프로젝트가 정한다.
  const references = createFormMessages('i18n:');
  const formatError = (errors: readonly unknown[]) =>
    errors.map((error) => references.resolve(error, (key) => `Translated ${key}`)).find((text) => text !== undefined);
  const EnglishApp = ({ children }: { readonly children: ReactNode }) => (
    <copy.DialogDefaults labels={{ close: 'Close', confirm: 'OK', cancel: 'Dismiss' }}>
      <copy.FormDefaults messages={english} formatError={formatError} renderFailure={(_failure, place) => (place === 'save' ? 'App could not save.' : undefined)}>
        {children}
      </copy.FormDefaults>
    </copy.DialogDefaults>
  );
  const renderEnglish = renderUnder(EnglishApp);
  const englishSchema = z.object({ name: z.string().min(1, references.encode('name-required')) });
  const E = Form.of<z.input<typeof englishSchema>>();
  const noKorean = () => {
    expect(document.body.textContent).not.toMatch(/[가-힣]/);
    expect(document.body.textContent).not.toContain('i18n:');
  };
  let fail = true;
  const save = vi.fn(async () => {
    if (fail) throw new Error('x');
  });
  /** 문구 prop이 없는 화면. override가 있으면 그 폼에서만 앱 기본값 대신 쓴다. */
  function Screen({ override }: { readonly override?: boolean }) {
    const editor = useSaveForm({ schema: englishSchema, source: { id: 1, values: { name: 'A' } }, save, confirm: true, acknowledge: true });
    return (
      <E editor={editor} protect={false} confirm={{}} saved={{}} {...(override ? { messages: { submit: 'Publish' }, renderFailure: () => undefined } : {})}>
        <E.Text name="name" label="Name" />
        <E.Failure />
        <E.Submit />
      </E>
    );
  }
  renderEnglish(<Screen />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: '' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
  expect(await screen.findByText('Translated name-required')).toBeTruthy();
  noKorean();
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'B' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
  const confirm = await screen.findByRole('alertdialog');
  expect(confirm.textContent).toContain('Save this?');
  expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  noKorean();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save now' })));
  expect(await screen.findByText('App could not save.')).toBeTruthy();
  noKorean();
  fail = false;
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
  await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Save now' })));
  const saved = await screen.findByRole('alertdialog');
  expect(saved.textContent).toContain('Saved.');
  expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  noKorean();
  cleanup();
  // 화면 값: messages는 키별로 앞서고(나머지는 앱 기본), renderFailure는 통째로 바뀐다(undefined면 앱 기본이 아니라 키트 문구 = 앱 messages.saveFailed).
  fail = true;
  renderEnglish(<Screen override />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Publish' })));
  expect((await screen.findByRole('alertdialog')).textContent).toContain('Save this?');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save now' })));
  expect(await screen.findByText('Could not save.')).toBeTruthy();
  expect(screen.queryByText('App could not save.')).toBeNull();
  noKorean();
});

it(title('G112', '앱 기본 문구 공급이 없으면 폼은 조용히 한국어로 그리지 않고 바로 오류로 알린다'), () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    function Bare() {
      const editor = useSaveForm({ schema, source: { id: 1, values }, save: async () => undefined });
      return <F editor={editor} protect={false}><F.Submit /></F>;
    }
    // 폼 공급이 없음(대화창 공급만 있음)
    expect(() => renderUnder(({ children }) => <copy.DialogDefaults labels={copy.defaultDialogLabels}>{children}</copy.DialogDefaults>)(<Bare />)).toThrow(/FormDefaults/);
    cleanup();
    // 대화창 공급이 없음(폼이 그리는 확인창이 대화창 부품을 쓴다)
    expect(() => renderUnder(({ children }) => <copy.FormDefaults messages={copy.defaultFormMessages}>{children}</copy.FormDefaults>)(<Bare />)).toThrow(/DialogDefaults/);
  } finally {
    errors.mockRestore();
  }
});


it(title('form-label-hidden', 'labelHidden 칸은 라벨을 화면에서 숨기지만 접근 이름·설명·안내·오류 연결은 그대로다'), async () => {
  const schema = z.object({ code: z.string().min(1, '코드 필요'), kind: z.string() });
  const H = Form.of<z.input<typeof schema>>();
  function Editor() {
    const editor = useSaveForm({ schema, source: { id: 'label-hidden', values: { code: '', kind: '' } }, save: async () => undefined });
    return (
      <H editor={editor}>
        <H.Text name="code" label="코드" labelHidden description="영문 대문자" notice="이전 코드는 비웠습니다" />
        <H.Select name="kind" label="종류" labelHidden options={[{ value: 'a', label: 'A' }]} />
        <H.Submit />
      </H>
    );
  }
  await mount(() => <Editor />);
  const input = screen.getByRole('textbox', { name: '코드' });
  const select = screen.getByRole('combobox', { name: '종류' });
  for (const control of [input, select]) expect(document.getElementById(`${control.id}-label`)?.className.split(/\s+/)).toContain('sr-only');
  fireEvent.click(screen.getByText('저장'));
  const error = await screen.findByText('코드 필요');
  const describedBy = (input.getAttribute('aria-describedby') ?? '').split(' ');
  expect(describedBy).toEqual([screen.getByText('영문 대문자').id, screen.getByText('이전 코드는 비웠습니다').id, error.id]);
  expect(input.getAttribute('aria-invalid')).toBe('true');
});

it(title('form-field-notice', '칸 아래 안내(notice)는 설명 뒤·오류 앞에 보이고 입력의 aria-describedby에 설명·안내·오류 순서로 들어간다'), async () => {
  const schema = z.object({ code: z.string().min(1, '코드 필요') });
  const N = Form.of<z.input<typeof schema>>();
  function Editor() {
    const editor = useSaveForm({ schema, source: { id: 'notice', values: { code: '' } }, save: async () => undefined });
    return (
      <N editor={editor}>
        <N.Text name="code" label="코드" description="영문 대문자" notice="이전 코드는 비웠습니다" />
        <N.Submit />
      </N>
    );
  }
  await mount(() => <Editor />);
  const input = screen.getByRole('textbox', { name: '코드' });
  const description = screen.getByText('영문 대문자');
  const notice = screen.getByText('이전 코드는 비웠습니다');
  expect(input.getAttribute('aria-describedby')?.split(' ')).toEqual([description.id, notice.id]);
  fireEvent.click(screen.getByText('저장'));
  const error = await screen.findByText('코드 필요');
  expect(input.getAttribute('aria-describedby')?.split(' ')).toEqual([description.id, notice.id, error.id]);
  expect(description.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(notice.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it(title('form-select-prune', 'Form.Select는 준비된 선택지에 없는 값을 빈 칸으로 보이고 제출에서 빼며, 앱 문구(choiceCleared)가 있으면 Form.Choice와 같이 칸 아래에 알린다. 받는 중·실패 동안은 값을 보존한다'), async () => {
  const schema = z.object({ kind: z.string(), ids: z.array(z.string()) });
  const S = Form.of<z.input<typeof schema>>();
  const save = vi.fn(async (_value: z.output<typeof schema>) => undefined);
  let state!: (status: 'loading' | 'ready' | { failure: unknown }) => void;
  function Editor() {
    const [status, setStatus] = useState<'loading' | 'ready' | { failure: unknown }>('loading');
    state = setStatus;
    const editor = useSaveForm({ schema, source: { id: 'select-prune', values: { kind: 'x', ids: ['a', 'x'] } }, save });
    return (
      <S editor={editor} messages={{ choiceCleared: (count) => `없는 값 ${count}건을 비웠습니다` }}>
        <S.Select name="kind" label="종류" status={status} options={status === 'ready' ? [{ value: 'a', label: 'A' }] : []} />
        <S.Choice name="ids" label="분류" multiple status={status} nodes={status === 'ready' ? [{ value: 'a', label: 'Alpha' }] : []} />
        <S.Submit />
      </S>
    );
  }
  await mount(() => <Editor />);
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.lastCall?.[0]).toEqual({ kind: 'x', ids: ['a', 'x'] });
  act(() => state({ failure: new Error('options') }));
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.lastCall?.[0]).toEqual({ kind: 'x', ids: ['a', 'x'] });
  expect(screen.queryByText(/비웠습니다/)).toBeNull();
  act(() => state('ready'));
  const select = screen.getByRole('combobox', { name: '종류' });
  expect(select.textContent).toContain('선택');
  const notices = screen.getAllByText('없는 값 1건을 비웠습니다');
  expect(notices).toHaveLength(2);
  expect(select.getAttribute('aria-describedby')?.split(' ')).toContain(notices[0]!.id);
  await act(async () => fireEvent.click(screen.getByText('저장')));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
  // 글자 칸(Form.Select)은 빈 글자로 정리해 값 타입을 지킨다(단일 Form.Choice는 undefined).
  expect(save.mock.lastCall?.[0]).toEqual({ kind: '', ids: ['a'] });
});

it(title('form-options-empty', '준비된 선택지가 빈 배열이면 열린 목록과 목록 자리에 앱 기본 빈 안내(messages.noOptions)를 보이고, 칸이 준 emptyMessage가 앞선다'), async () => {
  const schema = z.object({ kind: z.string(), ids: z.array(z.string()), tags: z.array(z.string()) });
  const E = Form.of<z.input<typeof schema>>();
  function Editor() {
    const editor = useSaveForm({ schema, source: { id: 'empty-options', values: { kind: '', ids: [], tags: [] } }, save: async () => undefined });
    return (
      <E editor={editor}>
        <E.Select name="kind" label="종류" options={[]} />
        <E.Choice name="ids" label="분류" multiple appearance="vertical" nodes={[]} />
        <E.Choice name="tags" label="태그" multiple appearance="dropdown" nodes={[]} emptyMessage="등급을 먼저 만드세요" />
      </E>
    );
  }
  await mount(() => <Editor />);
  const empty = copy.defaultFormMessages.noOptions;
  expect(screen.getAllByText(empty)).toHaveLength(1);
  await act(async () => fireEvent.click(screen.getByRole('combobox', { name: '종류' })));
  await waitFor(() => expect(screen.getAllByText(empty)).toHaveLength(2));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '태그' })));
  expect(await screen.findByText('등급을 먼저 만드세요')).toBeTruthy();
});

it(title('form-text-accept-edit', 'Form.Text의 acceptEdit가 거절한 편집은 폼 값에 반영하지 않고 칸도 이전 값을 보인다'), async () => {
  const schema = z.object({ count: z.string() });
  const A = Form.of<z.input<typeof schema>>();
  let current!: ReturnType<typeof useSaveForm<z.input<typeof schema>, z.output<typeof schema>>>;
  function Editor() {
    current = useSaveForm({ schema, source: { id: 'accept-edit', values: { count: '' } }, save: async () => undefined });
    return (
      <A editor={current}>
        <A.Text name="count" label="수량" acceptEdit={(next) => /^\d*$/.test(next)} />
      </A>
    );
  }
  await mount(() => <Editor />);
  const input = screen.getByRole('textbox', { name: '수량' }) as HTMLInputElement;
  fireEvent.change(input, { target: { value: '12' } });
  expect(current.form.state.values.count).toBe('12');
  fireEvent.change(input, { target: { value: '12a' } });
  expect(current.form.state.values.count).toBe('12');
  expect(input.value).toBe('12');
  fireEvent.change(input, { target: { value: '' } });
  expect(current.form.state.values.count).toBe('');
});
}

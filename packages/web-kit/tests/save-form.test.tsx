// @vitest-environment jsdom
// 파일 책임: useSaveForm의 제출·확인·성공 기준선·실패·늦은 결과·원본 재도착을 실제 입력 DOM으로 검사한다.
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { StandardSchemaV1 } from '@tanstack/react-form';
import { afterEach, expect, it, vi } from 'vitest';
import { RequestFailure } from '../src/failure';
import { appendRow } from '../src/form/rows';
import { DiscardSaveAttempt, FormRejection, useSaveForm, type SaveFormEditor, type SaveFormOptions } from '../src/form/save-form';

interface Values {
  readonly name: string;
  readonly email: string;
}
interface Output {
  readonly name: string;
  readonly email: string;
}

/** 이름 필수·앞뒤 공백 제거. zod 대신 Standard Schema를 직접 구현해 의존성을 늘리지 않는다. */
const schema: StandardSchemaV1<Values, Output> = {
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) => {
      const values = value as Values;
      return values.name.trim() === ''
        ? { issues: [{ message: 'required', path: ['name'] }] }
        : { value: { name: values.name.trim(), email: values.email } };
    },
  },
};

it('끝에 줄을 추가하면 위치가 같은 기존 칸의 상태는 다시 쓰지 않는다', async () => {
  const values = { rows: Array.from({ length: 199 }, () => ({ name: '공연 회차' })) };
  const { result } = renderHook(() => useSaveForm({
    source: { id: 'new', values },
    schema: { '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value: value as typeof values }) } },
    save: async () => {},
  }));
  const { form } = result.current;
  act(() => {
    for (const index of [0, 198]) {
      const name = `rows[${index}].name` as const;
      form.getFieldInfo(name);
      form.setFieldValue(name, '편집한 회차');
    }
  });
  const writes = vi.spyOn(form, 'setFieldMeta');
  await act(() => appendRow(form, 'rows', { name: '새 회차' }));
  expect(form.getFieldValue('rows')).toHaveLength(200);
  expect(writes.mock.calls.map(([name]) => name).filter((name) => name.startsWith('rows['))).toEqual([]);
  writes.mockRestore();
});

it('같은 전체 선택지는 등록한 칸과 필수 판정 사이에서 다시 훑지 않는다', () => {
  const values = { name: 'keep', email: 'keep' };
  const { result } = renderHook(() => useSaveForm({
    source: { id: 'new', values },
    schema,
    save: async () => {},
  }));
  const readId = vi.fn(() => 'keep');
  const nodes = [{ label: 'Keep', get value() { return readId(); } }];
  act(() => {
    result.current.registerChoice('name', nodes);
    result.current.registerChoice('email', nodes);
  });
  expect(readId).toHaveBeenCalledTimes(1);
  const raw = result.current.form.state.values;
  expect(result.current.isRequired('name')).toBe(true);
  expect(result.current.isRequired('email')).toBe(false);
  expect(readId).toHaveBeenCalledTimes(1);
  expect(result.current.form.state.values).toBe(raw);
});

it('원본 값을 편집하지 않아도 전체 선택지 변경 뒤 필수 표시가 달라진다', () => {
  const values = { name: 'first', email: '' };
  const byChoice: StandardSchemaV1<Values> = {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) => {
        const input = value as Values;
        return input.name && !input.email
          ? { issues: [{ path: ['email'], message: 'required' }] }
          : { value: input };
      },
    },
  };
  const { result } = renderHook(() => useSaveForm({
    source: { id: 'new', values },
    schema: byChoice,
    save: async () => {},
  }));
  act(() => { result.current.registerChoice('name', [{ value: 'first', label: '처음' }]); });
  expect(result.current.isRequired('email')).toBe(true);
  act(() => { result.current.registerChoice('name', [{ value: 'second', label: '변경' }]); });
  expect(result.current.isRequired('email')).toBe(false);
  expect(result.current.form.state.values.name).toBe('first');
  expect(result.current.isDirty).toBe(false);
});

it('선택지 밖 값이 있어도 같은 상태의 필수 판정을 재사용한다', () => {
  const values = { name: 'old', email: '' };
  const validate = vi.fn((input: unknown) => {
    const values = input as Values;
    return schema['~standard'].validate({ ...values, name: values.name ?? '' });
  });
  const countingSchema = { '~standard': { ...schema['~standard'], validate } };
  const { result } = renderHook(() => useSaveForm({
    source: { id: 'new', values },
    schema: countingSchema,
    save: async () => {},
  }));
  act(() => { result.current.registerChoice('name', [{ value: 'new', label: '새 선택지' }]); });
  validate.mockClear();
  expect(result.current.isRequired('name')).toBe(true);
  expect(result.current.isRequired('name')).toBe(true);
  expect(validate).toHaveBeenCalledTimes(1);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function errorText(errors: readonly unknown[]): string {
  return errors
    .map((error) => (typeof error === 'string' ? error : (error as { message?: string } | undefined)?.message))
    .filter(Boolean)
    .join(',');
}

function Screen(props: SaveFormOptions<Values, Output>) {
  const save = useSaveForm(props);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save.submit();
      }}
    >
      {(['name', 'email'] as const).map((name) => (
        <save.form.Field key={name} name={name}>
          {(field) => (
            <>
              <input
                id={save.fieldId(name)}
                aria-label={name}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              />
              <span data-testid={`${name}-error`}>{errorText(field.state.meta.errors)}</span>
            </>
          )}
        </save.form.Field>
      ))}
      <button type="submit">save</button>
      {save.stage.kind === 'confirming' && (
        <div role="dialog">
          <span data-testid="confirm-name">{save.stage.values.name}</span>
          <button type="button" onClick={() => void save.confirm()}>
            ok
          </button>
          <button type="button" onClick={save.cancel}>
            cancel
          </button>
        </div>
      )}
      <output data-testid="state">
        {JSON.stringify({
          dirty: save.isDirty,
          stage: save.stage.kind,
          failure: save.failure instanceof Error ? save.failure.message : save.failure,
          formFailure: save.formFailure instanceof Error ? save.formFailure.message : save.formFailure,
          unattached: save.unattachedFieldErrors.map((error) => error.field),
        })}
      </output>
    </form>
  );
}

function state() {
  return JSON.parse(screen.getByTestId('state').textContent ?? '{}') as {
    dirty: boolean;
    stage: string;
    failure?: string;
    formFailure?: string;
    unattached: string[];
  };
}

function type(name: 'name' | 'email', value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByText('save'));
  });
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const original = { id: 1, values: { name: 'A', email: 'a@x' } };

afterEach(cleanup);

it('S1 잘못된 제출은 저장·확인 0건이고 화면 순서의 첫 오류 입력으로 focus한다', async () => {
  const save = vi.fn(async () => undefined);
  render(<Screen schema={schema} source={original} save={save} confirm />);
  type('name', ' ');
  await submit();
  await flush();
  expect(save).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByTestId('name-error').textContent).toBe('required');
  expect(document.activeElement).toBe(screen.getByLabelText('name'));
});

it('S2 저장 중 다시 제출해도 요청은 한 번이고, 검증한 값(출력)으로 저장한다', async () => {
  const pending = deferred<undefined>();
  const save = vi.fn(() => pending.promise);
  render(<Screen schema={schema} source={original} save={save} />);
  type('name', ' B ');
  await submit();
  await submit();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith({ name: 'B', email: 'a@x' }, { name: ' B ', email: 'a@x' }, { waitForUser: expect.any(Function), isCurrent: expect.any(Function) });
  expect(state().stage).toBe('saving');
  await act(async () => pending.resolve(undefined));
  expect(state().stage).toBe('idle');
});

it('S3 확인 관문: 보여 준 S로 실행하고, 취소하면 저장하지 않는다', async () => {
  const save = vi.fn(async () => undefined);
  render(<Screen schema={schema} source={original} save={save} confirm />);
  type('name', 'B');
  await submit();
  expect(screen.getByTestId('confirm-name').textContent).toBe('B');
  fireEvent.click(screen.getByText('cancel'));
  expect(save).not.toHaveBeenCalled();
  expect(state().stage).toBe('idle');

  await submit();
  type('name', 'C');
  await act(async () => {
    fireEvent.click(screen.getByText('ok'));
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith({ name: 'B', email: 'a@x' }, { name: 'B', email: 'a@x' }, { waitForUser: expect.any(Function), isCurrent: expect.any(Function) });
  expect(state().dirty).toBe(true);
});

it('S4 저장 결과가 있으면 그것이 기준선이고, 저장 중 입력은 지우지 않는다', async () => {
  const pending = deferred<{ saved: Values }>();
  const onSaved = vi.fn();
  render(<Screen schema={schema} source={original} save={() => pending.promise} onSaved={onSaved} />);
  type('name', 'A2');
  await submit();
  type('name', 'B');
  await act(async () => pending.resolve({ saved: { name: 'A2-saved', email: 'a@x' } }));
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('B');
  expect(state().dirty).toBe(true);
  expect(onSaved).toHaveBeenCalledTimes(1);
  type('name', 'A2');
  expect(state().dirty).toBe(true);
  type('name', 'A2-saved');
  expect(state().dirty).toBe(false);
});

it('S4b 저장 중 입력이 그대로면 저장 결과가 기준선과 입력에 함께 들어가 clean이다', async () => {
  render(<Screen schema={schema} source={original} save={async (values) => ({ saved: { ...values } })} />);
  type('name', ' 홍길동 ');
  await submit();
  await flush();
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('홍길동');
  expect(state().dirty).toBe(false);
});

it('S5 저장 결과가 없으면 제출한 폼 값 S가 기준선이다', async () => {
  render(<Screen schema={schema} source={original} save={async () => undefined} />);
  type('name', ' B ');
  expect(state().dirty).toBe(true);
  await submit();
  await flush();
  expect(state().dirty).toBe(false);
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe(' B ');
});

it('S6 실패: 입력·기준선 유지, 실패는 그대로 노출, 필드 오류는 제출 값이 그대로인 필드에만 붙는다', async () => {
  const pending = deferred<undefined>();
  render(
    <Screen
      schema={schema}
      source={original}
      save={() => pending.promise}
      fieldError={(error) => ({ field: error.field as 'name' | 'email', message: `server:${error.code}` })}
    />,
  );
  type('name', 'B');
  type('email', 'b@x');
  await submit();
  type('name', 'C');
  await act(async () =>
    pending.reject(
      new RequestFailure({
        kind: 'validation',
        status: 400,
        fieldErrors: [
          { field: 'name', code: 'Dup' },
          { field: 'email', code: 'Email' },
        ],
      }),
    ),
  );
  await flush();
  expect(screen.getByTestId('name-error').textContent).toBe('');
  expect(screen.getByTestId('email-error').textContent).toBe('server:Email');
  expect(document.activeElement).toBe(screen.getByLabelText('email'));
  expect(state()).toMatchObject({ dirty: true, stage: 'idle', failure: 'validation (http 400)', unattached: ['name'] });
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('C');
});

it('S6b 칸 정보 없는 서버 거절은 rejectedField가 고른 칸에 붙고 폼 수준에 남지 않는다', async () => {
  const seen: unknown[] = [];
  render(
    <Screen
      schema={schema}
      source={original}
      save={async () => {
        throw new RequestFailure({ kind: 'business', status: 200, code: '2110', detailCode: 'D1' });
      }}
      rejectedField={(failure) => {
        seen.push(failure.detailCode);
        return failure.detailCode === 'D1' ? { field: 'email', message: 'taken' } : undefined;
      }}
    />,
  );
  type('name', 'B');
  await submit();
  await flush();
  expect(seen).toEqual(['D1']);
  expect(screen.getByTestId('email-error').textContent).toBe('taken');
  expect(document.activeElement).toBe(screen.getByLabelText('email'));
  expect(state()).toMatchObject({ dirty: true, stage: 'idle' });
  expect(state().formFailure).toBeUndefined();
});

it('S6c 반영 미확정·서버 필드 오류·해석 없음은 rejectedField로 바꾸지 않는다', async () => {
  let next: RequestFailure = new RequestFailure({ kind: 'business', status: 200, code: '2110', resultUnknown: true });
  const rejectedField = vi.fn(() => ({ field: 'email' as const, message: 'taken' }));
  render(
    <Screen
      schema={schema}
      source={original}
      save={async () => {
        throw next;
      }}
      rejectedField={rejectedField}
    />,
  );
  await submit();
  await flush();
  expect(screen.getByTestId('email-error').textContent).toBe('');
  expect(state().formFailure).toBe('business (http 200)');
  next = new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'name', code: 'Dup' }] });
  await submit();
  await flush();
  expect(rejectedField).not.toHaveBeenCalled();
  expect(screen.getByTestId('email-error').textContent).toBe('');
});

it('S6d 고른 칸에 붙지 못하면 원래 실패를 폼 수준에 남긴다', async () => {
  const pending = deferred<undefined>();
  render(
    <Screen
      schema={schema}
      source={original}
      save={() => pending.promise}
      rejectedField={() => ({ field: 'email', message: 'taken' })}
    />,
  );
  await submit();
  type('email', 'changed@x');
  await act(async () => pending.reject(new RequestFailure({ kind: 'business', status: 200, code: '2110' })));
  await flush();
  expect(screen.getByTestId('email-error').textContent).toBe('');
  expect(state()).toMatchObject({ failure: 'business (http 200)', formFailure: 'business (http 200)' });
});

it('S7 다음 제출은 지난 서버 필드 오류와 실패를 지운다', async () => {
  let fail = true;
  render(
    <Screen
      schema={schema}
      source={original}
      save={async () => {
        if (fail) throw new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'email', code: 'Email' }] });
      }}
      fieldError={(error) => ({ field: error.field as 'email', message: `server:${error.code}` })}
    />,
  );
  await submit();
  await flush();
  expect(screen.getByTestId('email-error').textContent).toBe('server:Email');
  fail = false;
  await submit();
  await flush();
  expect(screen.getByTestId('email-error').textContent).toBe('');
  expect(state().failure).toBeUndefined();
  expect(state().unattached).toEqual([]);
});

it('S8 취소된 저장은 실패로 보이지 않는다', async () => {
  render(
    <Screen
      schema={schema}
      source={original}
      save={async () => {
        throw new RequestFailure({ kind: 'cancelled' });
      }}
    />,
  );
  type('name', 'B');
  await submit();
  await flush();
  expect(state()).toMatchObject({ stage: 'idle', dirty: true });
  expect(state().failure).toBeUndefined();
});

it('S9 저장 중 레코드가 바뀌면 이전 저장 결과를 새 폼에 적용하지 않는다', async () => {
  const pending = deferred<{ saved: Values }>();
  const onSaved = vi.fn();
  const props = { schema, save: () => pending.promise, onSaved };
  const view = render(<Screen {...props} source={original} />);
  type('name', 'B');
  await submit();
  view.rerender(<Screen {...props} source={{ id: 2, values: { name: 'Z', email: 'z@x' } }} />);
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('Z');
  await act(async () => pending.resolve({ saved: { name: 'B', email: 'a@x' } }));
  expect(onSaved).not.toHaveBeenCalled();
  expect(state()).toMatchObject({ dirty: false, stage: 'idle' });
});

it('S10 같은 레코드 원본 재도착: 손대지 않았으면 교체, 고쳤으면 입력 유지, 저장 중이면 교체하지 않음', async () => {
  const pending = deferred<undefined>();
  const props = { schema, save: () => pending.promise };
  const view = render(<Screen {...props} source={original} />);
  view.rerender(<Screen {...props} source={{ id: 1, values: { name: 'A-new', email: 'a@x' } }} />);
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('A-new');
  expect(state().dirty).toBe(false);

  type('email', 'mine');
  view.rerender(<Screen {...props} source={{ id: 1, values: { name: 'A-newer', email: 'a@x' } }} />);
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('A-new');
  expect((screen.getByLabelText('email') as HTMLInputElement).value).toBe('mine');

  type('email', 'a@x');
  view.rerender(<Screen {...props} source={{ id: 1, values: { name: 'A-new', email: 'a@x' } }} />);
  await submit();
  view.rerender(<Screen {...props} source={{ id: 1, values: { name: 'server', email: 'a@x' } }} />);
  expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('A-new');
  await act(async () => pending.resolve(undefined));
});

it('S11 화면을 떠난 뒤 끝난 저장은 성공 후 할 일을 실행하지 않는다', async () => {
  const pending = deferred<undefined>();
  const onSaved = vi.fn();
  const view = render(<Screen schema={schema} source={original} save={() => pending.promise} onSaved={onSaved} />);
  await submit();
  view.unmount();
  await act(async () => pending.resolve(undefined));
  expect(onSaved).not.toHaveBeenCalled();
});

it('S12 A 저장 중 B로 바뀌면 B는 바로 저장할 수 있고, 늦게 끝난 A는 B의 잠금·오류·focus를 건드리지 않는다', async () => {
  const saves: { name: string; pending: ReturnType<typeof deferred<undefined>> }[] = [];
  const props = {
    schema,
    save: (values: Output) => {
      const pending = deferred<undefined>();
      saves.push({ name: values.name, pending });
      return pending.promise;
    },
    fieldError: (error: { field: string; code: string }) => ({ field: error.field as 'name', message: `server:${error.code}` }),
  };
  const view = render(<Screen {...props} source={original} />);
  await submit();
  expect(saves.map((save) => save.name)).toEqual(['A']);

  view.rerender(<Screen {...props} source={{ id: 2, values: { name: 'B', email: 'b@x' } }} />);
  await submit();
  expect(saves.map((save) => save.name)).toEqual(['A', 'B']);

  await act(async () =>
    saves[0]!.pending.reject(new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'name', code: 'Dup' }] })),
  );
  await flush();
  expect(state()).toMatchObject({ stage: 'saving' });
  expect(state().failure).toBeUndefined();
  expect(screen.getByTestId('name-error').textContent).toBe('');
  expect(document.activeElement).not.toBe(screen.getByLabelText('name'));
  await submit();
  expect(saves).toHaveLength(2);
  await act(async () => saves[1]!.pending.resolve(undefined));
  expect(state()).toMatchObject({ stage: 'idle', dirty: false });
});

it('S13 File 같은 값은 복사하지 않고 같은 객체로 저장 함수에 전달한다', async () => {
  interface WithFile {
    readonly name: string;
    readonly email: string;
    readonly file?: File;
  }
  const file = new File(['x'], 'seat.png', { type: 'image/png' });
  const fileSchema: StandardSchemaV1<WithFile, WithFile> = {
    '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value: value as WithFile }) },
  };
  const save = vi.fn(async (_values: WithFile, _submitted: WithFile) => undefined);
  function FileScreen() {
    const form = useSaveForm({ schema: fileSchema, source: { id: 1, values: { name: 'A', email: 'a@x', file } }, save });
    return <button onClick={() => void form.submit()}>save</button>;
  }
  render(<FileScreen />);
  await submit();
  await flush();
  expect(save).toHaveBeenCalledTimes(1);
  const [values, submitted] = save.mock.calls[0]!;
  expect(values.file).toBe(file);
  expect(submitted.file).toBeInstanceOf(File);
});

it('S14 필드 blur 오류가 떠 있어도 제출은 전체 검증을 돌려 다른 필드 오류도 보이고 저장하지 않는다', async () => {
  const save = vi.fn(async () => undefined);
  function BlurScreen() {
    const form = useSaveForm({ schema, source: { id: 1, values: { name: '', email: '' } }, save });
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
      >
        <form.form.Field name="name">
          {(field) => (
            <>
              <input
                id={form.fieldId('name')}
                aria-label="name"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              />
              <span data-testid="name-error">{errorText(field.state.meta.errors)}</span>
            </>
          )}
        </form.form.Field>
        <form.form.Field name="email" validators={{ onBlur: ({ value }) => (value.includes('@') ? undefined : 'email') }}>
          {(field) => (
            <>
              <input
                id={form.fieldId('email')}
                aria-label="email"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
              />
              <span data-testid="email-error">{errorText(field.state.meta.errors)}</span>
            </>
          )}
        </form.form.Field>
        <button type="submit">save</button>
      </form>
    );
  }
  render(<BlurScreen />);
  fireEvent.change(screen.getByLabelText('email'), { target: { value: 'x' } });
  fireEvent.blur(screen.getByLabelText('email'));
  await flush();
  expect(screen.getByTestId('email-error').textContent).toBe('email');
  await submit();
  await flush();
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByTestId('name-error').textContent).toBe('required');
  expect(document.activeElement).toBe(screen.getByLabelText('name'));
});

it('S15 기준선을 읽기 전용으로 노출한다: 처음엔 원본, 저장 뒤엔 저장 결과', async () => {
  let latestBaseline: Values | undefined;
  function BaselineScreen() {
    const form = useSaveForm({ schema, source: original, save: async () => ({ saved: { name: 'A-saved', email: 'a@x' } }) });
    latestBaseline = form.baseline;
    return <button onClick={() => void form.submit()}>save</button>;
  }
  render(<BaselineScreen />);
  expect(latestBaseline).toEqual(original.values);
  await submit();
  await flush();
  expect(latestBaseline).toEqual({ name: 'A-saved', email: 'a@x' });
});

it('S14b 필드 blur 오류를 고친 뒤 칸을 떠나지 않고 제출(Enter)해도 다시 판정해 저장한다', async () => {
  const save = vi.fn(async () => undefined);
  function EnterScreen() {
    const form = useSaveForm({ schema, source: { id: 1, values: { name: 'A', email: '' } }, save });
    return (
      <form
        data-testid="enter-form"
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
      >
        <form.form.Field name="email" validators={{ onBlur: ({ value }) => (value.includes('@') ? undefined : 'email') }}>
          {(field) => (
            <>
              <input
                id={form.fieldId('email')}
                aria-label="email"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
              />
              <span data-testid="email-error">{errorText(field.state.meta.errors)}</span>
            </>
          )}
        </form.form.Field>
      </form>
    );
  }
  render(<EnterScreen />);
  fireEvent.change(screen.getByLabelText('email'), { target: { value: 'x' } });
  fireEvent.blur(screen.getByLabelText('email'));
  await flush();
  expect(screen.getByTestId('email-error').textContent).toBe('email');
  fireEvent.change(screen.getByLabelText('email'), { target: { value: 'x@y' } });
  await act(async () => {
    fireEvent.submit(screen.getByTestId('enter-form'));
  });
  await flush();
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('email-error').textContent).toBe('');
});

it('S16 onSaved는 저장 함수가 돌려준 결과를 받는다(등록 뒤 새 id로 이동 등)', async () => {
  const onSaved = vi.fn();
  function CreateScreen() {
    const form = useSaveForm({
      schema,
      source: original,
      save: async () => ({ id: 42 }),
      onSaved: (result) => onSaved(result.id),
    });
    return <button onClick={() => void form.submit()}>save</button>;
  }
  render(<CreateScreen />);
  await submit();
  await flush();
  expect(onSaved).toHaveBeenCalledWith(42);
});

it('S17 onSaved가 불리는 순간 화면은 이미 저장 결과를 반영해 clean이다(저장 직후 이동에서 이탈 보호가 열리지 않는다)', async () => {
  const seen: { dirty: boolean; stage: string }[] = [];
  render(
    <Screen
      schema={schema}
      source={original}
      save={async (values) => ({ saved: { ...values } })}
      onSaved={() => seen.push({ dirty: state().dirty, stage: state().stage })}
    />,
  );
  type('name', 'A2');
  await submit();
  await flush();
  expect(seen).toEqual([{ dirty: false, stage: 'saved' }]);
});

it('S17b 저장 중 입력이 바뀌었다면 onSaved가 불리는 순간에도 dirty로 남는다(바뀐 입력은 이동 때 보호된다)', async () => {
  const pending = deferred<{ saved: Values }>();
  const seen: { dirty: boolean; stage: string }[] = [];
  render(
    <Screen
      schema={schema}
      source={original}
      save={() => pending.promise}
      onSaved={() => seen.push({ dirty: state().dirty, stage: state().stage })}
    />,
  );
  type('name', 'A2');
  await submit();
  type('name', 'B');
  await act(async () => pending.resolve({ saved: { name: 'A2', email: 'a@x' } }));
  expect(seen).toEqual([{ dirty: true, stage: 'saved' }]);
});

// 제출 검증과 완료 처리는 저장 요청 수명과 다른 실패 지점이다.
it('S18 검증 대기 중 대상 변경은 이전 제출을 새 대상 저장으로 넘기지 않는다', async () => {
  const pending = deferred<string | undefined>();
  const save = vi.fn(async () => undefined);
  function DelayedScreen({ id }: { id: number }) {
    const editor = useSaveForm({ schema, source: { id, values: { name: String(id), email: 'a@x' } }, save, confirm: true });
    return (
      <>
        <editor.form.Field name="name" validators={{ onBlurAsync: () => pending.promise }}>
          {(field) => <input aria-label="delayed" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} />}
        </editor.form.Field>
        <button onClick={() => void editor.submit()}>submit delayed</button>
        <output data-testid="delayed-stage">{editor.stage.kind}</output>
      </>
    );
  }
  const view = render(<DelayedScreen id={1} />);
  fireEvent.change(screen.getByLabelText('delayed'), { target: { value: 'edited' } });
  fireEvent.click(screen.getByText('submit delayed'));
  view.rerender(<DelayedScreen id={2} />);
  await act(async () => pending.resolve(undefined));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByTestId('delayed-stage').textContent).toBe('idle');
  expect((screen.getByLabelText('delayed') as HTMLInputElement).value).toBe('2');
});

it('S19 완료 처리 오류는 성공한 저장을 실패로 바꾸지 않는다', async () => {
  function CompletionScreen() {
    const editor = useSaveForm({
      schema,
      source: original,
      save: async () => undefined,
      onSaved: () => {
        throw new Error('navigation failed');
      },
    });
    return (
      <>
        <button onClick={() => void editor.submit()}>save</button>
        <output data-testid="save-failure">{String(editor.failure)}</output>
        <output data-testid="completion-failure">{String(editor.completionFailure)}</output>
      </>
    );
  }
  render(<CompletionScreen />);
  await submit();
  expect(screen.getByTestId('save-failure').textContent).toBe('undefined');
  expect(screen.getByTestId('completion-failure').textContent).toContain('navigation failed');
});

it('F1 입력 탓으로 정한 실패는 입력을 고치는 순간 사라지고, 입력과 무관한 실패는 고쳐도 남는다', async () => {
  let failure: RequestFailure = new RequestFailure({ kind: 'business', status: 400, code: 'BadCredential' });
  render(
    <Screen
      schema={schema}
      source={original}
      save={async () => {
        throw failure;
      }}
      clearFailureOnEdit={(error) => error instanceof RequestFailure && error.kind === 'business'}
    />,
  );
  await submit();
  await flush();
  expect(state().failure).toBe('business (http 400)');
  type('email', 'b@x');
  expect(state().failure).toBeUndefined();
  type('email', 'a@x');
  expect(state().failure).toBe('business (http 400)');

  failure = new RequestFailure({ kind: 'network' });
  await submit();
  await flush();
  expect(state().failure).toBe('network');
  type('email', 'c@x');
  expect(state().failure).toBe('network');
});

it('F2 clearFailureOnEdit이 없으면 입력을 고쳐도 실패가 남는다', async () => {
  render(
    <Screen
      schema={schema}
      source={original}
      save={async () => {
        throw new RequestFailure({ kind: 'business', status: 400, code: 'BadCredential' });
      }}
    />,
  );
  await submit();
  await flush();
  type('email', 'b@x');
  expect(state().failure).toBe('business (http 400)');
});

it('S20 저장은 성공했는데 완료 처리(이동)가 실패하면 다시 저장해도 요청이 나가지 않고, complete()는 완료 처리만 다시 한다', async () => {
  const save = vi.fn(async () => undefined);
  let fail = true;
  const onSaved = vi.fn(() => {
    if (fail) throw new Error('navigation failed');
  });
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  function CompletionScreen() {
    editor = useSaveForm({ schema, source: original, save, onSaved });
    return (
      <>
        <button onClick={() => void editor.submit()}>save</button>
        <output data-testid="stage">{editor.stage.kind}</output>
      </>
    );
  }
  render(<CompletionScreen />);
  await submit();
  await flush();
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('stage').textContent).toBe('saved');
  await submit();
  await flush();
  expect(save).toHaveBeenCalledTimes(1);
  fail = false;
  await act(async () => editor.complete());
  expect(onSaved).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('stage').textContent).toBe('idle');
  expect(editor.completionFailure).toBeUndefined();
});

it('명시적 완료 폐기는 입력·이전 기준선을 보존하고 완료 결과를 버려 새 제출만 허용한다', async () => {
  const reason = new Error('attempt discarded');
  const save = vi.fn(async () => ({ saved: { name: 'normalized', email: 'a@x' } }));
  const onSaved = vi.fn(() => new DiscardSaveAttempt(reason));
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  function DiscardScreen() {
    editor = useSaveForm({ schema, source: original, save, onSaved, clearFailureOnEdit: () => true });
    return <button onClick={() => void editor.submit()}>save</button>;
  }
  render(<DiscardScreen />);
  await act(async () => editor.form.setFieldValue('name', 'edited'));
  await submit();
  await flush();
  expect(editor.stage.kind).toBe('idle');
  expect(editor.form.state.values.name).toBe('edited');
  expect(editor.baseline).toEqual(original.values);
  expect(editor.isDirty).toBe(true);
  expect(editor.completionFailure).toBe(reason);
  await act(async () => editor.complete());
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => editor.form.setFieldValue('name', 'corrected'));
  expect(editor.completionFailure).toBeUndefined();
  await submit();
  await flush();
  expect(save).toHaveBeenCalledTimes(2);
});

it('완료 폐기는 진행 중 편집을 보존하며 대상 전환 뒤 늦은 폐기는 적용하지 않는다', async () => {
  const pending = deferred<DiscardSaveAttempt>();
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  function DiscardScreen({ id }: { id: number }) {
    editor = useSaveForm({ schema, source: { id, values: original.values }, save: async () => undefined, onSaved: () => pending.promise });
    return <button onClick={() => void editor.submit()}>save</button>;
  }
  const view = render(<DiscardScreen id={1} />);
  await act(async () => { void editor.submit(); });
  await flush();
  await act(async () => editor.form.setFieldValue('name', 'during completion'));
  await act(async () => pending.resolve(new DiscardSaveAttempt(new Error('discarded'))));
  expect(editor.form.state.values.name).toBe('during completion');
  expect(editor.baseline).toEqual(original.values);
  // 같은 완료 경로에서 대상이 바뀐 뒤 늦게 도착한 결과는 적용되지 않는다.
  const late = deferred<DiscardSaveAttempt>();
  view.unmount();
  function LateScreen({ id }: { id: number }) {
    editor = useSaveForm({ schema, source: { id, values: original.values }, save: async () => undefined, onSaved: () => late.promise });
    return <button onClick={() => void editor.submit()}>save</button>;
  }
  const next = render(<LateScreen id={1} />);
  await act(async () => { void editor.submit(); });
  await flush();
  next.rerender(<LateScreen id={2} />);
  await act(async () => late.resolve(new DiscardSaveAttempt(new Error('old attempt'))));
  expect(editor.completionFailure).toBeUndefined();
  expect(editor.stage.kind).toBe('idle');
});

it('S20b 완료 처리(onSaved) 재시도는 저장 함수가 돌려준 같은 결과 객체(Object.is)를 다시 받는다', async () => {
  const returned = { id: 'new-7' };
  const save = vi.fn(async () => returned);
  let fail = true;
  const onSaved = vi.fn((_result: typeof returned) => {
    if (fail) throw new Error('navigation failed');
  });
  let editor!: ReturnType<typeof useSaveForm<Values, Output, typeof returned>>;
  function CompletionScreen() {
    editor = useSaveForm({ schema, source: original, save, onSaved });
    return <button onClick={() => void editor.submit()}>save</button>;
  }
  render(<CompletionScreen />);
  await submit();
  await flush();
  fail = false;
  await act(async () => editor.complete());
  expect(save).toHaveBeenCalledTimes(1);
  expect(onSaved).toHaveBeenCalledTimes(2);
  expect(onSaved.mock.calls[0]![0]).toBe(returned);
  expect(Object.is(onSaved.mock.calls[1]![0], onSaved.mock.calls[0]![0])).toBe(true);
});

it('S21 acknowledge면 저장 뒤 saved에서 멈추고, complete()를 두 번 불러도 onSaved는 한 번이다', async () => {
  const onSaved = vi.fn(() => new Promise<void>(() => undefined));
  let editor!: SaveFormEditor<Values>;
  function AckScreen() {
    editor = useSaveForm({ schema, source: original, save: async () => undefined, onSaved, acknowledge: true });
    return <button onClick={() => void editor.submit()}>save</button>;
  }
  render(<AckScreen />);
  await submit();
  await flush();
  expect(onSaved).not.toHaveBeenCalled();
  expect(editor.stage).toEqual({ kind: 'saved', completing: false });
  await act(async () => {
    void editor.complete();
    void editor.complete();
  });
  expect(onSaved).toHaveBeenCalledTimes(1);
});

it('S22 서버 필드 오류가 모두 칸에 붙으면 폼 수준 실패는 없고, 붙지 못한 오류나 필드와 무관한 실패는 폼 수준에 남는다', async () => {
  let failure: RequestFailure = new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'name', code: 'Size' }] });
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  function FieldScreen() {
    editor = useSaveForm({
      schema,
      source: original,
      save: async () => {
        throw failure;
      },
      fieldError: (error) => (error.field === 'name' ? { field: 'name', message: 'too long' } : undefined),
    });
    return (
      <>
        <editor.form.Field name="name">{(field) => <input aria-label="name" value={field.state.value} readOnly />}</editor.form.Field>
        <button onClick={() => void editor.submit()}>save</button>
      </>
    );
  }
  render(<FieldScreen />);
  await submit();
  await flush();
  expect(editor.failure).toBe(failure);
  expect(editor.formFailure).toBeUndefined();
  failure = new RequestFailure({ kind: 'validation', status: 400, fieldErrors: [{ field: 'unknown', code: 'Size' }] });
  await submit();
  await flush();
  expect(editor.formFailure).toBe(failure);
  failure = new RequestFailure({ kind: 'server-error', status: 500 });
  await submit();
  await flush();
  expect(editor.formFailure).toBe(failure);
});

it('S23 save가 던진 화면 절차 거절(FormRejection)은 서버 필드 오류와 같은 길: 제출 값 그대로인 칸에만 붙고 화면 순서 첫 오류 칸에 포커스한다', async () => {
  const pending = deferred<undefined>();
  render(<Screen schema={schema} source={original} save={() => pending.promise} />);
  type('name', 'B');
  type('email', 'b@x');
  await submit();
  // 화면 절차(사전 조회 등)가 끝나기 전에 이름을 고쳤다. 이름 거절은 지금 값과 맞지 않아 칸에 붙지 않는다.
  type('name', 'C');
  await act(async () =>
    pending.reject(
      new FormRejection([
        { field: 'name', message: '이미 있는 이름' },
        { field: 'email', message: '쓸 수 없는 메일' },
      ]),
    ),
  );
  await flush();
  expect(screen.getByTestId('name-error').textContent).toBe('');
  expect(screen.getByTestId('email-error').textContent).toBe('쓸 수 없는 메일');
  expect(document.activeElement).toBe(screen.getByLabelText('email'));
  expect(state()).toMatchObject({ stage: 'idle', failure: 'save rejected before request', unattached: [] });
});

it('S24 FormRejection의 폼 수준 실패: 칸이 모두 붙고 root가 없으면 없음, root가 있거나 붙지 못한 칸이 있으면 남음, 칸·root 모두 없으면 조용한 중단', async () => {
  let rejection = new FormRejection([{ field: 'name', message: '거절' }]);
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  function FieldScreen() {
    editor = useSaveForm({
      schema,
      source: original,
      save: async () => {
        throw rejection;
      },
    });
    return (
      <>
        <editor.form.Field name="name">{(field) => <input aria-label="name" value={field.state.value} readOnly />}</editor.form.Field>
        <button onClick={() => void editor.submit()}>save</button>
      </>
    );
  }
  render(<FieldScreen />);
  await submit();
  await flush();
  expect(editor.failure).toBe(rejection);
  expect(editor.formFailure).toBeUndefined();
  rejection = new FormRejection([{ field: 'name', message: '거절' }], '공연장을 불러오지 못했습니다');
  await submit();
  await flush();
  expect(editor.formFailure).toBe(rejection);
  rejection = new FormRejection([{ field: 'email', message: '화면에 없는 칸' }]);
  await submit();
  await flush();
  expect(editor.formFailure).toBe(rejection);
  rejection = new FormRejection();
  await submit();
  await flush();
  expect(editor.failure).toBe(rejection);
  expect(editor.formFailure).toBeUndefined();
});


it.each(['unmount', 'record'] as const)('완료 콜백이 이미 시작했어도 %s 뒤의 효과는 현재 시도에서 제외한다', async (leave) => {
  const later = deferred<void>(); const apply = vi.fn();
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  let started = false;
  function CurrentScreen({ id }: { id: number }) {
    editor = useSaveForm({ schema, source: { id, values: original.values }, save: async () => undefined,
      onSaved: async (_result, step) => {
        started = true;
        expect(step.isCurrent()).toBe(true);
        await later.promise;
        if (step.isCurrent()) apply();
      },
    });
    return null;
  }
  const view = render(<CurrentScreen id={1} />);
  let pending!: Promise<void>;
  await act(async () => { pending = editor.submit(); });
  expect(started).toBe(true);
  if (leave === 'unmount') view.unmount();
  else view.rerender(<CurrentScreen id={2} />);
  await act(async () => { later.resolve(); await pending; });
  expect(apply).not.toHaveBeenCalled();
});

it('완료 재시도는 새 유효성을 주고 이전 완료 도구를 다시 유효하게 만들지 않는다', async () => {
  const steps: { isCurrent: () => boolean }[] = [];
  let editor!: ReturnType<typeof useSaveForm<Values, Output>>;
  const save = vi.fn(async () => undefined);
  const view = renderHookForCompletion();
  function renderHookForCompletion() {
    function CurrentScreen() {
      editor = useSaveForm({ schema, source: original, save,
        onSaved: (_result, step) => { steps.push(step); if (steps.length === 1) throw new Error('retry'); },
      });
      return null;
    }
    return render(<CurrentScreen />);
  }
  await act(async () => editor.submit());
  expect(steps[0].isCurrent()).toBe(false);
  await act(async () => editor.complete());
  expect(save).toHaveBeenCalledTimes(1);
  expect(steps).toHaveLength(2);
  expect(steps.every(step => !step.isCurrent())).toBe(true);
  view.unmount();
});


it.each(['record', 'pristine-source'] as const)('%s 초기화는 값·기본값·기준선을 함께 바꾸고 React 강제 갱신 경고를 내지 않는다', async (change) => {
  const errors = vi.spyOn(console, 'error');
  try {
    const props = { schema, save: async () => undefined };
    const view = renderHook(({ source }) => useSaveForm({ ...props, source }), { initialProps: { source: original } });
    if (change === 'record') await act(async () => view.result.current.form.setFieldValue('name', 'edited'));
    const next = { id: change === 'record' ? 2 : original.id, values: { name: 'new source', email: 'new@x' } };
    view.rerender({ source: next });
    expect(view.result.current.form.state.values).toEqual(next.values);
    expect(view.result.current.baseline).toEqual(next.values);
    expect(view.result.current.isDirty).toBe(false);
    view.rerender({ source: { ...next } });
    await act(async () => view.result.current.form.setFieldValue('name', 'after reset'));
    await act(async () => view.result.current.form.reset());
    expect(view.result.current.form.state.values).toEqual(next.values);
    expect(errors.mock.calls.flat().some(message => /flushSync.*lifecycle/.test(String(message)))).toBe(false);
  } finally { errors.mockRestore(); }
});

it('저장 결과로 바꾼 기본값은 부모 재렌더·reset 뒤에도 이전 원본으로 되돌아가지 않는다', async () => {
  const saved = { name: 'normalized', email: 'saved@x' };
  const view = renderHook(() => useSaveForm({ schema, source: original, save: async () => ({ saved }) }));
  await act(async () => view.result.current.submit());
  expect(view.result.current.form.state.values).toEqual(saved);
  view.rerender();
  await act(async () => view.result.current.form.setFieldValue('name', 'after save'));
  await act(async () => view.result.current.form.reset());
  expect(view.result.current.form.state.values).toEqual(saved);
  expect(view.result.current.baseline).toEqual(saved);
  expect(view.result.current.isDirty).toBe(false);
});

// @vitest-environment jsdom
// 파일 책임: 확인창 실패 뒤 실행 버튼(다시 시도·완료 다시 시도·[닫기]만)을 키트가 계산하고 registry 확인창이 그리는지 검사한다.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConfirmationDialog, DialogDefaults, defaultDialogLabels } from '../../ui-registry/src/dialog';
import { confirmationAfterFailure, useConfirmationState } from '../src/confirmation';

afterEach(cleanup);

const refused = new Error('refused');
const network = new Error('network');

/** 실패 목록을 차례로 던지는 확인 하나. completionFails면 요청은 성공하고 후속 처리(이동)만 실패한다. */
function Screen({ failures = [], completionFails = false }: { readonly failures?: unknown[]; readonly completionFails?: boolean }) {
  const confirmation = useConfirmationState<number, unknown>({
    run: async () => {
      const next = failures.shift();
      if (next !== undefined) throw next;
      return 'done';
    },
    onSuccess: completionFails
      ? async () => {
          throw new Error('navigation');
        }
      : undefined,
    onError: (failure) => ({ kind: 'show', failure }),
  });
  return (
    <>
      <button type="button" onClick={() => confirmation.request(1)}>
        open
      </button>
      <ConfirmationDialog confirmation={confirmation} title="삭제" renderFailure={(failure) => String((failure as Error).message)}>
        <p>본문</p>
      </ConfirmationDialog>
    </>
  );
}

const withApp = (node: ReactNode, canSendAgain?: (failure: unknown) => boolean) => (
  <DialogDefaults labels={defaultDialogLabels} confirmation={canSendAgain === undefined ? {} : { canSendAgain }}>
    {node}
  </DialogDefaults>
);

async function openAndConfirm() {
  fireEvent.click(screen.getByText('open'));
  const dialog = screen.getByRole('alertdialog');
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: '확인' }));
  });
  return dialog;
}

it('앱 판정이 거절한 요청 실패는 실행 버튼을 빼고 [닫기]만 남기고 초점을 [닫기]에 둔다', async () => {
  render(withApp(<Screen failures={[refused]} />, (failure) => failure !== refused));
  const dialog = await openAndConfirm();
  await within(dialog).findByText('refused');
  const close = within(dialog).getByRole('button', { name: '닫기' });
  expect(within(dialog).getAllByRole('button')).toEqual([close]);
  await waitFor(() => expect(document.activeElement).toBe(close));
  fireEvent.click(close);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});

it('앱 판정이 허용한 요청 실패는 실행 버튼을 남겨 같은 요청을 다시 보낸다', async () => {
  render(withApp(<Screen failures={[network]} />, (failure) => failure !== refused));
  const dialog = await openAndConfirm();
  await within(dialog).findByText('network');
  expect(within(dialog).getByRole('button', { name: '취소' })).toBeTruthy();
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: '확인' }));
  });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});

it('판정을 선언하지 않은 앱은 지금처럼 늘 다시 시도할 수 있다', async () => {
  render(withApp(<Screen failures={[refused]} />));
  const dialog = await openAndConfirm();
  await within(dialog).findByText('refused');
  expect(within(dialog).getByRole('button', { name: '확인' })).toBeTruthy();
  expect(within(dialog).getByRole('button', { name: '취소' })).toBeTruthy();
});

it('요청은 성공하고 완료 처리만 실패하면 판정이 거절해도 완료 처리를 다시 시도한다', async () => {
  const never = vi.fn(() => false);
  render(withApp(<Screen completionFails />, never));
  const dialog = await openAndConfirm();
  await within(dialog).findByText('navigation');
  expect(within(dialog).getByRole('button', { name: '확인' })).toBeTruthy();
  expect(never).not.toHaveBeenCalled();
});

it('키트 수명 밖에서 만든 상태(요청 실패를 담지 않은 open 상태)도 판정이 없으면 retry다', () => {
  expect(confirmationAfterFailure({ kind: 'open', values: 1, pending: false, failure: 'x' })).toBe('retry');
  expect(confirmationAfterFailure({ kind: 'closed' }, () => false)).toBeUndefined();
});

it('confirmationAfterFailure는 실패가 없으면 undefined, 완료 단계 실패는 retry-completion, 요청 실패는 판정에 따라 retry·close다', async () => {
  let fail: unknown = refused;
  let completionFails = false;
  const { result } = renderHook(() =>
    useConfirmationState<number, unknown>({
      run: async () => {
        if (fail !== undefined) throw fail;
        return 'done';
      },
      onSuccess: async () => {
        if (completionFails) throw new Error('navigation');
      },
      onError: (failure) => ({ kind: 'show', failure }),
    })
  );
  act(() => result.current.request(1));
  expect(confirmationAfterFailure(result.current.state, () => false)).toBeUndefined();
  await act(async () => {
    await result.current.confirm();
  });
  // 판정은 요청이 던진 실패 그대로 받는다.
  const judge = vi.fn((failure: unknown) => failure !== refused);
  expect(confirmationAfterFailure(result.current.state, judge)).toBe('close');
  expect(judge).toHaveBeenCalledWith(refused);
  expect(confirmationAfterFailure(result.current.state)).toBe('retry');
  fail = network;
  await act(async () => {
    await result.current.confirm();
  });
  expect(confirmationAfterFailure(result.current.state, judge)).toBe('retry');
  fail = undefined;
  completionFails = true;
  await act(async () => {
    await result.current.confirm();
  });
  expect(confirmationAfterFailure(result.current.state, () => false)).toBe('retry-completion');
});

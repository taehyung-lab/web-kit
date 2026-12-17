// 파일 책임: choice 복사본의 공통 적합성 기준과 단언을 소유한다.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it as baseIt, vi } from 'vitest';
import type * as Contract0 from '../contracts/ui/choice';
import { conformanceTitle, type ConformanceTarget } from '../target.mjs';
type ChoiceProps = Contract0.ChoiceProps;
type ChoiceValue = Contract0.ChoiceValue;
/** 소비처가 넘긴 실제 복사본으로 choice 보장 전체를 등록한다. */
export function checkChoiceConformance({ Choice }: { Choice: typeof Contract0.Choice }, target: ConformanceTarget) {
  const it = baseIt;
  const title = (id: string, label: string) => conformanceTitle(id, target, label);
// @vitest-environment jsdom
// 파일 책임: 공용 선택 칸의 leaf 저장·삼상태·모양 교체와 늦은 서버 응답 보호를 관찰한다.
const nodes = [
  {
    label: '전체',
    children: [
      {
        label: '그룹',
        children: [
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ],
      },
      { value: 'c', label: 'Gamma' },
    ],
  },
];
afterEach(cleanup);
/** 값은 화면에 출력하여 UI 입력의 결과만 관찰한다. */
function Harness(props: Partial<ChoiceProps>) {
  const [value, setValue] = useState<ChoiceValue>(props.value ?? (props.multiple ? [] : undefined));
  return (
    <>
      <Choice label="선택" nodes={nodes} appearance="vertical" {...props} value={value} onValueChange={setValue} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}
it(title('G026', '가지의 일부/전체/없음을 구분하고 leaf ID만 저장한다'), () => {
  render(<Harness multiple />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Alpha' }));
  expect(screen.getByRole('checkbox', { name: '그룹' }).getAttribute('aria-checked')).toBe('mixed');
  expect(screen.getByRole('checkbox', { name: '전체' }).getAttribute('aria-checked')).toBe('mixed');
  fireEvent.click(screen.getByRole('checkbox', { name: '그룹' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","b"]');
  expect(screen.getByRole('checkbox', { name: '그룹' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('checkbox', { name: '전체' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","b","c"]');
  fireEvent.click(screen.getByRole('checkbox', { name: '전체' }));
  expect(screen.getByTestId('value').textContent).toBe('[]');
});
it(title('choice-label-click', '여러 고르기는 항목·가지 글자를 눌러도 체크가 바뀌고, 검색 상자의 그룹 제목도 글자를 눌러 그룹을 켜며 이름을 한 번만 읽는다'), async () => {
  const view = render(<Harness multiple />);
  fireEvent.click(screen.getByText('Gamma'));
  expect(screen.getByTestId('value').textContent).toBe('["c"]');
  fireEvent.click(screen.getByText('그룹'));
  expect(screen.getByTestId('value').textContent).toBe('["a","b","c"]');
  view.unmount();
  render(<Harness appearance="search" multiple />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  const group = await screen.findByRole('checkbox', { name: '그룹' });
  const text = within(group.closest('label') as HTMLElement).getByText('그룹');
  expect(text.closest('[aria-hidden="true"]')).not.toBeNull();
  fireEvent.click(text);
  expect(screen.getByTestId('value').textContent).toBe('["a","b"]');
});
it(title('G033', '검색 상자도 그룹 제목과 그룹 체크를 보이고 그룹 체크가 그 그룹의 leaf만 켜고 끈다'), async () => {
  render(<Harness appearance="search" multiple />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  const group = await screen.findByRole('checkbox', { name: '그룹' });
  expect(group.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(group);
  expect(screen.getByTestId('value').textContent).toBe('["a","b"]');
  expect(screen.getByRole('checkbox', { name: '그룹' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('option', { name: 'Beta' }));
  expect(screen.getByTestId('value').textContent).toBe('["a"]');
  expect(screen.getByRole('checkbox', { name: '그룹' }).getAttribute('aria-checked')).toBe('mixed');
  fireEvent.click(screen.getByRole('checkbox', { name: '그룹' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","b"]');
  fireEvent.click(screen.getByRole('checkbox', { name: '그룹' }));
  expect(screen.getByTestId('value').textContent).toBe('[]');
});
it(title('G033', '검색 상자의 가지 체크는 중첩된 하위 가지의 leaf까지 모두 켜고 끈다'), async () => {
  render(<Harness appearance="search" multiple />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  // 전체 아래 그룹(a, b)과 직접 leaf c: 전체 체크는 셋 모두다.
  fireEvent.click(await screen.findByRole('checkbox', { name: '전체' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","b","c"]');
  fireEvent.click(screen.getByRole('option', { name: 'Gamma' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","b"]');
  expect(screen.getByRole('checkbox', { name: '전체' }).getAttribute('aria-checked')).toBe('mixed');
  expect(screen.getByRole('checkbox', { name: '그룹' }).getAttribute('aria-checked')).toBe('true');
});
it(title('G033', '직접 leaf가 없는 가지도 제목과 체크가 사라지지 않는다'), async () => {
  render(<Harness appearance="search" multiple nodes={[{ label: '상위', children: [{ label: '하위', children: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] }] }]} />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: '상위' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","b"]');
});
it(title('G034', '서버 검색 결과의 그룹 체크는 그 결과의 leaf만 바꾸고 이미 고른 다른 값은 보존한다'), async () => {
  render(<Harness appearance="search" multiple value={['a', 'x']} debounceMs={1} nodes={[{ value: 'a', label: 'Alpha' }]} search={async () => [{ label: '그룹', children: [{ value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' }] }]} />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  const group = await screen.findByRole('checkbox', { name: '그룹' });
  fireEvent.click(group);
  expect(screen.getByTestId('value').textContent).toBe('["a","x","b","c"]');
  fireEvent.click(screen.getByRole('checkbox', { name: '그룹' }));
  expect(screen.getByTestId('value').textContent).toBe('["a","x"]');
});
it(title('G027', '단일 선택에서 가지는 저장할 수 없고 모양을 바꿔도 값은 유지된다'), () => {
  const view = render(<Harness />);
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  fireEvent.click(screen.getByRole('radio', { name: 'Beta' }));
  expect(screen.getByTestId('value').textContent).toBe('"b"');
  view.rerender(<Harness appearance="dropdown" />);
  expect(screen.getByRole('button', { name: '선택' }).textContent).toBe('Beta');
  expect(screen.getByTestId('value').textContent).toBe('"b"');
});
it(title('G028', '서버 검색은 입력 정지를 기다리고 늦은 이전 결과로 현재 결과를 덮지 않는다'), async () => {
  const pending = new Map<string, (nodes: ChoiceProps['nodes']) => void>();
  const search = vi.fn((text: string) => new Promise<ChoiceProps['nodes']>((resolve) => pending.set(text, resolve)));
  render(<Harness appearance="search" search={search} debounceMs={20} />);
  const input = screen.getByRole('combobox');
  fireEvent.focus(input);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  fireEvent.change(input, { target: { value: 'a' } });
  fireEvent.change(input, { target: { value: 'ab' } });
  await waitFor(() => expect(pending.has('ab')).toBe(true));
  expect(search.mock.calls.some(([text]) => text === 'a')).toBe(false);
  fireEvent.change(input, { target: { value: 'abc' } });
  await waitFor(() => expect(pending.has('abc')).toBe(true));
  await act(async () => pending.get('abc')!([{ value: 'new', label: 'New result' }]));
  await act(async () => pending.get('ab')!([{ value: 'old', label: 'Old result' }]));
  expect(screen.queryByText('Old result')).toBeNull();
  expect(screen.getByText('New result')).toBeTruthy();
});

it(title('G029', '검색 팝업이 열린 뒤 비활성화해도 선택 값이 바뀌지 않는다'), async () => {
  const view = render(<Harness appearance="search" />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  await screen.findByRole('option', { name: 'Alpha' });
  view.rerender(<Harness appearance="search" disabled />);
  const option = screen.queryByRole('option', { name: 'Alpha' });
  if (option !== null) fireEvent.click(option);
  expect(screen.getByTestId('value').textContent).toBe('');
});
it(title('choice-escape-keeps', '검색 상자는 목록이 닫힌 채 Esc를 눌러도 고른 값을 지우지 않는다(지우는 길은 지우기 버튼·입력 비우기)'), async () => {
  for (const multiple of [false, true]) {
    const view = render(<Harness appearance="search" multiple={multiple} clearLabel={multiple ? undefined : '지우기'} />);
    fireEvent.click(screen.getByRole('button', { name: '선택' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Alpha' }));
    const picked = multiple ? '["a"]' : '"a"';
    expect(screen.getByTestId('value').textContent).toBe(picked);
    const input = screen.getByRole('combobox');
    // 목록이 열려 있으면 Esc는 목록만 닫는다. 닫힌 뒤의 Esc도 값을 그대로 둔다.
    if (input.getAttribute('aria-expanded') === 'true') fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(input.getAttribute('aria-expanded')).not.toBe('true'));
    const outside = vi.fn((event: KeyboardEvent) => event.key);
    document.addEventListener('keydown', outside);
    fireEvent.keyDown(input, { key: 'Escape' });
    document.removeEventListener('keydown', outside);
    expect(screen.getByTestId('value').textContent).toBe(picked);
    // 값은 지키되 Esc는 위로 전해져 대화창 닫기 같은 바깥 동작은 남는다.
    expect(outside.mock.results.map((result) => result.value)).toContain('Escape');
    view.unmount();
  }
});
it(title('G030', '단일 선택의 radio는 id 생략 시에도 같은 칸끼리만 묶인다'), () => {
  render(
    <>
      <Harness />
      <Harness />
    </>,
  );
  // 칸마다 radio 묶음이 하나씩이고, 한 칸에서 고른 값이 다른 칸의 선택을 끄지 않는다.
  const groups = screen.getAllByRole('radiogroup');
  expect(groups).toHaveLength(2);
  const [first, second] = groups.map((group) => within(group).getAllByRole('radio'));
  expect(first).toHaveLength(3);
  expect(second).toHaveLength(3);
  fireEvent.click(within(groups[0]!).getByRole('radio', { name: 'Beta' }));
  fireEvent.click(within(groups[1]!).getByRole('radio', { name: 'Alpha' }));
  expect(within(groups[0]!).getByRole('radio', { name: 'Beta' }).getAttribute('aria-checked')).toBe('true');
  expect(within(groups[1]!).getByRole('radio', { name: 'Alpha' }).getAttribute('aria-checked')).toBe('true');
  expect(screen.getAllByTestId('value').map((output) => output.textContent)).toEqual(['"b"', '"a"']);
});

it(title('G031', '함수 객체만 바뀌는 렌더는 진행 요청을 보존하고 검색 맥락 변경만 취소한다'), async () => {
  const pending: { signal: AbortSignal; resolve: (nodes: ChoiceProps['nodes']) => void }[] = [];
  const search = (_text: string, signal: AbortSignal) => new Promise<ChoiceProps['nodes']>((resolve) => pending.push({ signal, resolve }));
  const view = render(<Harness appearance="search" search={(text, signal) => search(text, signal)} searchKey={['A']} debounceMs={1} />);
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  await waitFor(() => expect(pending).toHaveLength(1));
  view.rerender(<Harness appearance="search" search={(text, signal) => search(text, signal)} searchKey={['A']} debounceMs={1} />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(pending).toHaveLength(1);
  expect(pending[0]!.signal.aborted).toBe(false);
  view.rerender(<Harness appearance="search" search={(text, signal) => search(text, signal)} searchKey={['B']} debounceMs={1} />);
  await waitFor(() => expect(pending).toHaveLength(2));
  expect(pending[0]!.signal.aborted).toBe(true);
  await act(async () => pending[1]!.resolve([{ value: 'new', label: 'Current' }]));
  await act(async () => pending[0]!.resolve([{ value: 'old', label: 'Previous' }]));
  expect(screen.getByText('Current')).toBeTruthy();
  expect(screen.queryByText('Previous')).toBeNull();
});
it(title('choice-summary-label', '목록은 leaf의 label을, 닫힌 칸 요약과 선택 칩은 summaryLabel(없으면 label)을 보인다'), async () => {
  // 가지 제목 아래에서는 이름만으로 충분하지만, 닫힌 칸에서는 어느 가지인지 함께 보여야 하는 선택지.
  const grouped = [
    { label: '시즌', children: [{ value: 'a', label: '주말권', summaryLabel: '[시즌] 주말권' }] },
    { label: '종일', children: [{ value: 'b', label: '주말권', summaryLabel: '[종일] 주말권' }] },
    { value: 'c', label: 'Gamma' },
  ];
  const dropdown = render(<Harness appearance="dropdown" multiple nodes={grouped} value={['a', 'b', 'c']} />);
  expect(screen.getByRole('button', { name: '선택' }).textContent).toBe('[시즌] 주말권, [종일] 주말권, Gamma');
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  // 펼친 목록은 가지 제목 아래 label만 보인다.
  expect(await screen.findAllByRole('checkbox', { name: '주말권' })).toHaveLength(2);
  expect(screen.queryByRole('checkbox', { name: '[시즌] 주말권' })).toBeNull();
  dropdown.unmount();
  render(<Harness appearance="search" multiple nodes={grouped} value={['a']} />);
  // 검색 모양은 고른 값을 칸 옆 글자·칸 안 꼬리표 등으로 보일 수 있어, 배치와 무관한 낭독 영역(aria-live)을 본다.
  const announced = Array.from(document.querySelectorAll('[aria-live]')).map((node) => node.textContent ?? '').join(' ');
  expect(announced).toContain('[시즌] 주말권');
  fireEvent.click(screen.getByRole('button', { name: '선택' }));
  expect(await screen.findAllByRole('option', { name: '주말권' })).toHaveLength(2);
});
it(title('G032', '해제 이름을 명시한 단일 칸은 다른 값에 손대지 않고 비울 수 있다'), () => {
  render(<Harness clearLabel="전체 분류" />);
  fireEvent.click(screen.getByRole('radio', { name: 'Beta' }));
  fireEvent.click(screen.getByRole('button', { name: '전체 분류' }));
  expect(screen.getByTestId('value').textContent).toBe('');
});
}

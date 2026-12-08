// @vitest-environment jsdom
// 파일 책임: registry 원본을 패키지 공통 적합성 검사에 연결한다.
import { Choice } from '../../ui-registry/src/choice';
import { checkChoiceConformance } from '../src/testing/unit/choice';
checkChoiceConformance({ Choice }, { registryVersion: 'source', registryCommit: 'source' });

import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useChoiceBinding } from '../src/choice-binding';
import { listChoiceValue } from '../src/list/list-binding';

it('다중 선택 요약: 폼은 모두 골라도 이름을 잇고, 목록 필터의 제한 없음(unrestricted)만 allLabel을 보인다', () => {
  const nodes = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
  const base = { nodes, multiple: true, label: '분류', allLabel: '전체', onValueChange: () => undefined };
  expect(renderHook(() => useChoiceBinding({ ...base, value: ['a', 'b'] })).result.current.summary).toBe('Alpha, Beta');
  expect(renderHook(() => useChoiceBinding({ ...base, value: ['a', 'b'], unrestricted: true })).result.current.summary).toBe('전체');
  // allLabel이 없으면 지금처럼 이름을 잇는다.
  expect(renderHook(() => useChoiceBinding({ ...base, allLabel: undefined, value: ['a', 'b'], unrestricted: true })).result.current.summary).toBe('Alpha, Beta');
  // 목록 규칙: 비어 있는 다중 필터만 제한 없음이다. 일부 선택·단일·필수·서버 검색은 아니다.
  expect(listChoiceValue(nodes, { multiple: true }).unrestricted([])).toBe(true);
  expect(listChoiceValue(nodes, { multiple: true }).unrestricted(['a'])).toBe(false);
  expect(listChoiceValue(nodes, { multiple: true, required: true }).unrestricted([])).toBe(false);
  expect(listChoiceValue(nodes, { multiple: true, search: () => undefined }).unrestricted([])).toBe(false);
  expect(listChoiceValue(nodes, {}).unrestricted(undefined)).toBe(false);
});

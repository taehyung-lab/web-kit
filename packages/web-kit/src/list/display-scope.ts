// 파일 책임: "목록을 이미 한 번 보여 줬다"는 표시 이력이 이어지는 범위. 검색 조건·결과·선택은 맡지 않는다.
import { createContext, createElement, useContext, useRef, type ReactNode, type RefObject } from 'react';

type DisplayRecord = RefObject<object | undefined>;

const DisplayRecordContext = createContext<DisplayRecord | undefined>(undefined);

/**
 * 탭처럼 유지되는 틀 아래에서 검색을 새로 여는 목록으로 바뀌는 자리를 감싼다.
 * 이 범위의 목록 하나가 처음 표시를 마치면 다음 목록은 화면 진입이 아니므로 화면 전체를 덮지 않고 결과 자리에서만 기다린다.
 */
export function ListDisplayScope({ children }: { readonly children: ReactNode }) {
  const displayed = useRef<object | undefined>(undefined);
  return createElement(DisplayRecordContext.Provider, { value: displayed }, children);
}

/** 이 검색이 쓸 표시 이력. 범위 밖의 검색은 자기 이력을 쓴다. */
export function useDisplayRecord(): DisplayRecord {
  const own = useRef<object | undefined>(undefined);
  return useContext(DisplayRecordContext) ?? own;
}

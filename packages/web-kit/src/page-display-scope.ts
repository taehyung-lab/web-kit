// 파일 책임: "이 자리의 본문을 이미 한 번 보여 줬다"는 표시 이력이 이어지는 범위. 목록·단건이 화면 전체 진행 덮개를 띄울지 이것으로 정한다.
import { createContext, createElement, useContext, useRef, type ReactNode, type RefObject } from 'react';

type DisplayRecord = RefObject<object | undefined>;

const DisplayRecordContext = createContext<DisplayRecord | undefined>(undefined);

/**
 * "이 자리의 본문을 이미 한 번 보여 줬다"는 표시 이력이 이어지는 범위. 탭처럼 유지되는 틀 아래에서 본문(목록·단건)이 바뀌는 자리를 감싼다.
 * 이 범위의 본문 하나가 처음 표시를 마치면 다음 본문은 화면 진입이 아니므로 화면 전체를 덮지 않고 그 자리에서만 기다린다.
 * 검색 조건·결과·선택은 맡지 않는다.
 */
export function PageDisplayScope({ children }: { readonly children: ReactNode }) {
  const displayed = useRef<object | undefined>(undefined);
  return createElement(DisplayRecordContext.Provider, { value: displayed }, children);
}

/** 이 본문이 놓인 표시 범위의 이력. 범위 밖이면 undefined다. 키트의 목록·단건만 읽는다(공개하지 않는다). */
export function useDisplayRecord(): DisplayRecord | undefined {
  return useContext(DisplayRecordContext);
}

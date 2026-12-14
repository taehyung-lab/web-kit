// 파일 책임: 적합성 검사에 주입하는 UI의 구조 타입 계약이며 런타임 구현은 포함하지 않는다.
/** 회전 표시 하나. 문구는 부르는 쪽이 둔다(낭독기에는 숨김). */
export declare function Spinner({ large }: {
    readonly large?: boolean;
}): import("react").JSX.Element;
/** 진행 중 표시 단독 부품. 버튼 동작은 ButtonProgress를 쓴다. label은 화면 낭독기에만 읽히는 문구다. */
export declare function Pending({ label }: {
    readonly label: string;
}): import("react").JSX.Element;
/** 진행 중인 버튼 안의 표시: 글자 앞 스피너만. 낭독용 문구·상태 영역은 프로젝트가 정한다. */
export declare function ButtonProgress({ pending, children }: {
    readonly pending: boolean;
    readonly children: import("react").ReactNode;
}): import("react").JSX.Element;

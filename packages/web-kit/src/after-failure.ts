// 파일 책임: 확인창·일괄 작업 확인창이 실패 뒤 둘 실행 버튼의 이름과 요청 실패 판정을 한 곳에 둔다.
/**
 * 요청이 이 실패로 끝났을 때 같은 요청을 다시 보내도 되는가. 앱이 한 곳(registry `DialogDefaults confirmation.canSendAgain`)에서
 * 선언하고, 확인창과 목록 일괄 작업 확인창이 같은 판정을 쓴다. 받는 값은 요청이 던진 실패 그대로다. 선언하지 않으면 늘 다시 보낼 수 있다.
 * 화면을 그리는 중에 불리므로 순수하고 예외를 던지지 않아야 한다.
 */
export type CanSendAgain = (failure: unknown) => boolean;

/**
 * 실패 뒤 확인창이 둘 실행 버튼. 이 순서로 정한다.
 * - reload: 반영 여부를 모르는 일괄 쓰기 실패. [목록 다시 조회]만 실행할 수 있다(재조회 성공 전 같은 일괄 변경을 다시 보내지 않는다).
 * - retry-completion: 요청은 성공했고 완료 처리(이동 등)만 실패했다. 완료 처리만 다시 한다(요청은 다시 보내지 않는다).
 * - retry: 같은 요청을 다시 보낼 수 있다(판정이 허용했거나 판정이 없다).
 * - close: 다시 보내도 같은 결과다. 실행 버튼을 빼고 [닫기]만 두고 초점을 [닫기]에 둔다.
 */
export type AfterFailure = "reload" | "retry-completion" | "retry" | "close";

/** 요청 실패 하나에 대한 retry·close 판정. 판정이 없으면 retry다. */
export function requestAfterFailure(
  failure: unknown,
  canSendAgain?: CanSendAgain,
): "retry" | "close" {
  return canSendAgain === undefined || canSendAgain(failure)
    ? "retry"
    : "close";
}

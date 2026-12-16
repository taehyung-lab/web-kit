// 파일 책임: 칸에 붙인 서버 필드 오류를 문구 없이 검증 코드로 담고, 앱의 formatError가 알아보게 한다.
import type { FieldError } from '../failure';

/** 판별 표시. 키트가 두 벌 로드돼도 같은 값으로 알아보도록 전역 Symbol을 쓴다. */
const BRAND = Symbol.for('@boosterlab/web-kit/ServerFieldError');

interface MarkedFieldError extends FieldError {
  readonly [BRAND]: true;
}

/** 칸 오류 자리(errorMap)에 둘 값. 문구는 화면에 그릴 때 formatError가 검증 코드로 고른다. */
export function markServerFieldError(error: FieldError): MarkedFieldError {
  return Object.freeze({ [BRAND]: true as const, field: error.field, code: error.code });
}

/**
 * 칸 오류 하나가 서버 필드 오류면 그 필드·검증 코드를, 아니면 undefined를 돌려준다.
 * 앱의 formatError에서 검증 코드별 문구를 고를 때 쓴다. 예: `serverFieldError(errors[0])?.code === 'NotBlank'`.
 */
export function serverFieldError(value: unknown): FieldError | undefined {
  if (typeof value !== 'object' || value === null || (value as { [BRAND]?: unknown })[BRAND] !== true) return undefined;
  const { field, code } = value as MarkedFieldError;
  return { field, code };
}

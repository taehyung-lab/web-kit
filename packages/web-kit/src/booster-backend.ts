// 파일 책임: BoosterLab 백엔드가 쓰는 공통 결과 코드(header.resultCode)의 이름·종류·세션 종료 행을 선택 부품으로 제공한다.
// 이 백엔드를 쓰는 프로젝트에서는 뜻이 같은 값이다. 세부 코드(data.code)와 번역 문구·화면 표시는 담지 않고 프로젝트가 정한다.
// 다른 서버를 쓰는 프로젝트는 이 입구를 import하지 않으며, 기본 응답 해석·결과 코드 표에는 아무 영향이 없다(결정 0011).
import type { ResultCodeRow } from './failure';

/** 결과 코드 이름 → 값. RequestFailure.code가 문자열이므로 값도 문자열이다. */
export const BOOSTER_RESULT = {
  INVALID_PARAMETER: '2000',
  LOGIN_FAILED: '2001',
  NOT_EXIST: '2100',
  ALREADY_EXIST: '2110',
  NOT_DELETED: '2210',
  NOT_UPDATED: '2220',
  OTP_VERIFICATION_FAILED: '4000',
  DUPLICATED_LOGIN: '4001',
  SESSION_EXPIRED: '4002',
  REFRESH_TOKEN_EXPIRED: '4003',
  PENDING_TOKEN_EXPIRED: '4004',
  ACCOUNT_LOCKED: '4100',
  CREDENTIALS_INVALID: '4101',
  PASSWORD_REUSED: '4102',
  PASSWORD_INVALID: '4103',
  VERIFICATION_EXPIRED: '4200',
  VERIFICATION_CODE_INVALID: '4201',
  SERVICE_PENDING: '4300',
  SERVICE_DENIED: '4301',
  EMAIL_SEND_FAILED: '5100',
} as const;

export type BoosterResultName = keyof typeof BOOSTER_RESULT;

const businessNames = [
  'INVALID_PARAMETER',
  'NOT_EXIST',
  'ALREADY_EXIST',
  'NOT_DELETED',
  'NOT_UPDATED',
  'PASSWORD_REUSED',
  'PASSWORD_INVALID',
  'SERVICE_PENDING',
  'SERVICE_DENIED',
  'EMAIL_SEND_FAILED',
] as const satisfies readonly BoosterResultName[];

/** HTTP 403으로도 오는 서비스 상태 코드. */
const alsoForbidden = [
  'SERVICE_PENDING',
  'SERVICE_DENIED',
] as const satisfies readonly BoosterResultName[];

/** 401로 오는 세션 종료 코드. 같은 값이 재발급 응답에서는 세션 끝을 뜻한다. */
const sessionEndNames = [
  'DUPLICATED_LOGIN',
  'SESSION_EXPIRED',
  'REFRESH_TOKEN_EXPIRED',
  'PENDING_TOKEN_EXPIRED',
] as const satisfies readonly BoosterResultName[];

/**
 * 공통 결과 코드의 결과 코드 표 행. 문구 키는 프로젝트가 이름으로 정한다(번역 문구는 키트에 두지 않는다).
 * - HTTP 200 업무 거절: 2000·2110·2210·2220·4102·4103·4300·4301·5100은 business, 2100은 not-found.
 * - 4300·4301은 HTTP 403으로도 온다.
 * - 4001~4004는 401의 세션 종료 사유이고, 현재 토큰의 HTTP 200·4001(중복 로그인)은 세션 종료다.
 */
export function boosterResultRows(
  messageKey: (name: BoosterResultName) => string
): readonly ResultCodeRow[] {
  return [
    ...sessionEndNames.map((name) => ({
      status: 401,
      code: BOOSTER_RESULT[name],
      messageKey: messageKey(name),
    })),
    {
      status: 200,
      code: BOOSTER_RESULT.DUPLICATED_LOGIN,
      messageKey: messageKey('DUPLICATED_LOGIN'),
      endsSession: true as const,
    },
    ...businessNames.map(
      (name): ResultCodeRow => ({
        status: 200,
        code: BOOSTER_RESULT[name],
        ...(name === 'NOT_EXIST' ? { kind: 'not-found' as const } : {}),
        messageKey: messageKey(name),
      })
    ),
    ...alsoForbidden.map((name) => ({
      status: 403,
      code: BOOSTER_RESULT[name],
      messageKey: messageKey(name),
    })),
  ];
}

/** 세션 재발급 응답에서 세션을 끝내는 결과 코드 → 종료 문구 키(`createSession`의 `reissueEnd.codes`). */
export function boosterReissueEndCodes(
  messageKey: (name: BoosterResultName) => string
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    sessionEndNames.map((name) => [BOOSTER_RESULT[name], messageKey(name)])
  );
}

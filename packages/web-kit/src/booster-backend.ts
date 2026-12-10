// 파일 책임: BoosterLab 백엔드를 쓰는 프로젝트의 실패 해석을 선택 부품으로 제공한다(결정 0011·0016).
//  - 공통 결과 코드(header.resultCode)의 이름·종류·세션 종료 행. 이 백엔드를 쓰는 프로젝트에서는 뜻이 같은 값이다.
//  - 세부 코드(data.code)를 읽는 자리와, 프로젝트가 넘긴 실패 상태 표로 상태·문구를 고르는 순서.
//    세부 코드의 값·뜻·번역 문구는 담지 않는다. 같은 값이어도 프로젝트마다 뜻이 다르다.
// 다른 서버를 쓰는 프로젝트는 이 입구를 import하지 않으며, 기본 응답 해석·결과 코드 표에는 아무 영향이 없다.
import { isRequestFailure, type ResultCodeRow } from './failure';

/** 결과 코드 이름 → 값. RequestFailure.code가 문자열이므로 값도 문자열이다. */
export const BOOSTER_RESULT = {
  INVALID_PARAMETER: '2000',
  NOT_EXIST: '2100',
  ALREADY_EXIST: '2110',
  NOT_DELETED: '2210',
  NOT_UPDATED: '2220',
  INVALID_TOKEN: '4000',
  DUPLICATED_LOGIN: '4001',
  TOKEN_EXPIRED: '4002',
  REFRESH_TOKEN_EXPIRED: '4003',
  SESSION_EXPIRED: '4004',
  LOCKED_USER: '4100',
  INCORRECT_PASSWORD: '4101',
  NOT_SAME_PASSWORD: '4102',
  NOT_MATCH_PASSWORD_RULE: '4103',
  EXPIRED_AUTH_CODE: '4200',
  INVALID_AUTH_CODE: '4201',
  SERVICE_ACCESS_PENDING: '4300',
  SERVICE_ACCESS_DENIED: '4301',
  FAILED_SEND_EMAIL: '5100',
} as const;

export type BoosterResultName = keyof typeof BOOSTER_RESULT;

const businessNames = [
  'INVALID_PARAMETER',
  'NOT_EXIST',
  'ALREADY_EXIST',
  'NOT_DELETED',
  'NOT_UPDATED',
  'NOT_SAME_PASSWORD',
  'NOT_MATCH_PASSWORD_RULE',
  'SERVICE_ACCESS_PENDING',
  'SERVICE_ACCESS_DENIED',
  'FAILED_SEND_EMAIL',
] as const satisfies readonly BoosterResultName[];

/** HTTP 403으로도 오는 서비스 상태 코드. */
const alsoForbidden = [
  'SERVICE_ACCESS_PENDING',
  'SERVICE_ACCESS_DENIED',
] as const satisfies readonly BoosterResultName[];

/** 401로 오는 세션 종료 코드. 같은 값이 재발급 응답에서는 세션 끝을 뜻한다. */
const sessionEndNames = [
  'DUPLICATED_LOGIN',
  'TOKEN_EXPIRED',
  'REFRESH_TOKEN_EXPIRED',
  'SESSION_EXPIRED',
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

// ─── 실패 상태 ─────────────────────────────────────────────────────────────────

/**
 * BoosterLab 백엔드가 실패 응답 본문에 싣는 세부 코드(`data.code`)를 읽는다. 비어 있지 않은 문자열이 아니면 없음이다.
 * `springEnvelope(table, { detailCode: boosterDetailCode })`로 넘기면 실패의 `detailCode`에 실린다.
 */
export function boosterDetailCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('data' in body)) return undefined;
  const data: unknown = body.data;
  if (typeof data !== 'object' || data === null || Array.isArray(data) || !('code' in data))
    return undefined;
  return typeof data.code === 'string' && data.code !== '' ? data.code : undefined;
}

/**
 * 실패 상태 한 줄: 이 세 값으로 온 실패는 이 상태다. 상태 이름·문구 키·세부 코드 값은 프로젝트가 정한다.
 * 예: `{ status: 200, result: '2100', detail: 'X1', state: 'itemGone', messageKey: 'failure.itemGone' }`(값은 예시다).
 */
export interface BoosterFailureRow<S extends string> {
  /** HTTP 상태. 같은 세부 코드도 HTTP 상태가 다르면 다른 줄이다. */
  readonly status: number;
  /** 결과 코드(header.resultCode). `RequestFailure.code`와 같은 문자열이다. */
  readonly result: string;
  /** 세부 코드(data.code). null은 "세부 코드 없이 온 응답"이다. */
  readonly detail: string | null;
  /** 프로젝트가 붙인 상태 이름. 화면은 이 이름으로 자기 자리의 문구·다음 동작을 고른다. */
  readonly state: S;
  /** 화면 자리가 따로 정하지 않았을 때 보일 상태 기본 문구 키. */
  readonly messageKey: string;
}

/** 실패 상태 표. 같은 응답이 요청마다 다른 사실이면 그 요청의 표를 `forRequest`로 만든다. */
export interface BoosterFailureStates<S extends string> {
  /**
   * 실패가 맞는 줄의 상태. HTTP 상태·결과 코드·세부 코드가 모두 같은 줄만 맞는다.
   * 응답 없음(연결·시간 초과), 반영 미확정, 실패가 아닌 값, 표에 없는 조합은 undefined다.
   * 실패의 종류(kind)·결과 코드 문구는 바꾸지 않는다.
   */
  stateOf(failure: unknown): S | undefined;
  /** 이 요청에서만 뜻이 다른 줄을 앞에 둔 표. 같은 세 값은 요청의 줄이 이기고, 나머지는 이 표의 줄을 쓴다. */
  forRequest<const R extends string>(
    rows: readonly BoosterFailureRow<R>[]
  ): BoosterFailureStates<S | R>;
  /**
   * 화면에 보일 문구 키. 자리 문구(place[상태]) → 상태 기본 문구 → 결과 코드 문구(`failure.messageKey`) → otherwise 순이다.
   * 반영 미확정·응답 없음·실패가 아닌 값은 바로 otherwise로 간다(서버가 거절했다고 단정하지 않는다).
   * otherwise는 프로젝트의 나머지 문구(HTTP 상태·연결 종류)다.
   */
  messageKeyOf(
    failure: unknown,
    options: {
      readonly place?: Partial<Record<S, string>>;
      readonly otherwise: (failure: unknown) => string;
    }
  ): string;
}

const rowKey = (status: number, result: string, detail: string | null) =>
  `${status}/${result}/${detail ?? '-'}`;

function indexRows<S extends string>(
  rows: readonly BoosterFailureRow<S>[]
): Map<string, BoosterFailureRow<S>> {
  const byKey = new Map<string, BoosterFailureRow<S>>();
  for (const row of rows) {
    const key = rowKey(row.status, row.result, row.detail);
    // 같은 세 값의 두 줄은 서버 계약 옮겨 적기 실수다. 어느 줄이 이길지 숨기지 않고 거절한다.
    if (byKey.has(key)) throw new Error(`duplicate failure state row ${key}`);
    byKey.set(key, row);
  }
  return byKey;
}

function statesOf<S extends string>(
  byKey: ReadonlyMap<string, BoosterFailureRow<S>>
): BoosterFailureStates<S> {
  /** 서버가 이 요청을 거절했다고 확인된 실패의 줄. */
  const rowOf = (failure: unknown): BoosterFailureRow<S> | undefined => {
    if (!isRequestFailure(failure) || failure.resultUnknown) return undefined;
    if (failure.status === undefined || failure.code === undefined) return undefined;
    return byKey.get(rowKey(failure.status, failure.code, failure.detailCode ?? null));
  };

  return {
    stateOf: (failure) => rowOf(failure)?.state,
    forRequest<const R extends string>(rows: readonly BoosterFailureRow<R>[]) {
      const merged = new Map<string, BoosterFailureRow<S | R>>(byKey);
      for (const [key, row] of indexRows(rows)) merged.set(key, row);
      return statesOf(merged);
    },
    messageKeyOf(failure, { place, otherwise }) {
      if (!isRequestFailure(failure) || failure.resultUnknown) return otherwise(failure);
      const row = rowOf(failure);
      if (row !== undefined) return place?.[row.state] ?? row.messageKey;
      return failure.messageKey ?? otherwise(failure);
    },
  };
}

/** 프로젝트의 실패 상태 표를 만든다. 같은 세 값(HTTP 상태·결과 코드·세부 코드)을 두 번 선언하면 거절한다. */
export function boosterFailureStates<const S extends string>(
  rows: readonly BoosterFailureRow<S>[]
): BoosterFailureStates<S> {
  return statesOf(indexRows(rows));
}

// 파일 책임: BoosterLab 백엔드 공통 결과 코드 행이 표로 조립되고 기대한 분류를 내는지 검사한다.
import { describe, expect, it } from 'vitest';
import { BOOSTER_RESULT, boosterReissueEndCodes, boosterResultRows } from '../src/booster-backend';
import { createResultCodeTable, toRequestFailure } from '../src/failure';

const key = (name: string) => `k.${name}`;
const table = createResultCodeTable(boosterResultRows(key));

const respond = (status: number, resultCode: number) =>
  toRequestFailure(
    { type: 'response', status, body: { header: { resultCode, resultMessage: 'x' }, data: null } },
    table
  );

describe('BoosterLab 공통 결과 코드 행', () => {
  it('중복 없이 표로 조립된다', () => {
    expect(() => createResultCodeTable(boosterResultRows(key))).not.toThrow();
  });

  it('2100은 not-found, 나머지 업무 거절은 business로 이름의 문구 키를 쓴다', () => {
    expect(respond(200, 2100)).toMatchObject({ kind: 'not-found', messageKey: 'k.NOT_EXIST' });
    expect(respond(200, 2110)).toMatchObject({ kind: 'business', messageKey: 'k.ALREADY_EXIST' });
  });

  it('4300·4301은 HTTP 200과 403 모두 같은 문구 키다', () => {
    for (const status of [200, 403])
      expect(respond(status, 4300)).toMatchObject({ messageKey: 'k.SERVICE_PENDING' });
  });

  it('401의 4001~4004는 세션 종료 사유이고, 200의 4001만 세션을 끝낸다', () => {
    expect(respond(401, 4004)).toMatchObject({ messageKey: 'k.PENDING_TOKEN_EXPIRED' });
    expect(respond(200, 4001)).toMatchObject({
      endsSession: true,
      messageKey: 'k.DUPLICATED_LOGIN',
    });
    expect(respond(200, 4002).endsSession).toBe(false);
  });

  it('표에 없는 코드는 HTTP 상태로 분류한다', () => {
    expect(respond(200, 9999)).toMatchObject({ kind: 'business', messageKey: undefined });
  });

  it('재발급 종료 표는 4001~4004만 담는다', () => {
    expect(boosterReissueEndCodes(key)).toEqual({
      [BOOSTER_RESULT.DUPLICATED_LOGIN]: 'k.DUPLICATED_LOGIN',
      [BOOSTER_RESULT.SESSION_EXPIRED]: 'k.SESSION_EXPIRED',
      [BOOSTER_RESULT.REFRESH_TOKEN_EXPIRED]: 'k.REFRESH_TOKEN_EXPIRED',
      [BOOSTER_RESULT.PENDING_TOKEN_EXPIRED]: 'k.PENDING_TOKEN_EXPIRED',
    });
  });
});

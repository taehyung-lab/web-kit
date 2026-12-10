// 파일 책임: BoosterLab 백엔드 공통 결과 코드 행이 표로 조립되고 기대한 분류를 내는지,
// 프로젝트가 넘긴 실패 상태 표가 세 값 정확 일치·요청별 덮어쓰기·문구 순서를 지키는지 검사한다.
import { describe, expect, it } from 'vitest';
import {
  BOOSTER_RESULT,
  boosterDetailCode,
  boosterFailureStates,
  boosterReissueEndCodes,
  boosterResultRows,
} from '../src/booster-backend';
import { createResultCodeTable, RequestFailure, toRequestFailure } from '../src/failure';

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
      expect(respond(status, 4300)).toMatchObject({ messageKey: 'k.SERVICE_ACCESS_PENDING' });
  });

  it('401의 4001~4004는 세션 종료 사유이고, 200의 4001만 세션을 끝낸다', () => {
    expect(respond(401, 4004)).toMatchObject({ messageKey: 'k.SESSION_EXPIRED' });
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
      [BOOSTER_RESULT.TOKEN_EXPIRED]: 'k.TOKEN_EXPIRED',
      [BOOSTER_RESULT.REFRESH_TOKEN_EXPIRED]: 'k.REFRESH_TOKEN_EXPIRED',
      [BOOSTER_RESULT.SESSION_EXPIRED]: 'k.SESSION_EXPIRED',
    });
  });
});

// ─── 실패 상태: HTTP 상태 + 결과 코드 + 세부 코드(data.code) → 프로젝트가 정한 상태와 문구 ─────────────
// 값은 시험용이다. 실제 세부 코드·상태 이름·문구는 소비 프로젝트가 정한다.

const fail = (status: number, resultCode: number, code?: unknown) =>
  toRequestFailure(
    {
      type: 'response',
      status,
      body: {
        header: { resultCode, resultMessage: 'x' },
        data: code === undefined ? null : { code, message: '서버 문장' },
      },
    },
    table,
    { detailCode: boosterDetailCode }
  );

const states = boosterFailureStates([
  {
    status: 200,
    result: '2100',
    detail: 'X1',
    state: 'itemGone',
    messageKey: 's.itemGone',
  },
  {
    status: 403,
    result: '403',
    detail: 'X2',
    state: 'outOfScope',
    messageKey: 's.outOfScope',
  },
  {
    status: 200,
    result: '2210',
    detail: 'X3',
    state: 'inUse',
    messageKey: 's.inUse',
  },
  {
    status: 200,
    result: '2220',
    detail: 'X4',
    state: 'hasHistory',
    messageKey: 's.hasHistory',
  },
]);

describe('세부 코드 읽기(boosterDetailCode)', () => {
  it('응답 본문 data.code 문자열을 읽고, 없거나 문자열이 아니면 없음이다', () => {
    expect(fail(200, 2100, 'X1').detailCode).toBe('X1');
    expect(fail(200, 2100).detailCode).toBeUndefined();
    expect(fail(200, 2100, 25).detailCode).toBeUndefined();
    expect(fail(200, 2100, '').detailCode).toBeUndefined();
    expect(boosterDetailCode({ data: [{ field: 'x', validCode: 'Positive' }] })).toBeUndefined();
  });
});

describe('실패 상태 표(boosterFailureStates)', () => {
  it('HTTP 상태·결과 코드·세부 코드가 모두 같은 줄의 상태를 찾는다', () => {
    expect(states.stateOf(fail(200, 2100, 'X1'))).toBe('itemGone');
    expect(states.stateOf(fail(403, 403, 'X2'))).toBe('outOfScope');
  });

  it('세 값 중 하나라도 다르면 상태가 없다(교차 조합을 맞다고 보지 않는다)', () => {
    expect(states.stateOf(fail(200, 2220, 'X3'))).toBeUndefined(); // X3은 2210 줄만 있다
    expect(states.stateOf(fail(200, 2210, 'X4'))).toBeUndefined(); // X4는 2220 줄만 있다
    expect(states.stateOf(fail(200, 403, 'X2'))).toBeUndefined(); // 같은 코드라도 HTTP 상태가 다르다
    expect(states.stateOf(fail(200, 2100))).toBeUndefined(); // 세부 코드 없음은 선언한 줄이 없다
    expect(states.stateOf(fail(403, 403))).toBeUndefined(); // 세부 코드 없는 403
  });

  it('세부 코드 없음은 detail null 줄로 선언한다', () => {
    const child = boosterFailureStates([
      {
        status: 200,
        result: '2100',
        detail: null,
        state: 'childMissing',
        messageKey: 's.childMissing',
      },
    ]);
    expect(child.stateOf(fail(200, 2100))).toBe('childMissing');
    expect(child.stateOf(fail(200, 2100, 'X1'))).toBeUndefined();
  });

  it('응답 없음·반영 미확정·실패가 아닌 값은 상태가 없다', () => {
    expect(states.stateOf(new RequestFailure({ kind: 'timeout' }))).toBeUndefined();
    expect(states.stateOf(fail(200, 2100, 'X1').withResultUnknown())).toBeUndefined();
    expect(states.stateOf(new Error('x'))).toBeUndefined();
  });

  it('같은 세 값을 두 번 선언하면 거절한다', () => {
    expect(() =>
      boosterFailureStates([
        { status: 200, result: '2100', detail: 'X1', state: 'a', messageKey: 'a' },
        { status: 200, result: '2100', detail: 'X1', state: 'b', messageKey: 'b' },
      ])
    ).toThrow(/200\/2100\/X1/);
  });

  it('상태는 실패의 종류·결과 코드 문구를 바꾸지 않는다', () => {
    const failure = fail(403, 403, 'X2');
    states.stateOf(failure);
    expect(failure).toMatchObject({ kind: 'forbidden', status: 403, detailCode: 'X2' });
  });
});

describe('요청별 상태(forRequest)', () => {
  // 같은 응답이 이 요청에서는 다른 사실을 말한다(공통 표의 403/X2와 같은 세 값).
  const scoped = states.forRequest([
    {
      status: 403,
      result: '403',
      detail: 'X2',
      state: 'notOwner',
      messageKey: 's.notOwner',
    },
    {
      status: 200,
      result: '2100',
      detail: null,
      state: 'childMissing',
      messageKey: 's.childMissing',
    },
  ]);

  it('요청이 선언한 줄이 같은 세 값의 공통 줄보다 앞선다', () => {
    expect(scoped.stateOf(fail(403, 403, 'X2'))).toBe('notOwner');
    expect(scoped.stateOf(fail(200, 2100))).toBe('childMissing');
  });

  it('요청이 선언하지 않은 줄은 공통 줄을 그대로 쓴다', () => {
    expect(scoped.stateOf(fail(200, 2100, 'X1'))).toBe('itemGone');
  });

  it('공통 표는 바뀌지 않는다', () => {
    expect(states.stateOf(fail(403, 403, 'X2'))).toBe('outOfScope');
  });

  it('요청 표 안에서 같은 세 값을 두 번 선언하면 거절한다', () => {
    expect(() =>
      states.forRequest([
        { status: 403, result: '403', detail: 'X2', state: 'a', messageKey: 'a' },
        { status: 403, result: '403', detail: 'X2', state: 'b', messageKey: 'b' },
      ])
    ).toThrow(/403\/403\/X2/);
  });
});

describe('문구 키 고르기(messageKeyOf): 자리 문구 → 상태 문구 → 결과 코드 문구 → 프로젝트 기본', () => {
  const rest = (failure: unknown) =>
    `rest:${failure instanceof RequestFailure ? failure.kind : 'other'}`;
  const pick = (failure: unknown, place?: Parameters<typeof states.messageKeyOf>[1]['place']) =>
    states.messageKeyOf(failure, { place, otherwise: rest });

  it('같은 상태를 자리마다 다르게 말하고, 자리가 정하지 않으면 상태 기본 문구다', () => {
    const gone = fail(200, 2100, 'X1');
    expect(pick(gone, { itemGone: 'detail.gone' })).toBe('detail.gone');
    expect(pick(gone, { itemGone: 'restore.gone' })).toBe('restore.gone');
    expect(pick(gone, { outOfScope: 'x' })).toBe('s.itemGone');
    expect(pick(gone)).toBe('s.itemGone');
  });

  it('상태가 없으면 결과 코드 문구, 그것도 없으면 프로젝트 기본(HTTP 상태·연결)이다', () => {
    expect(pick(fail(200, 2100, 'X9'))).toBe('k.NOT_EXIST'); // 표에 없는 세부 코드
    expect(pick(fail(200, 2100))).toBe('k.NOT_EXIST'); // 세부 코드 없음
    expect(pick(fail(400, 400))).toBe('rest:validation');
    expect(pick(fail(500, 500))).toBe('rest:server-error');
    expect(pick(new RequestFailure({ kind: 'timeout' }))).toBe('rest:timeout');
  });

  it('반영 미확정은 상태·결과 코드 문구보다 프로젝트 기본이 앞선다', () => {
    expect(pick(fail(200, 2100, 'X1').withResultUnknown())).toBe('rest:not-found');
  });

  it('요청별 표도 같은 순서를 쓴다', () => {
    const scoped = states.forRequest([
      {
        status: 403,
        result: '403',
        detail: 'X2',
        state: 'notOwner',
        messageKey: 's.notOwner',
      },
    ]);
    expect(scoped.messageKeyOf(fail(403, 403, 'X2'), { otherwise: rest })).toBe('s.notOwner');
    expect(scoped.messageKeyOf(fail(403, 403), { otherwise: rest })).toBe('rest:forbidden');
  });
});

describe('타입: 자리 문구는 그 표의 상태 이름만 받는다', () => {
  it('없는 상태 이름은 타입 오류다', () => {
    const rest = () => 'rest';
    // @ts-expect-error 'noSuchState'는 이 표의 상태가 아니다
    states.messageKeyOf(fail(200, 2100, 'X1'), { place: { noSuchState: 'x' }, otherwise: rest });
    const scoped = states.forRequest([
      {
        status: 403,
        result: '403',
        detail: 'X2',
        state: 'notOwner',
        messageKey: 's.notOwner',
      },
    ]);
    // 요청 표는 공통 상태와 요청 상태를 모두 받는다
    expect(
      scoped.messageKeyOf(fail(403, 403, 'X2'), {
        place: { notOwner: 'here.notOwner', itemGone: 'r' },
        otherwise: rest,
      })
    ).toBe('here.notOwner');
  });
});

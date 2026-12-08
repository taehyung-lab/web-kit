// 파일 책임: 목록 기간의 "선택"(기본 기간·전체·직접 고른 범위)을 주소 값과 실제 날짜로 오가게 하는 순수 규칙.
// 주소에는 선택만 저장하고 날짜는 선택에서만 계산한다. 날짜로 선택을 되짚지 않아서, 기본 기간으로 들어온 화면이
// 다음 날 다시 열려도 그날의 기본 기간이 되고, 사용자가 확정한 범위는 날짜가 바뀌어도 그대로 남는다.
import { calendarDate, shiftCalendarDate, type PeriodPreset } from './interactions';

/** 기간 선택. default는 선언한 기본 기간(선언이 없으면 전체), all은 전체, range는 직접 고른 날짜다. */
export type PeriodMode = 'default' | 'all' | 'range';

/** 주소의 `period` 값으로 쓰는 전체 표시. 기본 기간·직접 범위는 값 없이 표현된다. */
export const PERIOD_ALL = 'all';

/** 목록이 선언하는 기본 기간. 단축 버튼의 기간과 같은 모양이고 이름표만 없다. */
export type DefaultPeriod =
  | { readonly value: PeriodPreset }
  | { readonly range: (today: string) => { readonly from: string; readonly to: string } };

/** 기본 기간을 기준일(표시 시간대의 오늘)의 실제 날짜로 바꾼다. 월 이동은 말일로 보정한다. */
export function resolveDefaultPeriod(period: DefaultPeriod, today: string): { readonly from: string; readonly to: string } {
  if ('range' in period) return period.range(today);
  const other = shiftCalendarDate(today, period.value);
  return other < today ? { from: other, to: today } : { from: today, to: other };
}

/** 표시 시간대의 오늘. 목록을 여는 시점마다 한 번 계산해 같은 화면의 조회·표시·다운로드가 같은 날짜를 쓴다. */
export type TodayClock = () => string;

export function browserToday(now: () => Date = () => new Date()): TodayClock {
  return () => calendarDate(now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export interface PeriodValues {
  readonly mode: PeriodMode | undefined;
  readonly from: string | undefined;
  readonly to: string | undefined;
}

/**
 * 읽은 값(주소 또는 초안)을 선택 하나로 확정한다.
 * - mode가 all이면 날짜 없음
 * - mode가 range이거나 mode 없이 날짜가 있으면 그 날짜(직접 범위)
 * - 그 밖에는 기본 기간(선언이 없으면 날짜 없음)
 */
export function settlePeriod(values: PeriodValues, defaultPeriod: DefaultPeriod | undefined, today: string): PeriodValues & { readonly mode: PeriodMode } {
  if (values.mode === 'all') return { mode: 'all', from: undefined, to: undefined };
  if (values.mode === 'range' || (values.mode === undefined && (values.from !== undefined || values.to !== undefined)))
    return { mode: 'range', from: values.from, to: values.to };
  if (defaultPeriod === undefined) return { mode: 'default', from: undefined, to: undefined };
  const range = resolveDefaultPeriod(defaultPeriod, today);
  return { mode: 'default', from: range.from, to: range.to };
}

/**
 * 선택 하나를 주소 값으로 쓴다. 기본 기간은 아무것도 쓰지 않고, 전체는 기본 기간이 있을 때만 period=all로 쓴다
 * (기본 기간이 없으면 전체가 곧 기본이다). 직접 범위는 기본 기간과 같아도 날짜를 쓴다.
 */
export function periodUrl(values: PeriodValues, hasDefault: boolean): { readonly mode?: typeof PERIOD_ALL; readonly from?: string; readonly to?: string } {
  if (values.mode === 'all') return hasDefault ? { mode: PERIOD_ALL } : {};
  if (values.mode === 'range') return { ...(values.from === undefined ? {} : { from: values.from }), ...(values.to === undefined ? {} : { to: values.to }) };
  return {};
}

/** 초안에서 사용자가 날짜를 고르거나 비운 결과가 어떤 선택인지. 날짜가 있으면 range, 모두 비면 전체(기본 기간이 없으면 기본). */
export function modeAfterEdit(range: { readonly from?: string; readonly to?: string }, hasDefault: boolean): PeriodMode {
  if (range.from !== undefined || range.to !== undefined) return 'range';
  return hasDefault ? 'all' : 'default';
}

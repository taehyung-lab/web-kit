---
name: web-kit-http
description: API 호출·응답 봉투·실패 처리·세션 저장과 탭 동기화·토큰 재발급·로그인/로그아웃·세션 유휴 마감과 만료 경고·활동 연장·재개 유예·QueryClient·조회 재시도·쓰기 뒤 무효화를 만들거나 바꿀 때 읽는다. 로그인 전 코드·기한·재전송은 web-kit-auth, 폼 저장 수명은 web-kit-form, 단건 상태는 web-kit-record로 보낸다.
---

# web-kit http · session · failure · query

이 키트의 `/failure`, `/session`, `/session/idle`, `/http`, `/query`를 연결하는 기준이다. 함수 인자와 타입은 설치된 소스의 export를 따른다.

이 책임만 골라 사용할 수 있다. 선택한 한 책임 안에서는 키트 수명 처리와 자체 구현을 섞지 않는다. 선택 설치 peer(해당 기능을 쓸 때만 설치하는 동료 라이브러리)를 설치하지 않아 실행하지 못한 기능은 "검사하지 않음"으로 기록한다. 예시는 같은 버전의 실제 starter 코드에서 가져와 패키지에 함께 담는다. 링크로 읽고 조립 방식만 참고한다. 예제만 따로 실행하는 용도는 아니다. 초기 연결(http·세션·QueryClient)은 앱의 `runtime/`에 한 번 두고 feature는 runtime만 import한다. app이 세션 변화를 구독해 이동을 정하며 runtime은 feature·app을 모른다([web-kit-structure](../web-kit-structure/SKILL.md)).

## 화면 선언

- 화면은 생성 endpoint 함수나 queryOptions를 쓰고, 전송 예외를 직접 해석하지 않는다. 받는 실패는 `RequestFailure`(12종 `kind`)다.
- 쓰기 뒤 다시 읽을 조회는 mutation `meta: { invalidates: [key, …] }`로 선언한다. 성공했을 때와 `resultUnknown`일 때 실행된다.
- 비밀번호처럼 보관하면 안 되는 입력값이 든 쓰기는 `meta: { sensitive: true }`로 선언한다. 성공이든 실패든 끝나면 요청 보관소의 기록이 지워진다(화면이 쓰기를 지켜보는 중이어도). 오류 전달과 다시 시도는 그대로다.
- 문구는 `kind`와 `messageKey`로 고른다. 서버 resultMessage는 실패에 담기지 않는다.
- 같은 결과 코드 안에서 이유를 나누는 서버 값은 `detailCode`(프로젝트 세부 코드)로 받는다. 키트는 그 값을 운반만 하고 뜻·문구·종류를 정하지 않는다. 같은 값이라도 프로젝트마다 뜻이 다를 수 있고, 프로젝트가 선언하지 않은 값일 수도 있다. 실패가 무엇인지는 `code`(결과 코드)와 `detailCode`로 묻고, 화면 문구 키(`messageKey`)를 비교해 실패를 알아보지 않는다. 세부 코드의 뜻과 화면 처리는 그 코드를 쓰는 업무가 선언하고, 선언하지 않은 값은 결과 코드의 기본 처리를 따른다.

## 키트 보장

실제 조립 예: [apps/starter/src/app/session.test.tsx](../../references/apps/starter/src/app/session.test.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

- **실패:** 필수 `ResponseContract`가 서버 응답의 성공 데이터·실패 종류·문구 키·세션 종료를 정한다. 파일로 받는 요청(`responseType: 'blob'`)도 응답이 JSON이면 본문을 JSON으로 읽어 계약에 넘긴다. 취소는 `cancelled`이고 화면 상태·알림에 들어가지 않는다.
- **세션 수명** 한 곳이 세대를 판정한다.
  - 로그인·계정 교체(`start`)와 로그아웃·종료(`end`)는 세대를 올린다. `end`는 세대마다 한 번만 알린다.
  - 종료 사유 `by`: 이 탭의 로그아웃(`local`), 유휴 마감(`idle`), 다른 탭(`other-tab`), 서버 인증 계약(`server`).
  - 종료는 이 탭이 아는 세션일 때만 한다: `end`·`expireIdle`·`expire`는 먼저 저장소를 다시 읽는다. 다른 탭이 이미 다른 계정으로 로그인했는데 그 알림이 아직 오지 않았으면 새 계정을 지우지 않고 교체(`replaced`)로 받아들이고 `signOut`을 보내지 않는다. 저장소가 비어 있으면(다른 탭 로그아웃·읽을 수 없는 저장소) 지킬 계정이 없으므로 그대로 끝내고 `signOut`을 보낸다(같은 세션이면 저장소의 최신 토큰으로)([결정 0015](../../references/docs/decisions/0015-session-end-guard.md)).
  - 종료 순서: 자격증명을 잡아 둔다 → 저장값을 지운다 → 정리 구독(QueryClient 캐시 비움)을 부른다 → 앱 구독(안내·이동)을 부른다 → `local`·`idle`이면 `signOut`을 잡아 둔 자격증명으로 한 번 보낸다. 앱 구독은 등록 순서와 관계없이 이전 사용자 캐시가 지워진 뒤에 받는다. `signOut` 실패는 로컬 종료를 되돌리지 않는다. `server`·`other-tab`에는 보내지 않는다.
  - 다른 탭의 저장값이 같은 sessionId면 토큰 회전으로 보고, 아니면 교체 또는 종료로 본다.
  - 세대가 바뀐 뒤 도착한 응답과 재발급 결과는 저장·재전송·화면 반영에 들어가지 않고 `cancelled`로 끝난다. 이 보장은 클라이언트 반영까지다. 쿠키 격리는 서버 계약이다(E3).
- **재발급:** 같은 세대에서는 한 번만 실행한다. Web Locks가 있으면 탭 사이에서 하나만 돌고, lock 안에서 저장값을 다시 읽어 다른 탭의 결과를 재사용한다(구체 방식은 E3 확인 대기).
  - 재발급 실패도 인증 계약으로 판정한다. 401이나 결과 코드 표의 세션 종료 행(HTTP 200 포함)이면 세션을 끝낸다. 종료 사유는 종료 행이면 그 재발급 실패이고, 아니면 원 요청 실패다. 재발급의 403은 contract로 바뀐다. 일시 실패는 세션을 유지한다.
  - `createSession({ reissueEnd })`를 넘기면 재발급 응답에만 그 표를 먼저 적용한다. `codes`에 있는 결과 코드는 HTTP status와 관계없이 세션 종료이며, 종료 사유는 그 재발급 실패에 표의 `messageKey`와 `endsSession: true`를 실은 값이다(일반 표의 문구 키보다 앞선다). 표에 없는 401은 `unauthorizedMessageKey`가 있으면 같은 방식으로 그 문구 키를 싣고, 없으면 위 기본 규칙(원 요청 실패가 사유)을 따른다. 표에 없는 코드의 일시 실패는 그대로 돌려주고 세션을 유지한다. 생략하면 이전 동작과 같다.
  - 원 요청 없이도(SSE 등) 재발급할 수 있다.
  - 기다리던 요청 하나가 취소되면 그 요청만 끝나고 재발급은 계속된다.
- **요청 처리:**
  - `createHttp`의 필수 입력 `authRejectsBeforeExecution`은 서버의 401이 업무 실행 전(인증 필터)에서만 나는지(E1)를 프로젝트가 확인해 넘긴다. 확인하지 못했으면 `false`다.
  - 인증 거절(401 또는 종료 행)이 왔는데 요청이 쓴 토큰이 그 사이 회전돼 있으면, 그것은 옛 토큰에 대한 응답이다. 재발급하지 않고 세션도 끝내지 않는다.
    - 조회는 현재 토큰으로 다시 보내고, 토큰이 또 바뀌었을 때만 반복한다.
    - 쓰기는 `authRejectsBeforeExecution: true`이고 HTTP 401일 때만 현재 토큰으로 한 번 다시 보낸다. 이미 한 번 다시 보낸 쓰기면 그 401을 그대로 돌려준다(반영 안 됨).
    - 그 밖의 쓰기(`false`이거나, HTTP 200 봉투의 종료 행처럼 401이 아닌 거절)는 다시 보내지 않고 원래 실패를 `resultUnknown`으로 돌려준다. 세션은 유지된다.
  - 토큰이 회전되지 않았으면:
    - 종료 행은 세션을 끝내고, 그 요청은 화면에 `cancelled`로 끝난다. 세션 종료는 결과 코드 표의 세션 종료 행(HTTP 200 포함)으로만 판정한다.
    - 첫 401은 재발급한다. 조회와 `authRejectsBeforeExecution: true`인 쓰기는 재발급 뒤 한 번 다시 보낸다. 재전송 뒤에는 재발급하지 않고, 재전송도 401이거나 재발급이 일시 실패하면 그 실패를 그대로 돌려준다(반영 안 됨, `resultUnknown` 아님).
    - `false`인 쓰기는 재발급만 하고 다시 보내지 않으며 원래 실패를 `resultUnknown`으로 돌려준다.
  - 쓰기의 추가 전송은 옛 토큰 재전송과 재발급 재전송을 합쳐 한 번뿐이다. 업무 실행 전 거절이라는 근거(E1)는 HTTP 401에만 있기 때문이다.
  - 재전송 직전에 세대를 확인한다. 재발급을 기다리는 사이 로그아웃·계정 교체가 있었으면 보내지 않고 `cancelled`로 끝난다.
  - `prepare`(운영 헤더)는 요청 하나에 한 번 부른다. 재전송은 첫 시도의 헤더를 그대로 쓰고 Authorization만 새 토큰으로 바꾼다.
  - `resultUnknown`은 http가 요청 경로로 판정한다. 해당하는 것: 쓰기 자체의 network·timeout, `false`일 때 쓰기의 401, 토큰이 회전된 사이 다시 보내지 않은 쓰기의 인증 거절(위).
- **유휴 마감(`/session/idle`):** `createIdleTimer`를 만들고 `start()`를 부른 앱에서만 동작한다. 타이머는 활동 연장 요청이나 임시 마감을 스스로 만들지 않는다.
  - `policy`는 `warningMs`와 필수 `pendingAtDeadline: 'wait' | 'expire'`, 선택 `extensionFallbackMs`·`extendTimeoutMs`다. 길이와 기본값은 프로젝트가 정한다. `extensionFallbackMs`는 양의 유한한 ms이며 생략하면 기한 없는 연장 응답으로 마감을 만들지 않는다. `extendTimeoutMs`는 연장 한 번(재발급 대기·재전송 포함)의 상한이다. 지나면 `extend(signal)`에 준 signal을 취소하고 `{ kind: 'failed', failure: { kind: 'timeout' } }`로 끝나며 늦은 응답은 마감을 바꾸지 않는다. 연장 요청은 받은 signal을 http에 넘긴다.
  - `onReplaced: 'follow' | 'stop'`(기본 `follow`): 다른 탭이 다른 계정으로 바꿨을 때 새 계정에 바로 이어 연결할지, 연결을 닫고 앱의 다음 `start()`를 기다릴지다. 새 계정이 업무 화면에 들어갈 수 있는지(비밀번호 변경 대상 등)를 앱이 정하면 `stop`을 쓴다.
  - 로그인·복원·다른 탭 계정 교체에서 이 세션의 마감이 없으면 마감 미정(`deadline: null`, `remaining(): null`, 경고 없음)이다. `start()` 때 저장 마감이 이미 지났으면 그 자리에서 `idle`로 끝낸다. `start()` 전 `pause()`는 그 판정을 재개 결과에 맡긴다.
  - 일반 응답의 `observe(sample)`는 로그인 전후 모두 시계만 보정한다. 로그인 뒤 첫 표본 자동 채택은 제거됐다. 프로젝트가 고른 응답만 `acceptDeadline(sessionId, sample)`로 넘긴다. 세션 시작 뒤라면 타이머 `start()` 전에도 전달할 수 있다. 로그인 응답을 먼저 받았다면 프로젝트가 세션을 시작한 다음 그 세션 ID로 넘긴다. 세션 ID 없는 마감을 다음 로그인에 예약하지 않는다.
  - 같은 세션의 서버 마감은 더 늦은 값만 채택한다. 요청 전송 순서가 더 이르더라도 더 긴 마감이면 채택한다. 동일·짧은 서버 마감과 다른 세션 값은 채택하지 않는다. 직접 전달·저장 이벤트·복원에 같은 규칙을 적용한다. 불변 저장 기록을 병합하므로 같은 옛값을 본 탭들의 동시 쓰기에서도 긴 마감은 남고, 그 탭이 닫혀도 새 탭이 복원한다. 기록은 쓰기·시작·저장 변경/매초 확인 때 전체 병합값을 담은 불변 기록을 확보한 뒤 읽었던 키만 정리한다. 순차 실행에서는 현재 세션의 요약 하나로 유지하고, 동시 정리에서 잠시 남은 요약은 다음 확인에서 합친다. 이전 세션 기록·종료 표식은 제거하며 단일 현재 세션 경계로 늦은 옛 쓰기를 차단한다.
  - 프로젝트가 임시 마감을 허용하면 `setProvisionalDeadline(sessionId, deadline)`로 보정 시계 기준 절대시각을 넣는다. `createServerClock`의 `now()`로 계산한다. 서버 마감이 있으면 임시 마감을 넣지 않으며, 처음 명시 전달한 서버 마감이 임시 마감보다 짧아도 그 서버 값으로 대체한다. 로컬 임시·유예는 서버 승인으로 취급하지 않는다(`deadlineSource`로 구분).
  - 로그인과 함께 세션 저장소에 첫 마감을 절대시각으로 저장하는 프로젝트는 `createIdleTimer({ initialDeadline })`로 읽는다. 콜백은 그 세션이 저장소에 아직 현재일 때만 `{ at, source: 'server' | 'provisional' }`를 돌려준다. 새로고침이나 다른 탭의 이전 세션 표식이 남아 있어도 이 첫 마감이 복원된다.
  - `extensionFallbackMs`를 주면 성공한 연장 표본에 유효한 서버 마감이 없을 때 보정된 응답 처리 시각부터 그 길이의 로컬 시한을 저장한다(`deadlineSource: 'provisional'`). 응답 표본 `null`·요청 실패·일반 `observe`에는 적용하지 않는다. 이전 서버 마감이 있어도 성공한 무마감 연장은 기본 시한을 적용하며, 다음 실제 서버 마감은 더 짧거나 같은 값이어도 이 기본 시한을 해제한다. 서버 마감끼리는 기존의 더 긴 값 유지 규칙을 따른다. 기본 시한과 해제 사실은 다른 탭·새로고침에도 공유하며, 종료·계정 교체·stop 뒤 옛 성공은 적용하지 않는다.
  - 서버 시계는 같은 `ServerClock`을 인증 단계와 공유할 수 있다. 표본 `sentAt` 순서로 오래된 보정을 배제하며 다른 탭 보정도 읽는다. 시계는 세션 없이도 관측·구독·저장 이벤트 때 읽었던 과거 표본을 정리해, 순차 실행 뒤 최신 불변 표본 하나만 남긴다. 동시 쓰기의 새 표본은 읽었던 삭제 목록에 없으며 다음 관측에서 같은 최신 값으로 수렴한다. 페이지 재로드마다 writer 키를 누적 보유하지 않는다. 시계와 마감을 함께 전달하면 중간 보정만으로 종료하지 않는다.
  - `extend()`는 탭 안에서 한 요청으로 합류한다. 결과는 `kind: 'failed'`(요청 실패, `failure` 포함), `'no-deadline'`(서버 마감도 적용할 기본 길이도 없음), `'earlier-deadline'`(현재 서버 마감보다 이른 응답이며 기존 서버 마감 유지), `'adopted-warning'`(서버 마감·기본 시한을 채택·확인했지만 경고 해소 안 됨), `'adopted-active'`(마감을 채택·확인하고 경고 해소)다. 동일 마감 재응답은 저장값을 바꾸지 않아도 채택·확인 결과이며, 더 늦은 마감과 마찬가지로 남은 시간에 따라 `adopted-warning` 또는 `adopted-active`다. `resume()`도 같은 결과 분류를 돌려준다. 화면에서 무엇을 성공으로 보여 줄지는 프로젝트가 정한다.
  - `pendingAtDeadline: 'wait'`는 **판정하는 탭 자신의** 진행 중 연장만 기다린다. 기다림의 상한은 `extendTimeoutMs`로 정한다. `'expire'`는 자기 요청 진행 중이어도 정상 만료를 적용한다. 다른 탭의 정상 만료·비대표 5초 복구 종료가 먼저 일어날 수 있다. 종료·세대 교체·stop 뒤 늦은 성공은 세션이나 마감을 되살리지 않는다.
  - Web Locks를 쥔 탭 하나가 대표(`leader`)다. 대표는 마감에 끝내고, **마감 뒤에도 세션이 유지되는 비대표 탭**은 5초 뒤 스스로 끝낸다(자기 요청을 기다리는 탭은 위 선택을 따른다). 대표가 닫히면 다음 대기 탭이 이어받는다. Web Locks가 없으면 모든 탭이 대표이며 탭 간 단일성을 확대 보장하지 않는다. Worker 1초 tick, 부재 때 setInterval 대체는 유지한다.
  - `state`·`subscribe`는 상태 변화만, `remaining`·`subscribeTick`은 매초 표시를 따로 제공한다. `dismiss()`·`dismissed`와 재노출 규칙은 제거됐다. UI는 `phase`·`leader`·`visible`·`sessionId`를 보고 자기 닫음 상태를 관리한다. 경고를 대표에게만 띄울지도 화면이 정한다.
  - **멈춤·재개:** `pause()`는 탭 단위 경고·만료를 멈추고 대표를 반납한다. `remaining()`은 null이며 단계는 warning이 되지 않는다. 세션·저장·시계 구독은 유지된다. `resume({ graceMs? })`는 서버 확인을 동반하는 선택 기능이며 한 번의 연장 결과를 돌려준다. 진행 중 다시 부르면 합류한다. 그 사이 `pause()`가 오면 받은 서버 마감은 저장하되 멈춤을 유지한다. 다시 resume하면 그 결과로 재개한다.
  - 재개 완료 때 마감이 없거나 지났고 서버가 거절했다면(기존 재발급 기준: 401 또는 종료 행) 그 탭이 끝낸다. 일시 실패·마감 없는 응답에는 프로젝트가 `graceMs`를 준 경우만 **실패 확정 시점의 보정 시계부터** 한 번 적용한다. 미지정이면 지난 마감은 일반 만료로 처리하고 무마감은 미정으로 남는다. 취소·세대 변경·다시 pause·stop에는 유예를 적용하지 않는다. 다른 탭이 끝낸 세션을 살리거나 다른 탭의 새 유효 서버 마감을 덮지 않는다. 유예 뒤 더 늦은 서버 마감이 오면 그 서버 값으로 대체한다. 유예는 저장돼 새로고침·다른 탭도 같은 시한을 쓴다.
  - 세션 종료와 stop은 멈춤을 풀고, 계정 교체는 멈춤을 유지한다. 멈춘 탭도 다른 탭의 세션 종료를 받는다.
- **선택 활동 부품(`/session/activity`):** `attachSessionActivity({ idle, intervalMs, events? })`는 부착 즉시 이벤트를 듣고 해제 함수를 돌려준다. 기본 이벤트는 click·mousedown·keydown·wheel·touchstart·popstate다. 문서가 보이고 포커스가 있으며 경고 밖·멈춤 아님·마감 있음일 때만 연장한다. 로컬 재개 유예 중에는 활동 연장을 하지 않는다. 미부착이면 조작으로 요청하지 않는다.
  - 간격은 **마지막 연장 시도 시각**(`idle.lastAttemptAt()`) 기준이다. 성공·실패·재개·직접 연장을 모두 포함하고 세션에 묶어 공유한다. 다른 탭이 이미 기록한 시도 뒤의 간격을 지킨다. 두 탭이 동시에 판단할 때 탭 전체 정확히 한 요청은 보장하지 않는다. 그 밖의 계기는 프로젝트가 `extend()`를 부른다.
- **query:** 조회 자동 재시도는 network·timeout·server-error만 대상이고 횟수는 프로젝트가 정한다. 쓰기는 자동 재시도하지 않는다. 조회·쓰기의 최종 실패는 출처(`query`/`mutation`)와 함께 취소를 빼고 한 번 `notify`된다. 이전 세션의 쓰기는 알리지 않는다. 세션이 바뀌면 진행 중 조회를 중단하고 캐시 전체를 비운다. 이전 세션의 쓰기는 무효화를 일으키지 않는다. 서버에서 이미 실행된 쓰기를 취소한다고 보장하지는 않는다.
- **실행 수명(`/lifetime`):** 요청 결과의 주인을 가른다(결정 0010). 화면에 그려지는 것(조회 결과·열린 확인과 안내·완료 처리)은 시작한 **방문**의 것이고, 사용자가 시킨 일(쓰기·파일)의 결과와 실패 알림은 시작한 **로그인**의 것이다.
  - 앱 조립에서 `createLifetime({ session, queryClient, onFailure })`를 한 번 만들고 `<LifetimeProvider lifetime>`으로 감싼 뒤, router의 승인된 주소 변경 시작에 `lifetime.leave()`, 새 화면이 자리 잡았을 때 `lifetime.arrive()`를 부른다. 무엇이 새 방문인지(경로만인지 검색 조건까지인지)는 앱이 정한다. 거부된 이탈에는 부르지 않는다.
  - 그 아래의 `useSaveForm`·`useConfirmationState`·`useList`(조회·`selection.run`)·`useListDownload`·`useRecord`가 실행마다 시작한 방문·로그인을 기억한다. 업무 코드는 hook을 그대로 쓰고 방문을 직접 비교하지 않는다.
  - 방문이 바뀌면: 이전 방문의 진행 중·연결 대기 조회를 취소하고 오류 상태를 지운다(받아 둔 내용은 그대로 둔다. 내용이 있는 채 다시 받기만 실패한 조회도 내용은 남고 오류만 지워진다). 새 화면이 자리 잡으면 그 가운데 화면이 쓰는데 아무도 받고 있지 않은 것만 다시 받는다. 열려 있던 확인·거절·실패 안내는 닫힌다. 이미 보낸 쓰기·다운로드는 끝까지 가되 완료 처리와 그 자리의 실패 표시는 하지 않는다.
  - `onFailure(failure, { place, here })`: `place`는 실패가 난 자리(`page` = `progress: 'page'`로 선언한 목록·단건 조회, `detail` = 그 밖의 조회, `action` = 저장·확인창 실행·일괄 작업, `download`), `here`는 그 화면이 아직 보이는가다. `'handled'`를 돌려주면 앱이 직접 알린 것이라 그 자리에 다시 그리지 않는다(확인창은 닫히고, 폼은 입력을 둔 채 실패 줄이 없고, 일괄 작업은 선택을 둔 채 끝나고, 다운로드는 실패 상태를 남기지 않는다). `'local'`이면 그 자리의 기본 표시다. `here`가 거짓인 호출은 떠난 뒤 끝난 쓰기·다운로드의 실패이고, 화면에는 자리가 없으므로 앱이 알릴지(토스트 등)만 정한다. 이 호출의 `action`은 실행을 시작한 UI가 넘긴 작업 설명(`ActionDescription`: `label` 작업 이름, `describe(failure)` 그 작업 화면의 실패 문구)이다. 앱은 이것으로 "무슨 작업의 어떤 실패"인지 알린다. 확인창은 `confirm(action)`, 일괄 작업은 `confirm(action)`·`selection.run(work, action)`으로 넘기고, registry `ConfirmationDialog`·`BulkAction`·`BulkSelectAction`은 제목(문자열일 때)과 그 창의 실패 문구로 자동으로 넘긴다. 넘기지 않았으면 `action`은 없다. 조회의 `here` 거짓 호출은 없다(취소된다).
  - 조회 상태에 남은 실패를 문구로 바꾸는 자리(`ListDefaults`·`RecordViewDefaults`의 `renderFailure`)는 `lifetime.isHandled(failure)`가 참이면 `null`을 돌려 다시 쓰지 않는다.
  - 취소, 그리고 로그인한 상태에서 시작해 로그인이 끝나거나 바뀐 뒤 끝난 실행은 `onFailure`를 부르지 않는다. 로그인 없이 시작한 실행(로그인 요청)은 시작한 화면에 있는 동안 그 실행이 세션을 열어도 같은 실행이고, 화면을 떠난 뒤 열린 세션에는 결과를 넘기지 않는다. 연달아 이동해도 정리한 조회는 최종 도착 때 한 번에 다시 받고, 이동 중에 실패한 조회는 알리지 않고 도착한 화면이 쓰면 다시 받는다.
  - 쓰기 성공 뒤 갱신은 `/query`의 `refreshAfterWrite(queryClient, key)`를 요청 함수 안에서 성공 직후 부른다(진행 중 조회를 먼저 끊고 무효화한다). 그 함수는 화면을 떠나도 끝까지 실행되므로 지금 보는 화면의 데이터가 갱신된다.
  - 업무 쓰기 뒤 동기화가 여러 화면·탭에 걸치면 `/query`의 `createWriteSync({ queryClient, session, tabChannel?, readAfterWrite? })`를 앱 실행 기반에서 한 번 만든다([결정 0014](../../references/docs/decisions/0014-write-sync.md)).
    - `write(keys, run)`: 업무 쓰기. 성공하면(시작한 로그인 그대로일 때) 쓰기 뒤 첫 조회 표시 → 같은 로그인의 다른 탭에 키 알림 → 화면에 없는 그 업무 캐시 버리기 → 진행 중인 옛 조회 끊기 → 보고 있는 조회 다시 받기 순서로 한다. `keys`가 `[]`면 다시 받을 조회가 없는 쓰기다. 반영 여부를 모르는 실패(`resultUnknown`)는 모든 조회를 표시한다. 확정 거절은 기본으로 표시도 다시 받기도 하지 않는다. 셋째 인자 `{ refreshWhenRejected(failure) }`가 참을 돌려주면(예: 다른 탭이나 다른 사용자가 먼저 지운 항목을 지우려다 "대상 없음"을 받음) 실패를 그대로 돌려주면서 이 탭에서만 `keys`를 표시하고 다시 받는다. 성공 때와 같은 순서(화면에 없는 캐시 버리기 → 옛 조회 끊기 → 다시 받기, 보내던 화면의 수정 원본 제외)이며, 다시 받기를 기다리지 않고 다른 탭에는 알리지 않는다. 판정은 결과 불명 실패에는 묻지 않고, 쓰기를 시작한 로그인이 바뀌었으면 하지 않는다. 어떤 거절이 "대상 없음"인지(결과 코드·세부 코드의 뜻)는 프로젝트가 정한다.
    - `read({ queryKey, signal }, headers => 요청)`: 업무 조회의 `queryFn` 안에서 감싼다. 쓰기 뒤 그 조회가 처음 성공할 때까지 `readAfterWrite.headers`(서버 계약, 예: 쓰기 DB에서 읽기)를 넘긴다. 실패·취소는 확인으로 치지 않는다.
    - `unknownWrite(failure, { here })`: `createLifetime`의 `onFailure`에서 결과 불명 쓰기(`place: 'action'`)를 받았을 때 그 보고(`{ here }`)와 함께 부른다. 같은 실패를 `write`가 이미 표시했으면 다시 표시하지 않는다. 시작한 화면을 떠났으면(`here` 거짓) 지금 화면도 다시 받는다.
    - 조회 meta `writeSync`(`WriteSyncMeta`): `reads`(합친 조회가 읽는 다른 조회 키), `otherTabWrites: true`(다른 탭 쓰기에도 다시 받기), `editSource: true`(수정 원본. 그 화면이 보낸 쓰기 뒤에는 다시 받지 않는다). 예: `meta: { writeSync: { otherTabWrites: true } }`. 업무 조회 입구가 붙이고 화면 코드는 적지 않는다. 모양이 다른 값은 표시가 없는 것으로 본다.
    - 같은 쓰기에 `meta.invalidates`·`refreshAfterWrite`를 함께 걸지 않는다. 그 경로는 쓰기 뒤 첫 조회 표시·다른 탭 알림이 없는 단순한 같은 탭 갱신이다.
    - 탭 통신은 `tabChannel` 이름에 로그인(`sessionId`)을 붙여 같은 로그인끼리만 듣는다. 로그인이 끝나거나 바뀌면 표시·확인·채널을 모두 바꾼다.

## 프로젝트 연결

소비 검사 연결은 [starter의 세션 연결](../../references/apps/starter/src/runtime/session-idle.ts.txt), [경고 UI](../../references/apps/starter/src/app/session/SessionWarning.tsx.txt), [소비 검사](../../references/apps/starter/src/app/session/session-idle.test.tsx.txt)에 있다. 실제 운영 서버의 경로·헤더 정책을 정하지 않는 격리 fixture이며 starter 기본 화면에는 유휴 정책을 켜지 않는다. [시간·탭 순서 검사](../../references/packages/web-kit/tests/session-policy.test.ts.txt)와 [기존 수명 검사](../../references/packages/web-kit/tests/session-idle.test.ts.txt)는 실제 소비 프로젝트의 연결 검사를 대신하지 않는다.

실제 조립 예: [apps/starter/src/runtime/web-kit.ts](../../references/apps/starter/src/runtime/web-kit.ts.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

키트 초기 연결의 진입점은 한 곳이다(기본 `runtime/web-kit.ts`): session·http·QueryClient를 만들고 아래 adapter를 넘긴다. adapter 구현은 각자 자리에 둔다.

- 결과 코드 표는 서버 enum에 있는 행만 옮겨 적는다. 이름만 보고 행을 더하지 않는다.
- 기본 브라우저 저장은 `/session/browser`의 `createBrowserSessionStore({key, credentials, unreadable})`를 쓴다. 자격증명은 동기 Standard Schema로 검증하며 읽기 불가 정책은 `memory` 또는 `empty`를 명시한다. 저장 실패의 최신 논리 상태·옛 이벤트 거절·현재 외부 변경은 키트가 처리한다. 각 쓰기에 revision을 붙여 같은 값의 새 쓰기도 구별한다. revision 없는 이전 envelope도 읽지만 쓰기 실패 후 같은 바이트를 다시 쓴 외부 변경은 새 쓰기임을 증명할 수 없어 보수적으로 무시한다. 저장 형식 이전은 소비자 책임이다.
- 앱 또는 격리된 수명이 끝나면 `session.dispose()`와 `store.dispose()`로 구독을 해제한다. dispose는 영속 로그아웃이 아니다.
- 다른 환경의 `SessionStore`: 저장 위치와 다른 탭 변경 알림(예: localStorage + storage 이벤트). 영속 저장에 실패했으면 다음 읽기에 오래된 값을 새 회전으로 내보내지 않는다(최신 논리 값 또는 null). 이 탭의 종료 뒤 읽기는 다른 탭의 실제 쓰기 전까지 null이며, 이 탭의 쓰기를 다른 탭 변경으로 알리지 않는다. 저장소 읽기 자체가 불가능할 때의 유지/종료·이전 형식 이전은 프로젝트 정책이다.
- `reissue(credentials)`: 재발급 endpoint 호출. 공개 요청으로 보낸다. 받은 실패는 감싸지 않고 그대로 던진다. 재발급 응답의 결과 코드 의미가 일반 요청과 다르면(예: 일반 요청에서는 "재발급하라"인 코드가 재발급 응답에서는 "세션 끝") 그 코드와 종료 문구 키를 `createSession({ reissueEnd: { codes, unauthorizedMessageKey? } })`로 넘긴다. 결과 코드 표는 일반 요청용이며, adapter 안에서 실패를 다시 만들어 같은 판정을 반복하지 않는다.
- `isPublic`: 로그인 전·재발급·로그아웃 경로. 공개 요청에는 토큰이 실리지 않고, 세션도 건드리지 않는다.
- `prepare`: 언어·메뉴 같은 운영 헤더.
- 서버 로그아웃은 `createSession({ signOut })`에 넘긴다. 받은 자격증명의 토큰을 헤더에 직접 실어 공개 요청으로 보낸다. 로그아웃 버튼은 `session.end()`만 부른다. 그 뒤 로그인 이동은 앱 안 이동(router navigate)으로 한다. `window.location`으로 문서를 다시 읽으면 브라우저가 진행 중인 `signOut` 요청을 끊어 서버 세션이 남는다.
- 로그인 요청 응답으로 세션을 여는 일(`session.start`)은 로그인 flow의 완료 단계(`onSaved`)에서 한다. 로그인 요청 함수는 응답만 돌려준다.
- `session.subscribe`의 `ended`에서 로그인 이동·안내를 한다. 구독은 앱 조립(`app/`)에 둔다([세션 이동](../../references/apps/starter/src/app/session/SessionNavigation.tsx.txt)). `by`로 이 탭의 로그아웃(local), 다른 탭(other-tab), 서버 인증 계약(server)을 구별한다. 토큰 저장 위치는 프로젝트 정책이다.
- 로그인 뒤 돌아갈 곳처럼 URL·state로 받은 이동 주소는 루트 `.`의 `safeAppPath(value, { exclude? })`로 거른 값만 쓴다. 같은 앱 경로(`/`로 시작)면 원문을, 아니면 undefined를 돌려준다. 절대 주소·`//host`·역슬래시(`/\host`)·제어 문자(`/\t/host`처럼 브라우저가 지워 `//`가 되는 것)·원문 공백·잘못된 퍼센트 인코딩을 거절하고, 인코딩을 한 번 푼 값에도 `//` 시작·역슬래시·제어 문자 규칙을 적용한다(`%5C`·`%2F%2F` 거절, `%20` 허용). `exclude`의 경로와 같거나 그 아래(`/login`, `/login/otp`)는 거절하고 이름만 이어진 경로(`/login-help`)는 통과한다. 로그인 경로 같은 제외 대상과 기본 목적지는 프로젝트가 정한다. 목록 복귀(`captureListReturn`)도 같은 판정을 쓴다.
- 유휴 마감은 프로젝트의 세션 시작과 명시 마감 전달을 같은 연결에서 조립한다. 어떤 응답의 마감을 받을지·임시 마감 계기·경고 길이·0초 선택·재개 유예 길이·활동 부품 부착과 화면 닫음 상태는 프로젝트가 정한다. 서버 형식은 `ServerTimeSample`로 해석해 넘긴다. HTTP `Date` 응답 헤더의 시계 차이는 `/session/idle`의 `clockOffsetFromDate(date, receivedAt)`로 잰다. `Date`가 초 단위라 받은 시각을 초로 내려 비교하며, 헤더가 없거나 읽을 수 없으면 undefined이므로 `clockOffsetMs`를 생략한다(0으로 채우지 않는다). 마감 헤더의 이름·형식은 프로젝트 서버 계약이다.
- 자기 연장 응답 메타가 필요하면 `http.requestWithResponse<T>()`를 쓴다. `{ data, sentAt, response: { status, header } }`는 최종 성공 전송 하나에 묶인다(동시 요청·재전송에도 다른 응답과 섞이지 않음). `requestData`는 데이터만, `requestWithResponse`는 그 데이터와 전송 메타를 반환한다.
- 연결 상태 표시·서버 시각 동기화 같은 관찰은 `observe`로 받는다. 재전송·재발급을 포함한 전송 시도마다 한 번 오고, 응답이 없으면 `response`가 없다.
- orval mutator의 타입 연결은 아래 「프로젝트별 응답 계약」을 따른다.
- 요청 query는 `/api`에서 서버 계약에 맞는 것을 고른다. `serializeSpringParams`는 재귀 객체용이고, `serializeFlatListParams`는 한 단계 깊이의 목록용이다(중첩은 TypeError). 둘 다 null·undefined는 빼고 빈 문자열·0·false는 보존한다.
- `notify`에서 어떤 실패를 어디에 보일지 출처로 고른다(예: 활성 조회의 forbidden만 모달). 화면이 이미 보이는 쓰기 실패와 겹치지 않게 한다.

## 확인 방법

실제 조립 예: [apps/starter/src/app/session.test.tsx](../../references/apps/starter/src/app/session.test.tsx.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

registry 항목을 채택하면 함께 설치한 검사 연결 파일을 자기 단위·브라우저 CI에서 실행하고 `web-kit-check`를 필수 단계로 둔다. starter 통과로 대신하지 않는다. 실제 사용 UI와 검사 대상의 일치는 별도 검토로 판정한다. 설치·결과 파일 연결은 [소비 안내](../../docs/checking.md)를 따른다.

- 저장 adapter는 `/testing/session`의 `checkSessionStoreAdapter`로 저장 실패 뒤 재발급·다른 탭 변경·종료를 확인한다. 실제 adapter에 실패를 주입하는 fixture 연결은 [소비 안내](../../docs/consuming.md#저장-adapter-검사)를 따른다.
- 실제 adapter로 다음을 관찰한다.
  - 보낸 Authorization 헤더와 운영 헤더
  - 401 → 재발급 1회 → 재전송 1회
  - 세션 종료 행 → 로그인 이동 1회
  - 쓰기 401의 재전송: `authRejectsBeforeExecution: true`면 1회, `false`면 0회
  - 로그아웃 뒤 이전 화면 데이터 미노출
- mock 통과나 HTTP 200만으로 서버 계약을 확인했다고 하지 않는다.

## 미확인 외부 계약

E1(401이 업무 실행 전인가), E2(일반·재발급 요청의 status·resultCode 의미), E3(동시 재발급, 이전 refresh 토큰 재사용, 늦은 응답의 쿠키 변경)는 설치된 web-kit 패키지의 [결정 기록 0003의 미확인 외부 계약](../../references/docs/decisions/0003-request-response-failure.md#미확인-외부-계약)이 기준이다. E1은 프로젝트가 확인해 `authRejectsBeforeExecution`으로 넘긴다. E2·E3은 확인되기 전까지 해당 부분을 보류한다.

## 프로젝트별 응답 계약

실제 조립 예: [apps/starter/src/runtime/web-kit.ts](../../references/apps/starter/src/runtime/web-kit.ts.txt). 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

`createHttp`의 `response`는 필수다. `response: { read(body, status, requestId) }`로 서버 형식·성공 판정·코드 의미를 프로젝트가 해석한다. 결과는 `{ ok: true, data }` 또는 `{ ok: false, failure: RequestFailure }`다. HTTP 거절은 성공으로 바꿀 수 없다. 네트워크·취소·타임아웃과 세션 회복은 키트가 맡는다. 같은 코드의 메시지 키도 프로젝트마다 다를 수 있으며 번역 문구는 키트에 넣지 않는다.

Spring 봉투 서버는 `/http`의 `springEnvelope(results)`를 `response`에 전달한다. 이 선택 부품은 2xx에서 `header.resultCode` 200만 성공으로 보고 `data`를 풀며, 봉투가 아니면 contract로 거절한다. 다른 resultCode는 business로 분류하고, 2xx 밖 응답도 `(status, code)` 결과 코드 표의 종류·messageKey·endsSession을 적용한다. 표에 없는 실패는 HTTP 상태로 분류한다. 둘째 인자 `{ detailCode }`로 응답 본문에서 프로젝트 세부 코드를 읽는 규칙(`(body) => string | undefined`)을 주면 실패의 `detailCode`에 싣는다. 세부 코드는 결과 코드 표의 종류·messageKey를 바꾸지 않으며, 세부 코드로 문구를 고르려고 `read` 결과의 messageKey를 덮어쓰지 않는다. `readEnvelope`·`toRequestFailure`는 이 부품의 낮은 수준 해석 도우미이고 같은 선택 입력을 받는다.

BoosterLab 백엔드를 쓰는 프로젝트는 공통 결과 코드(2000·2100·2110·2210·2220·4001~4004·4102·4103·4300·4301·5100)를 직접 옮겨 적지 않고 `/booster-backend`의 선택 부품을 쓴다. `createResultCodeTable(boosterResultRows((name) => 문구키))`가 행을 만들고, `boosterReissueEndCodes((name) => 문구키)`가 `createSession`의 `reissueEnd.codes`가 된다. `BOOSTER_RESULT.NOT_EXIST` 같은 이름으로 `RequestFailure.code`를 비교한다. 이름별 문구 키·세부 코드(`data.code`)·번역 문구·화면 표시는 프로젝트가 정하며, 같은 결과 코드(세부 코드 없음 포함)도 업무마다 다르게 보일 수 있다. 프로젝트가 행을 더하거나 바꿀 때는 같은 `(status, code)` 중복을 표 생성이 거절한다. 다른 서버는 이 입구를 쓰지 않는다.

같은 입구의 실패 상태는 "세부 코드 → 결과 코드 → HTTP 상태" 순서로 문구를 고르는 장치다. 세부 코드의 값·상태 이름·번역 문구는 프로젝트가 표로 넘긴다.
- `springEnvelope(table, { detailCode: boosterDetailCode })`: 응답 본문 `data.code`(비어 있지 않은 문자열)를 실패의 `detailCode`로 싣는다.
- `boosterFailureStates([{ status, result, detail, state, messageKey }])`: 프로젝트의 실패 상태 표. HTTP 상태·결과 코드·세부 코드(`detail: null`은 세부 코드 없음)가 모두 같은 줄만 맞는다. 같은 세 값을 두 번 선언하면 거절한다. 응답 없음·반영 미확정·실패가 아닌 값은 어느 줄에도 맞지 않는다. 상태는 실패의 종류(kind)·결과 코드 문구를 바꾸지 않는다(403 + 세부 코드도 forbidden이다).
- `stateOf(failure)`: 맞는 줄의 상태 이름. 화면의 다음 동작(칸 연결·다시 보내기·이동)은 이 이름으로 고른다.
- `forRequest(rows)`: 같은 세 값이 이 요청에서는 다른 사실을 말할 때 그 요청의 표. 요청의 줄이 같은 세 값의 공통 줄보다 앞서고, 공통 표는 바뀌지 않는다. 상태는 요청을 선언하는 자리에서 정하고, 화면이 문구만 바꿔 다른 사실을 덮지 않는다.
- `messageKeyOf(failure, { place, otherwise })`: 자리 문구(`place[상태]`) → 상태 기본 문구 → 결과 코드 문구(`failure.messageKey`) → `otherwise`(프로젝트의 HTTP 상태·연결 종류 문구) 순서다. 반영 미확정·응답 없음은 바로 `otherwise`다. `place`는 그 표의 상태 이름만 받는다(타입 오류).

요청은 실제 데이터 타입을 넘기는 `http.requestData<T>` 또는 메타도 받는 `requestWithResponse<T>`를 쓴다. 생성된 Spring 봉투 타입을 받는 orval mutator는 같은 `/http` 입구의 `SpringEnvelopeData<T>`로 타입을 고른 뒤 `http.requestData<SpringEnvelopeData<T>>(config, options)`로 연결한다. 일반 데이터의 `data` 속성은 `requestData`가 그대로 보존한다.

사용자 정의 `response.read`는 성공 값 또는 `RequestFailure`를 반환한다. 응답 형식이 잘못되어도 실패 값을 반환하며 예외를 던지지 않는다. 키트는 반환된 실패의 상태 코드와 요청 식별자를 실제 HTTP 응답 값으로 맞추므로 응답 본문이 재발급 여부를 바꿀 수 없다.

## 기존 소비자 이전

요청과 마감 전달 연결은 [starter 세션 예제](../../references/apps/starter/src/runtime/session-idle.ts.txt)를 참고한다. 조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다. 예제는 격리 소비 검사다.

프로젝트의 기존 정책 값은 그 프로젝트 문서에서 확인해 연결한다. 전역 최신 표본 변수를 쓰던 연결은 `requestWithResponse`로 교체한다. 탭 전체 동시 요청 수의 엄격한 제한과 다른 탭 종료 동안의 연장 대기는 보장을 확대하지 않는다. 저장 불가·Web Locks/Worker 부재 환경도 실제 적용 환경에서 확인한다.

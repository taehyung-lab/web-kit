---
name: web-kit-auth
description: 로그인 전 이메일·OTP 코드 확인, 남은 시간·만료, 재전송 대기, 같은 로그인 안 방식 전환과 늦은 응답을 연결할 때 읽는다. 인증 성공 뒤 세션·로그아웃은 web-kit-http로 보낸다.
---

# 로그인 전 인증 단계

`/auth`의 순수 계산·진행 hook과 registry `auth` 복사본을 연결한다. 공개 타입은 설치된 `src/auth.ts`가 기준이다. [소비 안내](../../docs/checking.md)의 검사 설치 절차를 따른다.

이 책임을 어느 파일에 조립하는지(업무 hook은 `features/<도메인>/model/<동작>`, 화면은 `ui/<화면>`)는 [web-kit-structure](../web-kit-structure/SKILL.md)가 정한다. 아래에서 "화면"은 사용자가 보는 화면 단위를 뜻하며, 키트 수명 hook을 부르는 코드는 그 동작의 업무 hook에 둔다.

## 연결 순서

조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

검사 조립 예: [starter 인증 검사 화면](../../references/apps/starter/src/shared/ui/web-kit/checks/auth.page.tsx.txt). starter 제품 로그인에는 인증 단계가 없어 제품 연결은 검사하지 않음.

1. 로그인 성공 전 인증 대기(로그인 ID 같은 프로젝트 값·`scope`·절대 기한)는 `createAuthChallengeStore({ key, parse })`에 둔다. 기본 보관은 탭 저장소라 새로 고침해도 같은 `scope`와 기한으로 2단계 화면을 이어 가고, 탭을 닫으면 사라진다. 로그인 응답이 2단계를 요구하면 `start(data, deadlines)`, 재전송 성공은 `update(deadlines)`, 취소·인증 성공·세션 종료는 `clear()`다. 2단계 화면의 진입 guard는 `current()`가 없을 때만 로그인으로 보낸다. 기한이 지난 대기도 `current()`가 돌려주므로 화면은 만료 안내와 막힌 확인 버튼을 보인다. 같은 로그인 안 방식 전환은 화면 `scope`만 바꾸며 이메일 코드 기한은 유지한다. `data`에는 비밀번호·토큰을 넣지 않는다.
2. 앱 진입점에서 `/session/idle`의 `createServerClock({ key })`를 한 번 만든다. 로그인 전 `useAuthChallenge`와 로그인 후 `createIdleTimer({ clock, ... })`에 **같은 객체**를 넘긴다. 기존 유휴 타이머 key가 `app-idle`이면 시계 key는 기존 저장 형식인 `app-idle:clock`이다. 로그인 전 응답은 `clock.observe(offsetMs)`로 관측하고 로그인 후는 기존 `idle.observe(sample)` 연결을 유지한다. offset은 서버 시각−로컬 시각(ms)이다. 표준 HTTP `Date` 헤더로 잴 때는 `clockOffsetFromDate(date, receivedAt)`를 쓰고, 그 밖의 헤더 해석은 프로젝트 서버 계약이다.
3. `useAuthChallenge`에 `codeLength`, 필요하면 제품의 `validateCode`, 절대 시각 `codeExpiresAt`·`expiresAt`·`resendAvailableAt`, `verify`·`onVerified`, 필요하면 `resend`·`onResent`를 연결한다. 기한은 같은 서버 시계 기준이다. 시간 값 기본값은 없고 전체 기한 생략은 전체 시간 정책을 끈다. 재전송 대기 생략은 별도 cooldown이 없다는 뜻이다. 예: 코드 5분·전체 30분 같은 값은 프로젝트 입력이며 키트 기본값이 아니다.
4. 요청 함수는 요청·응답 반환만 맡고 세션 저장·화면 이동 같은 성공 효과는 `onVerified`에 둔다. 요청 함수는 `api/`, `useAuthChallenge`와 성공 효과는 인증 동작의 업무 hook(`model/<동작>/use-*.ts`)에 두고 화면은 flow가 준 상태를 그린다. `onResent`에서 **성공한 현재 요청에만** 새 코드 기한과 재전송 가능 시각을 적용한다. 서버가 주지 않으면 프로젝트 시간 정책을 공유 시계 `clock.now()`에 더한다. 성공 콜백은 이동 완료까지 Promise를 반환할 수 있다. 콜백의 두 번째 인자 `step.isCurrent()`는 키트가 가진 현재 시도 판정이다. 콜백이 추가 조회 등을 `await`하면 그 뒤 이동·상태 변경 직전에 이 판정을 확인한다. 무효화·scope 교체·unmount·전체 만료 뒤에는 false다. 이미 실행한 효과나 서버 처리를 되돌리지는 않는다. `onVerified`가 실패하면 확인 성공 결과를 보관하고 다음 제출은 코드를 다시 보내지 않고 `onVerified`만 다시 실행한다(`model.awaitingCompletion`). 그래서 `onVerified`는 같은 결과로 다시 실행돼도 같은 결과가 되게 쓴다. 다시 시도할 수 없는 결과면 필요한 정리·이동을 마치고 정상 반환한다.
5. 취소·영역 이탈 또는 라우터 이동 시작에 `invalidate()`를 먼저 부른다. 화면 unmount 전 지연 구간에서도 옛 응답을 버린다. 방식 전환은 새 `scope`로도 무효화된다. 입력 값 초기화는 복사본의 key 또는 프로젝트 입력 상태로 연결한다.
6. registry `AuthCodeForm`에 모델·자리수·문구를 넘긴다. `resend`를 넘기지 않은 방식(예: 인증 앱 코드)은 `model.resendable`이 false라 재전송 버튼을 그리지 않는다. 입력 오류 문구는 프로젝트 값(`labels.invalidCode`)이다. 복사본은 새 코드 확인 때 `validateCode`(생략하면 `isAuthCode`)로 형식을 확인하여 요청 없이 오류를 보이고 입력칸에 연결한다. `model.awaitingCompletion`이면 코드 확인이 끝났으므로 형식 검증을 건너뛰고 완료만 다시 실행한다. 이때 코드 만료 안내는 숨기고 전체 기한 만료 안내는 유지한다. 만료 시 입력 편집은 유지하고 버튼과 Enter 제출을 막는다. 실패 값은 `model.verifyFailure`와 `model.resendFailure`로 나뉜다. 각 종류의 시작은 자기 실패만 지우며 다른 종류의 시작·성공·실패는 기존 안내를 지우지 않는다. 복사본은 `labels.verifyFailure`와 `labels.resendFailure`를 각 요청 자리의 안내로 사용한다. 서버 오류 코드·계정 잠금·안내창 선택은 프로젝트가 해석하고, 제출을 막을 때 `blocked`를 전달한다. 등록 정보 생성·QR 해석·등록 완료 후 이동은 제품 계약이므로 프로젝트에 남긴다.

## 키트 보장

조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

실행 예: [starter 단위 검사 연결](../../references/apps/starter/src/shared/ui/web-kit/checks/auth.test.tsx.txt). 실제 인증 서버 검증은 소비 프로젝트 책임이다.

- 남은 초는 절대 기한에서 올림 계산하고 0 아래로 내려가지 않는다. 타이머가 늦어져도 다음 갱신·탭 복귀 때 현재 시각으로 다시 계산한다. 요청 직전에는 표시 tick과 무관하게 현재 시각을 검사한다.
- 인증 대기는 새로 고침 뒤에도 같은 `scope`와 절대 기한으로 복원되며 기한은 늘어나지 않는다. 형식이 맞지 않거나 저장소를 쓸 수 없으면 대기 없음으로 본다.
- 코드 기한이 끝나면 확인·Enter 제출을 차단한다. 전체 기한이 끝나면 확인·재전송과 늦은 응답 적용을 차단한다. 입력은 계속 편집할 수 있다. 코드 형식은 요청 전에 검사한다. 기본값은 지정 자리수의 숫자이며 `validateCode`로 제품 규칙을 연결한다. UI와 hook에 같은 함수를 넘기고, 입력의 `inputMode`·`maxLength`도 제품 규칙에 맞춘다(`maxLength: null`은 상한 없음).
- 확인이 성공하고 완료(`onVerified`)만 실패하면 같은 scope 동안 결과를 보관한다. 다음 제출은 확인 요청 없이 완료만 다시 실행하며 코드 기한·형식이 아니라 전체 기한만 본다. 다시 실행하는 `onVerified`는 `verify`가 돌려준 같은 결과 객체(`Object.is`)를 받는다. 무효화·scope 교체·unmount는 보관한 결과를 버린다.
- 확인과 재전송은 종류별 진행 관문을 사용한다. 확인 중에는 확인만, 재전송 중에는 재전송만 막으며 다른 종류는 실행할 수 있다. 성공 콜백이 끝날 때까지 잠금을 유지한다. 실패 후 다시 시도할 수 있다.
- 취소·scope 교체·unmount 뒤의 성공과 실패는 적용하지 않는다. 옛 요청 완료가 새 요청의 pending을 끄지 않는다. 실행 중 요청의 서버 처리를 취소한다고 보장하지는 않는다.
- 인증 단계는 세션을 생성·연장·종료하지 않는다. 시계 보정만 공유한다.

## 검사와 이전

조립 방식만 참고한다. 필드·기본값·문구·권한은 예시 값이며 프로젝트의 원문·결정으로 정한다.

브라우저 조립 예: [starter 브라우저 검사 연결](../../references/apps/starter/tests/e2e/web-kit/auth.spec.ts.txt).

registry `auth`의 단위 연결은 `/testing/unit/auth`, 검사 화면은 `/testing/fixtures/auth`를 쓴다. 이 작은 입구는 Form·Router·Query·zod 설치를 요구하지 않는다. registry `auth`의 단위·브라우저 연결 파일을 실제 복사본과 함께 실행하고 `web-kit-check`를 필수 CI에 둔다. 입력을 바꾸면 `enterCode`·`readCode` 행동 어댑터만 그 모양에 맞춘다. 공통 검사는 입력 개수나 DOM 배치 대신 남은 시간·편집 값·Enter·요청 횟수·결과 적용을 관찰한다. 저장소의 한 칸/여섯 칸 검사는 모양 변경의 예이며 소비처 연결 증명을 대신하지 않는다.

API 요청은 순수한 요청 함수로 제공하고 세션 적용은 성공 콜백에서 연결한다. 인증 전 단계도 쓰는 앱은 위의 공유 시계 객체를 연결한다.

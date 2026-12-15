# 프로젝트 작업 기준

공통 작업 절차는 [agent-workflow-kit](https://github.com/taehyung-lab/agent-workflow-kit#개인이-여러-프로젝트에서-쓰기)을 전역에 설치해 사용한다. 이 저장소의 구조·검사·권한은 아래 기준을 따른다.

## 프로젝트 지도

저장소가 관리하는 근거의 위치와 한 줄 설명만 둔다. 작업 상태는 작업 기록이, 역할 선택은 description이 맡아 관리한다. 이 문서와 프로젝트 전용 스킬은 저장소가 관리한다.

- 제품 원문·사용자 결정·결정권자: 키트는 제품 정책을 갖지 않는다(소비 프로젝트가 소유). 범위·역할 경계는 `docs/decisions/0001-scope-and-boundaries.md`, 배포·검사 책임은 `docs/decisions/0002-distribution.md`, 응답 결정·서버 계약 미확인(E1–E3)은 `docs/decisions/0003-request-response-failure.md`, 세션은 `docs/decisions/0004-session-lifetime.md`, 로그인 인증 단계는 `docs/decisions/0005-auth-challenge.md`, 목록·선택·권한은 `docs/decisions/0006-list-choice-permission.md`, 폼·상세·대화창·진행은 `docs/decisions/0007-form-record-dialog-progress.md`, 소비 앱 구조 계약은 `docs/decisions/0008-project-structure.md`, 완료·발행 조건은 `docs/maintaining.md`. 결정권자는 사용자.
- 코드 진입·상태 관리 위치·외부 계약: 저장소는 키트 패키지 `packages/web-kit`과 소비 검사 앱 `apps/starter`(루트 `README.md`). 키트 구조와 subpath는 `packages/web-kit/README.md` 「구조」와 `packages/web-kit/package.json` `exports`, 동작 소스는 `packages/web-kit/src/`. registry UI 원본은 `packages/ui-registry/src`, 검사 연결은 `packages/ui-registry/checks`, 설치 정의는 `registry.json`, 빌드 JSON은 `public/r`, 실제 소비 복사본은 `apps/starter/src/shared/ui/web-kit`. 사용 계약(보장)은 `packages/web-kit/skills/web-kit-*`가 코드와 같은 버전으로 배포되는 정본이다. 외부 응답 계약은 소비 프로젝트의 `ResponseContract`가 소유한다(`packages/web-kit/src/http.ts`). 응답 해석은 필수 입력이며 Spring 봉투 서버는 `/http`의 `springEnvelope`를 명시적으로 선택한다. 공용화 경계와 선택 칸 결정은 위 결정 기록에서 찾는다.
- 실행·검사 명령·관찰 환경·시험 데이터: 루트 `package.json` scripts(`check`, `starter:sync`, `starter:check`, `registry:build`, `registry:check`), `packages/web-kit/tests/`, `scripts/*.test.mjs`, starter의 `apps/starter/tests/`. 로컬 검사는 Node 24.19로 돌린다(Node 26이나 외부 `NODE_OPTIONS`에서는 jsdom 저장소 검사가 실패한다). CI `.github/workflows/check.yml`은 키트 검사와 같은 commit의 `apps/starter` tarball·registry 복사본의 단위·브라우저 소비 검사를 맡는다. 설치 기록은 `apps/starter/registry-installation.json`, 필수 검사 목록은 `packages/web-kit/src/testing/requirements.json`, 점검 명령은 `web-kit-check`(`packages/web-kit/bin/check-conformance.mjs`)다. 검증 조합 기록·호환성·발행 기준은 `docs/maintaining.md`.
- 권한·보호 대상·작업 한도·질문 통로: 원격 `origin`(public). 발행은 `docs/maintaining.md` 「소비 검사와 발행」의 검증한 산출물만 사용한다. 질문은 사용자.

## 프로젝트 약속

- 키트 보장의 내용은 `packages/web-kit/skills/`가 정본이다. 결정 기록에는 결정·이유·출처만 두고 보장 내용을 다시 적지 않는다(두 곳이 갈라진 적이 있다).
- 키트 문서·코드·주석에는 특정 소비 프로젝트의 사실·정책·화면을 두지 않는다. 이유는 일반화하고 프로젝트 고유 사항은 그 프로젝트 문서에서 관리한다.
- 키트가 맡은 책임은 소비 프로젝트에서 다시 구현하지 않는다. 프로젝트가 맡을 서버 계약·문구·화면 이동·업무 규칙은 프로젝트 입력·연결로 두며 키트 기본값으로 넣지 않는다. 예외: 같은 백엔드를 쓰는 모든 프로젝트에서 뜻이 같은 서버 계약(BoosterLab 공통 결과 코드)은 이름 있는 선택 부품(`/booster-backend`)으로 둘 수 있다. 기본 동작을 바꾸지 않고, 세부 코드의 값·뜻·번역 문구·화면 표시는 담지 않는다(결정 0011). 세부 코드를 읽는 자리와 문구 고르는 순서는 같은 입구가 맡는다(결정 0016).

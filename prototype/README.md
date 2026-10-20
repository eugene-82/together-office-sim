# Together GUI 시제품 (트랙 B — 가짜 이벤트 재생)

설계서 `docs/AI_회사_기획설계서.md` 11.3(트랙 B)의 B-1~B-4 시제품입니다.
**화면의 모든 상태는 시나리오 파일의 가짜 이벤트를 재생한 것이며, 실제 도구(Codex·Claude Code·Antigravity 2.0) 연동 결과가 아닙니다.** 화면 상단에 이 사실을 항상 표시합니다.

## 실행

집 PC에서 처음 설치하거나 Git으로 옮기는 방법은 [최상위 README](../README.md)를 참고하세요. 현재 작업 PC에서 검증한 환경은 Node.js 24.18.0 / npm 11.16.0입니다. 실제 AI 도구나 API 키는 GUI 실행에 필요하지 않습니다.

```bash
cd prototype
npm ci            # package-lock.json 기준 설치(최초 또는 의존성 변경 시)
npm run dev        # http://localhost:5180
npm test           # 재생·전이 규칙·처리 시점·모션 대체·패키지 검증 테스트(vitest)
npm run build      # 타입 검사 + 정적 빌드(dist/)
```

상단 바에서 **재생 / 일시정지 / 다음 이벤트 / 처음으로**, 속도(1×~120×), 시나리오를 고릅니다. 기본 30×이면 15장 시나리오(14:00~14:31, 186개 이벤트)가 약 1분에 끝납니다.
오른쪽 위 **애니메이션**(끄면 렌더 루프 정지 + 목록형 "직원 현황"), **모션 감소**(이동은 순간 이동, 루프 모션은 정지 프레임) 토글이 있습니다. 모션 감소 기본값은 OS 설정을 따릅니다.

## 범위와 설계서 대응

| 설계서 | 구현 위치 |
|---|---|
| B-1 이벤트 스키마(7.2, 8.2) | `src/schema/events.ts` — 봉투(seq·ts·type·source·actor·evidence_level·payload·dispatch_id)와 타입별 페이로드: 직원 연결/활동 상태, 업무, 회의 발언·결정, 보고, 파일 변경(`author_status: confirmed / boss_marked / unknown`), 지시(Dispatch), 예약, 명령 결과 등 |
| 투영·전이 규칙(5장, 7.2) | `src/core/reducer.ts` — E3만으로 완료 불가, 검토 승인·기준 검증 없이 완료 불가, 확인 근거 없는 작성자 단정 금지, 사장 표시는 T0만, 자기 검토 금지, 쓰기 예약 충돌, 발언 한도 등. 위반은 상태를 바꾸지 않고 "거부"로 기록 |
| B-2 가짜 이벤트 재생기 | `src/core/replayer.ts`, `public/scenarios/*.json` — ts 순서 재생, 속도 조절·일시정지·한 단계씩. 재생 시계는 렌더 루프와 별개인 타이머 |
| 15장 종단 예시 | `public/scenarios/s15-budget-report.json` (186 이벤트) |
| 15장에 없는 상태(차단·휴식·일시정지·E3 완료 거부) | `public/scenarios/demo-states.json` |
| 5.3 작업→시각 매핑, 9.5 원칙 | `src/visual/director.ts` — 순수 함수, 직원별 최신 목표만 계산(큐 없음) |
| 9.4 모션 대체 규칙 | `src/visual/motion.ts` — 패키지 키 → `fallbacks` → 엔진 체인 → 내장 기본 캐릭터 |
| B-3 사무실 | `src/render/officeRenderer.ts`(PixiJS 8), `src/ui/OfficeScreen.tsx` — 자리 3개·회의실·휴게실, 경로 그래프 이동, 말풍선 상태 텍스트, 배지, 활동 피드, 하단 직원 상태줄(모든 화면) |
| B-3 회의실 | `src/ui/MeetingScreen.tsx` — 발언 타임라인(입장·근거·제안·쟁점별 동의), 결정 초안·확인, 회의록(결정·담당·검토·완료 기준·미해결 쟁점) |
| B-4 업무 보드·보고 | `src/ui/BoardScreen.tsx`, `src/ui/ReportsScreen.tsx` — 칸반 5열, 기준별 검증 상태·근거 ID, 정기 보고(사실/서술 분리), 파일 변경 작성자 판정, 이벤트 로그(거부 표시), 처리 시점 검증 |
| 9.3 패키지 형식, 9.6 검증 | `public/packages/*`, `src/theme/loader.ts`, `src/theme/validate.ts`, `src/ui/PackagesScreen.tsx` |

결재함·결과물·설정 화면, 지시 입력, 실제 도구 연동 코드는 이번 범위가 아닙니다.

## 개정·근거 계약과 회귀 검증

- 업무는 생성 시 `revision: 1`이다. `task.status_changed`, `task.criterion_updated`, `review.submitted`, `boss.criterion_confirmed`는 대상 개정을 필수로 전달한다. 상태 전이의 revision은 **전이 직전** 값이다. 재작업·재개방, 작업/검토 중 대기·차단 전환은 개정을 올리고 현재 승인·검증·사장 확인을 비운다. 이전 결과는 `TaskWork.history`, `reviews`와 추가 전용 이벤트 로그에 보존한다. 과거 개정 또는 개정 없는 결과는 거부한다.
- 설계 5.4의 전이 표를 강제한다. 작업 시작은 의존 충족·담당자 준비·예약 확보 후, 검토 진입은 현재 개정의 파일 관측 근거 확보 후, 완료는 지정된 다른 직원의 검토 승인·기준 판정·예약 해제 후 가능하다. 완료 재개방은 사장 GUI의 T0 수정 요청만 가능하다. `reworkCount`는 Core가 반려 후 증가시키며 이벤트의 주장으로 덮어쓰지 않는다.
- `in_review`는 구현 완료 후 검토 단계다. `done` 중 `needs_boss`가 있는 경우는 **검토 완료·사장 확인 대기**이며 검증 완료로 표시하지 않는다. 수동 시각 기준은 새 개정마다 다시 `needs_boss`로 판정하고 해당 개정의 사장 확인을 받는다.
- 업무 지시는 `dispatch.state_changed.payload.revision`으로 개정을 고정한다. Core가 먼저 `sent`를 등록하고 직원·업무·개정·목적을 변경하지 못한다. 가짜 직원과 어댑터 출처의 고정 매핑은 reducer에 있으며 도구 출력이 매핑을 만들지 않는다. `command.started`의 테스트에는 `task_id`, `revision`이 필수이고, 성공한 runner E1 종료 근거만 같은 개정의 기준 검증에 사용할 수 있다.
- `tool.edit_reported`는 E2 구조화 보고로 `evidence_id`, `employee_id`, `path`, **`change_id`, `hash_before`, `hash_after`** 및 봉투의 `dispatch_id`를 전달한다. 원장에 등록된 쓰기 지시·직원·연결 어댑터·행위 주체를 검사한 결과만 `editReports`에 저장한다. 이 ID는 도구의 텍스트 출력이나 직원 주장에서 추출하지 않는다. 시제품의 Codex 편집 보고도 가짜이며 실제 Codex 기능 확인을 뜻하지 않는다.
- watcher E1 `file.changed`와 보고의 직원·파일·변경 ID·전후 해시·지시·업무 개정이 모두 일치해야 `confirmed`다. 보고가 늦으면 관측은 먼저 `unknown`으로 표시하고 보고 도착 시 재대조한다. 일치하지 않거나 정보가 부족하면 계속 `unknown`이며 예약/실행 시간은 판정에 쓰지 않는다. 지시 원장보다 먼저 온 보고는 신뢰 근거로 등록하지 않는다. 사장 T0 표시는 이후 보고로 덮어쓰지 않는다.
- 기본 시나리오는 개정·변경 식별 정보를 보강하고 같은 시각의 예약 해제를 완료 직전으로 정렬했다. 재작업 변경본의 시각 기준을 사장 확인 필요로 재판정하는 이벤트 1개를 추가했다. 보조 시나리오는 기존의 “예약 성공” 전이에 대응하는 예약 이벤트 2개를 보완했다. 기존 업무·보고·모션과 E3 완료 거부의 의미는 유지한다.
- `tests/core-regressions.test.ts`, `tests/packages-regressions.test.ts`에서 재작업·지연 결과, 작성자 근거 위조·불일치·역순 도착, JSON 구조·프레임·크기 오류, 패키지별 격리·캐릭터 대체·사무실 안전 모드를 검증한다. 기존 `replay.test.ts` 조건도 그대로 유지한다.

## 테마·캐릭터 패키지 (코드 수정 없이 외형 교체)

```
public/
  company/company.json          # 회사 설정: 직원 ↔ character_ref, 자리(desk_id), theme_ref
  packages/index.json           # 설치된 패키지 목록(실제 앱의 app.db 역할)
  packages/office.basic-studio/ # manifest.json, layout.json(방·가구·자리·경로 그래프), palette.json(UI·사무실 색)
  packages/char.mint-hoodie/    # GPT 기본 (임시 도형)
  packages/char.amber-cardigan/ # Claude 기본 (임시 도형)
  packages/char.sky-beret/      # Gemini 기본 (임시 도형)
  packages/char.pixel-bot/      # 스프라이트 시트(PNG) 예시, 일부 모션 없음 → 대체 규칙 확인용
  packages/char.mannequin/      # idle 모션만 있음 → 대체 규칙 확인용
  packages/char.broken-script/  # 경로 탈출 + .js 포함 → 설치 거부 예시
```

- 캐릭터 manifest는 설계서 9.3 형식(`schema`, `id`, `version`, `engine`, `motions`, `fallbacks`, `spritesheet`+`frameSize`)을 따릅니다. 이미지가 아직 없을 때를 위해 `shapes`(색·머리 모양·소품)와 `poses`(프레임별 포즈)를 쓰는 **임시 도형 모드**를 추가했습니다. `spritesheet`가 있으면 PNG 프레임을 씁니다.
- 외형 바꾸기: 예를 들어 `public/packages/char.mint-hoodie/manifest.json`의 `shapes.body`, `hairStyle`, `accessory`를 고치고 새로고침하면 GPT 캐릭터가 바뀝니다. 다른 캐릭터로 바꾸려면 `company.json`의 `character_ref`를 바꾸거나 화면의 **테마·캐릭터**에서 고릅니다(기록·재생 상태는 유지).
- 사무실 색·배치는 `palette.json`·`layout.json`만 고치면 됩니다. 사무실 테마 manifest의 `stateMapping`으로 작업 상태별 모션·배지·위치(예: 휴식 → 휴게실)를 바꿀 수 있습니다.
- 외부 JSON은 `unknown`으로 받아 중첩 객체/배열·모션·프레임·이미지 분할·레이아웃·팔레트를 런타임 검사한다. manifest 사전 검증을 모두 통과하기 전에는 참조 에셋을 요청하지 않는다. 실패 패키지는 오류 이유와 함께 격리하며 정상 패키지는 계속 로드한다. 선택 캐릭터가 없거나 실패하면 내장 기본 캐릭터와 오류 안내를 표시한다. 사무실/목록/팔레트/레이아웃이 실패하면 외부 에셋이 필요 없는 내장 안전 사무실로 시작하고 실패를 표시한다.
- 사무실과 모션 미리보기는 각자의 Pixi 렌더러 자원만 해제한다. 미리보기 종료나 캐릭터 교체가 다른 화면의 전역 렌더링 자원을 해제하지 않으며, 이미 해제된 렌더러의 지연 로딩 결과는 적용하지 않는다.
- 스프라이트 예시는 `npm run gen:sprites`(`scripts/gen-pixel-bot.mjs`)로 다시 만들 수 있습니다.

## 작업 상태와 시각 상태의 분리(R-24) — 확인 방법

- 재생기는 자체 타이머로 이벤트를 리듀서에 넣고, 렌더러는 디렉터가 계산한 최신 목표만 받아 그립니다. 렌더러는 재생기·저장소에 아무것도 되돌려 보내지 않고, 구독자 오류는 무시됩니다.
- 회의 소집과 첫 발언 지시는 같은 시각에 처리되고(이동 애니메이션을 기다리지 않음), 상태 텍스트는 캐릭터가 걷는 중에도 즉시 "회의 발언 중"으로 바뀝니다.
- **보고·기록 → 처리 시점 검증** 탭에서 이벤트별 예정 시각·반영 시각·벽시계 지연을 볼 수 있습니다. 애니메이션을 켜고/끄고 같은 속도로 재생해 비교합니다.
- `npm test`의 "시각 상태는 작업 상태 처리를 늦추지 않는다" 테스트는 무거운·오류 나는 시각 구독자가 있을 때와 없을 때의 처리 기록(seq·예정·반영 가상 시각)과 최종 상태가 같음을 확인합니다.

## 알려진 한계

- Electron 포장, Core 프로세스 분리, SQLite 저장은 하지 않았습니다(브라우저에서 도는 Vite 앱). 재생기는 개발 도구로만 남길 예정입니다(11.3).
- 패키지의 파일 목록 검증은 manifest의 `files` 항목 기준입니다(브라우저는 폴더를 나열할 수 없음). 실제 앱은 폴더를 직접 검사해야 합니다.
- 재생 타이머는 20ms 간격이라 가상 시각 오차가 최대 `배속 × 20ms`입니다. 브라우저가 백그라운드 탭의 타이머를 늦추면 재생도 같이 늦어집니다(렌더링과는 무관).
- 캐릭터 그림은 임시 도형입니다. 그래픽 스타일(Q-12)이 정해지면 같은 manifest 형식으로 스프라이트 시트를 넣으면 됩니다.

# Together

AI 직원이 회의·업무 분담·구현·검토·보고를 진행하는 작업 공간을 설계하는 프로젝트입니다.
현재 실행 가능한 것은 **가짜 이벤트를 재생하는 브라우저 GUI 시제품**입니다. 실제 Codex·Claude Code·Antigravity를 실행하거나 프로젝트 파일을 편집하지 않습니다.

집 PC에서는 이 저장소를 내려받아 `prototype` 폴더에서 실행하면 됩니다. 기존 PC의 `node_modules`나 `dist`를 복사할 필요는 없습니다.

## 시제품의 이벤트 재생 구조

```mermaid
flowchart TB
    S["시나리오 JSON"] --> R["Replayer · 가상 시계"]
    U["재생 · 일시정지 · 배속 · 한 단계씩"] --> R
    R -->|시간순 이벤트| E["EventStore · 이벤트 기록"]
    E --> F{"리듀서의 전이 규칙 충족?"}
    F -->|예| A["업무와 직원 상태 갱신"]
    F -->|아니요| B["기존 업무 상태 유지 · 거부 기록"]
    A --> P["React · useProjection"]
    B --> P
    P --> T["업무 보드 · 회의 · 보고"]
    P --> O["사무실 캔버스 또는 직원 현황 목록"]
```

재생 타이머는 화면을 그리는 루프와 별도로 동작합니다. 애니메이션을 꺼도 시나리오 재생은 계속되며 직원 현황은 목록으로 표시됩니다.

## 준비물

- **Git**: [Git 설치](https://git-scm.com/downloads).
- **Node.js 24.x와 함께 설치되는 npm**: [Node.js 설치](https://nodejs.org/en/download). 현재 작업 PC에서 확인한 버전은 Node.js `24.18.0`, npm `11.16.0`입니다.
- 브라우저. 현재 GUI는 Windows의 Codex 내장 브라우저에서 검증했습니다.
- 최초 의존성 설치 시 인터넷 연결.

GUI 시제품 실행에는 Python, Docker, 데이터베이스, API 키나 AI 도구 로그인이 필요하지 않습니다. `experiments`의 실제 도구 연동 실험은 별도 작업이며 아래 실행 과정에 포함하지 않습니다.

설치 후 **새 터미널**을 열어 확인합니다.

```powershell
git --version
node --version
npm --version
```

## 집에서 처음 실행하기

먼저 아래 “현재 PC에서 Git에 처음 올리기”를 완료하거나, 이미 올라간 저장소 URL을 준비합니다. 명령의 `복사한_저장소_URL`은 실제 저장소 URL로 바꿉니다.

```powershell
# 원하는 작업 폴더에서 실행. together 폴더는 Git이 새로 만듭니다.
git clone "복사한_저장소_URL" together
cd together/prototype

# 저장소의 package-lock.json에 기록된 버전으로 설치
npm ci

# 개발 서버 시작
npm run dev
```

터미널에 표시된 [http://localhost:5180/](http://localhost:5180/)을 엽니다. 서버가 실행 중인 터미널은 열어 두고, 종료할 때 `Ctrl+C`를 누릅니다. 다음 실행부터는 `prototype`에서 `npm run dev`만 실행하면 됩니다.

- `public/company/company.json`의 `C:\work\budget-app`은 가짜 회사 설정값입니다. 집 PC에 그 폴더를 만들거나 경로를 수정할 필요가 없습니다.
- 시나리오 속 `npm test`, 파일 변경, 미리보기 URL `localhost:5173/reports`도 재생 데이터입니다. 별도의 가계부 앱 서버는 실행되지 않습니다. Together GUI 접속 주소는 `localhost:5180`입니다.
- `index.html`을 파일 탐색기에서 직접 여는 대신 개발 서버 주소로 접속해야 합니다.

## 화면에서 확인할 것

1. 상단의 **재생**을 누릅니다. 기본 30배속에서 기본 시나리오는 약 1분입니다. 120배속으로 빠르게 볼 수도 있습니다.
2. **업무 보드**에서 완료 업무 3개, 대기 업무 T-4, T-2의 개정 2·재작업 1회를 확인합니다.
3. **보고·기록 → 파일 변경**에서 직원 확인됨 6건과 사장 표시 1건, 판정 근거를 확인합니다.
4. **테마·캐릭터**에서 GPT 캐릭터를 바꾸고 사무실로 돌아옵니다. 업무 기록은 유지됩니다. **회사 설정값으로 되돌리기**로 기본 외형을 복원할 수 있습니다.
5. 상단 시나리오를 **상태 데모 — 차단·휴식·일시정지·거부**로 바꿔 재생합니다. 직원 자기 보고(E3)의 완료 요청이 거부되고 차단·휴식 상태가 표시됩니다.

화면·속도·외형 선택은 해당 브라우저의 로컬 저장소에만 남습니다. 업무 재생 상태는 새로고침 시 초기화되며, PC 사이에서 자동 동기화되지 않습니다. 서로 다른 브라우저나 포트의 설정도 별개입니다.

## 테스트와 빌드

서버 터미널을 유지하려면 **별도 터미널**을 열고 `prototype`에서 실행합니다.

```powershell
npm test
npm run build

# 빌드한 결과를 로컬에서 확인하고 싶을 때
npm run preview
```

`preview`의 접속 주소는 실행 후 터미널에 표시됩니다. 빌드 결과는 `prototype/dist`에 생깁니다. 최신 수정 검증 기록은 [검증결과](prototype/검증결과.md)를 참고하세요.

- 테스트 중 보이는 “시각 계층 오류”는 기존 테스트가 의도적으로 던지는 오류입니다. 마지막의 테스트 통과/실패 결과를 확인합니다.
- 빌드의 500 kB 초과 청크 경고는 현재 남아 있는 경고입니다. 빌드 실패와는 구분합니다.
- 파손 패키지 회귀 검증은 `npm test`로 실행할 수 있습니다. 기본 에셋을 직접 망가뜨릴 필요가 없습니다. `char.broken-script`는 원래부터 포함된 거부 예시이므로 격리 표시가 정상입니다.

## 현재 PC에서 Git에 처음 올리기

현재 작업 경로는 `C:\Users\SSAFY\Desktop\together`입니다. **이 문서 작성 시점에는 최상위 Git 저장소가 없었습니다.** 이미 저장소를 만든 상태라면 `git init`과 `remote add`를 반복하지 말고 먼저 `git status`, `git remote -v`로 확인합니다.

GitHub 등에서 **파일이 없는 빈 저장소**를 만든 다음, 아래 명령을 직접 실행합니다. 저장소를 만들 때 README·라이선스·gitignore 자동 생성은 선택하지 않습니다. 프로젝트의 로컬 README와 `.gitignore`를 그대로 올립니다.

```powershell
cd C:\Users\SSAFY\Desktop\together
git init -b main
git add .
git status --short

# 위 목록을 확인한 후 실행
git commit -m "Add Together GUI prototype and setup guide"
git remote add origin "복사한_저장소_URL"
git push -u origin main
```

최상위 `.gitignore`는 다음을 제외합니다. 기존 파일을 삭제하는 설정은 아닙니다.

| Git에 포함 | Git에서 제외 |
|---|---|
| README·설계서·검증 기록 | `node_modules`, `dist`, `coverage` |
| `prototype/src`, `tests`, `scripts` | `.env`와 로컬 환경 파일 (`.env.example`은 포함 가능) |
| `prototype/public`의 시나리오·패키지·PNG·LICENSE | `experiments/logs`의 원문 로그 |
| `package.json`, **`package-lock.json`**, TypeScript·Vite 설정 | `experiments/sandbox`의 로컬 실험 폴더/중첩 저장소 |
| `prototype/screenshots`의 검증 이미지 | 임시 로그·Python 캐시 |
| `experiments/results.md`, `experiments/scripts` | OS 임시 파일 |

`experiments/results.md`가 참조하는 원문 로그와 sandbox는 로컬 실험 자료로 남고 Git에는 올라가지 않습니다. GUI 실행에는 필요하지 않습니다. 원문까지 공유할 필요가 생기면 별도로 내용을 검토한 뒤 포함 범위를 결정합니다.

`git status --short`에 `node_modules`, `dist`, `.env`, 실험 원문 로그가 보이면 커밋 전에 제외 상태를 확인합니다. `.gitignore`는 이미 추적 중인 파일에는 소급 적용되지 않습니다. `package-lock.json`과 `public`의 에셋은 집에서 같은 상태로 실행하는 데 필요하므로 함께 올립니다.

## 두 PC에서 이어서 작업하기

작업을 끝낸 PC에서 변경을 확인하고 커밋·push한 뒤, 다른 PC에서 pull합니다. Git이 전송하는 것은 커밋된 파일이며, 로컬 수정·브라우저 설정은 자동으로 옮겨지지 않습니다.

집 PC의 **저장소 최상위**에서:

```powershell
git status
# 로컬 수정이 없다면 최신 커밋 받기
git pull --ff-only
cd prototype

# 최초 설치 또는 package.json/package-lock.json이 바뀌었을 때
npm ci
npm run dev
```

로컬 수정이 있다면 먼저 내용을 확인하고 본인 작업을 커밋하는 등 보존한 뒤 pull합니다. 충돌이나 분기 오류가 나면 강제 덮어쓰기 대신 두 PC의 변경을 확인합니다.

## 실행 문제 해결

| 증상 | 확인·해결 |
|---|---|
| `node` 또는 `npm`을 찾을 수 없음 | Node.js 설치 후 터미널을 완전히 다시 열고 버전 확인 |
| PowerShell에서 `npm.ps1` 실행 정책 오류 | 시스템 정책을 바꾸는 대신 `npm.cmd ci`, `npm.cmd run dev`, `npm.cmd test`처럼 실행하거나 명령 프롬프트 사용 |
| `package.json`을 찾을 수 없음 | 현재 폴더가 저장소 최상위가 아니라 **`prototype`**인지 확인 |
| `Port 5180 is already in use` | 이미 열린 Together 서버가 있는지 확인. 다른 포트를 쓰려면 `npm run dev -- --port 5181` 후 출력된 주소로 접속 |
| `npm ci`에서 lockfile 불일치 오류 | 같은 커밋의 `package.json`과 `package-lock.json`인지 확인. 설치를 위해 잠금 파일부터 삭제하지 않기 |
| 패키지 오류 안내/기본 캐릭터 표시 | **테마·캐릭터**의 오류 이유 확인. 필요한 `public/packages` 파일까지 Git에 포함됐는지 확인 |
| 캐릭터가 보이지 않거나 그래픽 오류 | 브라우저 하드웨어 가속/WebGL 지원 확인. 상단 **애니메이션**을 끄면 직원 목록으로 상태 확인 가능 |
| 다른 PC에서 진행 상태가 안 보임 | 현재 시제품은 재생 상태를 저장·동기화하지 않음. 같은 시나리오를 처음부터 재생 |

## 폴더와 다음에 읽을 문서

```text
together/
  README.md                       집 PC 설치·실행·Git 안내
  docs/AI_회사_기획설계서.md         제품 요구사항과 설계
  prototype/                      실행 가능한 GUI 시제품
    README.md                     구조·이벤트 계약·테마 설명
    검증결과.md                    회귀 테스트와 실제 GUI 검증 기록
    src/                          React UI, 이벤트 리듀서, 렌더러
    public/                       가짜 시나리오·회사 설정·기본 에셋
    tests/                        자동 테스트
    package.json / package-lock.json
  experiments/                    별도의 실제 도구 연동 실험 자료
```

- [GUI 구현 설명](prototype/README.md)
- [최신 수정 검증 기록](prototype/검증결과.md)
- [제품 기획·설계서](docs/AI_회사_기획설계서.md)
- [별도 연동 실험 결과](experiments/results.md)

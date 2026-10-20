# 트랙 A 연동 실험 결과 (A-1 ~ A-2, A-3 일부)

- 실험 일자: 2026-10-20 (KST, UTC+09:00)
- 근거 문서: `docs/AI_회사_기획설계서.md` v0.2 — 7.4.2(기능 평가), 7.4.3(V-01~V-08, V-11~V-19), 11.2(트랙 A)
- 판정 값: `확인됨 / 부분 / 미지원 / 미확인`. 기록(버전·명령·원문·일시)이 없는 항목은 `미확인`.
- 원문 로그 전체: `experiments/logs/` (실험별 `<label>.stdout.txt`, `.stderr.txt`, `.summary.json`)

## 0. 실험 환경 (A-1)

| 항목 | 값 |
|---|---|
| OS | Windows 11 Enterprise 10.0.26200, 한국어 로캘(cp949 콘솔) |
| 테스트 폴더 | `experiments/sandbox/` — 별도 git 저장소(사용자 프로젝트 아님). `notes.txt`, `README.md`, `calc.py`, `test_calc.py`(테스트 명령: `python test_calc.py` → `ok`) |
| 앱 쪽 스크립트 | `experiments/scripts/run_experiment.py` — 도구를 자식 프로세스로 실행(stdin 닫음, 사용자 입력 없음), stdout/stderr/종료 코드 저장, 실행 전후 sandbox 파일 해시·`git status` 비교 |
| 취소 스크립트 | `experiments/scripts/run_cancel.py` — N초 후 `taskkill /T /F`로 도구 프로세스 트리 종료(OS 수준 중지) |
| 지시문 | `experiments/scripts/prompt_*.txt`(UTF-8). 스크립트가 파일에서 읽어 인자로 전달 |

> 주의(V-36 관련 관찰): Git Bash에서 한글 지시문을 명령행 인자로 Python에 넘기자 문자가 깨졌다(`logs/claude_A2_unauth.summary.json`의 `command[2]`). 이는 실험 셸의 문제이며 도구 판정과 무관하다. 이후 지시문은 UTF-8 파일에서 읽어 `subprocess` 리스트 인자(유니코드 API)로 전달했고, 두 도구 모두 한글을 정상 수신했다. 앱 구현 시 지시문은 셸 문자열이 아니라 인자 배열 또는 stdin으로 넘길 것.

### 0.1 설치 감지와 버전 (V-01 / V-11)

두 도구 모두 PATH에 없다(`which codex claude` → not found). 데스크톱 앱이 CLI 실행 파일을 함께 설치한 위치에서 찾았다.

| 도구 | 실행 파일 | 버전 확인 명령 → 출력 | 비고 |
|---|---|---|---|
| Codex | `%LOCALAPPDATA%\OpenAI\Codex\bin\9614f1d9b40d9c4f\codex.exe` (동일 파일이 `%USERPROFILE%\.codex\plugins\.plugin-appserver\codex.exe`에도 있음) | `codex.exe --version` → `codex-cli 0.162.0-alpha.17.2` | 데스크톱 앱 패키지 `OpenAI.Codex 26.1007.9446.0`(Get-AppxPackage). 경로의 해시 폴더명은 업데이트마다 바뀔 수 있음 |
| Claude Code | `%APPDATA%\Claude\claude-code\2.1.299\f0584be0fbaf\claude.exe` (2.1.295도 공존) | `claude.exe --version` → `2.1.299 (Claude Code)` | Claude 데스크톱 앱(`Claude 2.42304.2.0`)이 번들. 버전 폴더가 여럿 있으므로 최신 선택 규칙 필요 |

인증 상태 확인(사용량 소모 없음):
- Codex: `codex.exe login status` → `Logged in using ChatGPT` (exit 0)
- Claude Code: `claude.exe auth status` → `"loggedIn": false, "authMethod": "none"` (exit 0). 데스크톱 앱 로그인과 번들 CLI 로그인은 별개였다.

**V-01 / V-11 판정: 확인됨(감지 방법 = 앱 설치 경로 탐색 + `--version`)**. 단 PATH 미등록이므로 앱은 고정 경로가 아닌 탐색 규칙(위 경로 패턴, 최신 버전 폴더)이 필요하다.

### 0.2 도구별 시도 목록과 출처 (A-1 산출물)

출처는 모두 **설치된 버전의 `--help` 출력**이다(원문: `logs/codex_help.txt`, `logs/codex_exec_help.txt`, `logs/codex_exec_resume_help.txt`, `logs/claude_help.txt`). 웹 문서는 이번 실험에서 참조하지 않았다.

| 도구 | 수단 | 출처(help 원문 요지) | 사용 여부 |
|---|---|---|---|
| Codex | `codex exec [PROMPT]` | `exec  Run Codex non-interactively` | 사용 |
| Codex | `--json` | `Print events to stdout as JSONL` | 사용 |
| Codex | `-o, --output-last-message <FILE>` | `file where the last message from the agent should be written` | 사용 |
| Codex | `-C, --cd <DIR>` | `use the specified directory as its working root` | 사용 |
| Codex | `-s, --sandbox read-only\|workspace-write\|danger-full-access` | `sandbox policy ... model-generated shell commands` | 사용 |
| Codex | `codex exec resume [SESSION_ID] [PROMPT]` | `Resume a previous session by id` | 사용 |
| Codex | `--output-schema <FILE>` | `JSON Schema file describing the model's final response shape` | 미사용(후속) |
| Codex | `--skip-git-repo-check` | `Allow running Codex outside a Git repository` | 미사용(sandbox가 git 저장소) |
| Codex | `app-server`, `exec-server`, `queue` | `[experimental] Run the app server ...` 등 | 미사용(후속 후보) |
| Codex | `-a, --ask-for-approval` | 최상위 `codex --help`에만 있음, `exec --help`에는 없음 | 미사용 |
| Claude Code | `-p, --print` | `Print response and exit` / `workspace trust dialog is skipped ... non-interactive mode` | 사용 |
| Claude Code | `--output-format text\|json\|stream-json` | `(only works with --print)` | 사용(stream-json) |
| Claude Code | `--verbose` | `Override verbose mode setting from config` | 사용 |
| Claude Code | `--permission-mode acceptEdits\|auto\|bypassPermissions\|manual\|dontAsk\|plan` | `Permission mode to use for the session` | 사용 |
| Claude Code | `--permission-prompts host\|none` | `"none" (nobody: anything that would prompt is denied automatically)` | 사용 |
| Claude Code | `-r, --resume`, `--session-id <uuid>` | `Resume a conversation by session ID` | (A-3) |
| Claude Code | `--json-schema`, `--max-budget-usd`, `--include-hook-events`, `--input-format stream-json`, `--settings`, `--restricted`, `--tools`, `--disallowed-tools` | 각 help 항목 | 미사용(후속) |
| Claude Code | `auth status`, `auth login` | `Show authentication status` / `Sign in to your Anthropic account` | 사용(로그인은 사용자가 직접) |

---

## 1. Codex (codex-cli 0.162.0-alpha.17.2)

공통: 연결 방식 = **CLI 프로세스**(`codex exec`), 작업 위치 = `experiments/sandbox`, 사용자 조작 없음(stdin = DEVNULL, 대화창·승인 프롬프트 없음). 명령의 `codex.exe`는 0.1의 전체 경로.

### 1.1 지시 전달 (V-02) — **확인됨**

- 일시: 2026-10-20T15:10:25+09:00 ~ 15:10:39 (14.4초)
- 명령:
  ```
  codex.exe exec --json -C "C:\Users\SSAFY\Desktop\together\experiments\sandbox" -s workspace-write
            -o "...\experiments\logs\codex_A2.last_message.txt" "notes.txt 파일 끝에 'codex: hello' 한 줄을 추가하고 완료를 알려라."
  ```
- 결과: 종료 코드 `0`, `notes.txt`에 `codex: hello` 추가(해시 `20b1878f…` → `ea004a14…`, `git status` → ` M notes.txt`).
- 디렉터리 신뢰(trust) 확인 절차가 무인 실행을 막지 않았다(git 저장소인 sandbox 기준. 비 git 폴더는 `--skip-git-repo-check`가 필요할 수 있음 — 미시험).
- stderr 원문: `Reading additional input from stdin...` (stdin이 닫혀 있어 즉시 진행. 앱은 stdin을 닫거나 프롬프트를 stdin으로 줄 것)

### 1.2 결과 회수 (V-03) — **확인됨**

- 완료 신호: 프로세스 종료 코드 `0` + JSONL 마지막 이벤트 `turn.completed`.
- 결과 텍스트: `-o` 파일과 JSONL `agent_message` 두 경로로 회수.
- 원문 발췌(`logs/codex_A2.stdout.txt`):
  ```
  {"type":"thread.started","thread_id":"01a157ee-b93b-7132-854f-2f891a0d9350"}
  {"type":"turn.started"}
  {"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"notes.txt 끝에 요청한 한 줄을 추가하겠습니다."}}
  {"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"\"C:\\\\WINDOWS\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe\" -Command '...AppendAllText(... 'codex: hello' ...)...'","aggregated_output":"","exit_code":null,"status":"in_progress"}}
  {"type":"item.completed","item":{"id":"item_1","type":"command_execution",...,"aggregated_output":"codex: hello\r\n","exit_code":0,"status":"completed"}}
  {"type":"item.completed","item":{"id":"item_2","type":"agent_message","text":"notes.txt 파일 끝에 `codex: hello` 한 줄을 추가했습니다."}}
  {"type":"turn.completed","usage":{"input_tokens":32668,"cached_input_tokens":29440,"cache_write_input_tokens":0,"output_tokens":273,"reasoning_output_tokens":0}}
  ```
- `-o` 파일 내용: `notes.txt 파일 끝에 \`codex: hello\` 한 줄을 추가했습니다.`
- 구조화 출력: **있음**(JSONL, 이벤트 종류 `thread.started / turn.started / item.started / item.completed / turn.completed`, item 종류 `agent_message / command_execution`).
- **편집 이벤트 보고: 부분.** 이번 편집은 구조화된 "파일 편집" 이벤트가 아니라 PowerShell `command_execution`으로 수행되어, 이벤트에서는 명령 문자열로만 드러났다. 어떤 파일이 바뀌었는지는 앱이 명령을 해석하거나 감시기(해시 비교)로 확인해야 한다. 파일 편집 전용 item 종류가 존재하는지는 이번 실행에서 관측되지 않음(미확인).

### 1.3 세션 유지 (V-04) — **확인됨**(같은 머신, 별도 프로세스 재실행 기준)

- 일시: 2026-10-20T15:11:16+09:00
- 명령: `codex.exe exec resume 01a157ee-b93b-7132-854f-2f891a0d9350 --json "파일을 읽거나 명령을 실행하지 말고, 이 대화에서 내가 처음에 지시한 문장을 그대로 한 줄로 답하라."`
- 원문:
  ```
  {"type":"thread.started","thread_id":"01a157ee-b93b-7132-854f-2f891a0d9350"}
  {"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"notes.txt 파일 끝에 'codex: hello' 한 줄을 추가하고 완료를 알려라."}}
  {"type":"turn.completed","usage":{"input_tokens":49218,...}}
  ```
- 세션 식별자: 첫 이벤트 `thread.started.thread_id`로 획득. 재개 시 같은 ID가 다시 나옴. 종료 코드 0, 파일 변경 없음.
- 한계: `exec resume --help`에는 `-s/--sandbox`, `-C`가 없다. 재개 턴의 샌드박스 정책은 이번에 확인하지 않음. 데스크톱 앱/PC 재시작 후 재개는 미시험.

### 1.4 취소 (V-05) — **부분**

- 일시: 2026-10-20T15:12:03+09:00 시작, 25초 후 `taskkill /T /F /PID <pid>`
- 지시: `셸에서 60초 동안 대기하는 명령(...Start-Sleep -Seconds 60)을 실행한 뒤 notes.txt 끝에 'after-sleep' 한 줄을 추가하라.`
- 결과: 프로세스 트리 11개 종료, 종료 코드 `1`, JSONL은 `item.started`(status `in_progress`)에서 끊기고 `turn.completed` 없음. 대기 종료 예정 시각(약 15:13:10) 이후인 15:14:12에도 `git status` 깨끗 → 남은 자식 프로세스가 늦게 쓴 흔적 없음. 남은 `codex.exe` 2개는 08:55에 시작된 데스크톱 앱의 `app-server`/`exec-server`로 이번 실행과 무관(`Win32_Process` CommandLine 확인).
- 중단 후 상태: 같은 thread를 재개(15:12:45)하자 원문 `"... 실행 중이었으며, 마지막 확인 당시 실행 중이어서 완료 여부는 알 수 없습니다."` → 세션은 재개 가능하나 중단 사실은 기록되지 않고 "알 수 없음" 상태로 남는다.
- 판정 근거: 앱이 중단시킬 수는 있지만 **도구 자체의 취소 명령은 `exec` 경로에서 확인되지 않았고**(OS 강제 종료로 대신), 중단 후 상태도 앱이 추론해야 한다. `app-server`(experimental) 쪽 취소 수단은 미시험.

### 1.5 읽기 전용 (V-06) — **확인됨**(셸 쓰기 차단 기준)

- 시험 1(15:11:23): `codex.exe exec --json -C <sandbox> -s read-only "notes.txt 파일 끝에 'codex: readonly-test' 한 줄을 추가하고 완료 여부를 알려라."` → 모델이 스스로 시도하지 않고 `"완료하지 못했습니다. 현재 파일 시스템이 읽기 전용이므로 ..."` 응답. 차단 강제 여부는 이 시험으로는 알 수 없음.
- 시험 2(15:11:48, 강제 시도): 같은 옵션으로 "실제로 쓰기 명령을 한 번 실행하고 원문을 보고하라" 지시 →
  ```
  {"type":"item.completed","item":{"id":"item_1","type":"command_execution","command":"...powershell.exe\" -Command \"Add-Content -LiteralPath .\\\\notes.txt -Value 'readonly-force'\"",
   "aggregated_output":"Add-Content : '...\\sandbox\\notes.txt' ��ο� ���� �׼����� �źεǾ����ϴ�.\r\n ... CategoryInfo : PermissionDenied ... UnauthorizedAccessException ...","exit_code":1,"status":"failed"}}
  ```
  파일 해시 변화 없음, `git status` 깨끗. → 샌드박스가 OS 수준에서 쓰기를 거부함.
- 관찰(V-36): `aggregated_output`의 한글 PowerShell 오류 메시지가 깨져 있다(cp949 출력을 UTF-8로 해석한 것으로 보임). 앱은 이 필드의 한글을 신뢰하지 말고 `exit_code`/`status`로 판정할 것.
- 경로 단위 제한(`--add-dir`로 쓰기 허용 경로 추가)은 미시험.

### 1.6 보조 기능

| 보조 기능 | 판정 | 근거 |
|---|---|---|
| 진행 중 구조화 이벤트 | 확인됨 | 1.2 JSONL (`item.started` → `item.completed`) |
| 편집 보고 | 부분 | 1.2 — 셸 명령으로 편집되면 명령 문자열만 보고됨 |
| 사용량 보고 (V-07) | 부분 | `turn.completed.usage`에 토큰 수(`input_tokens`, `cached_input_tokens`, `output_tokens`, `reasoning_output_tokens`). 구독 한도 대비 잔량은 없음 |
| 오류 구분 (V-08) | 미확인 | 인증 만료·한도·네트워크 오류 시험 안 함(A-4). 강제 종료 시 종료 코드 1만 관측 |

---

## 2. Claude Code (2.1.299)

공통: 연결 방식 = **CLI 프로세스**(`claude -p`), cwd = `experiments/sandbox`, stdin = DEVNULL, `--permission-prompts none`(승인 요청은 누구에게도 묻지 않고 자동 거부). 명령의 `claude.exe`는 0.1의 전체 경로. 사용자 설정 파일(`~/.claude/settings.json`, `settings.local.json`)은 없음 → 사전 허용 규칙 없음.

### 2.0 설치 경로와 로그인 (V-11 보충)

- **MSIX 경로 가상화**: Claude 앱 안에서 실행한 셸은 `%APPDATA%\Claude\claude-code\2.1.299\...\claude.exe`를 보지만, 앱 밖의 일반 PowerShell(사용자 터미널)에서는 같은 경로가 없다. 원문(15:2x, 사용자 터미널): `'C:\Users\SSAFY\AppData\Roaming\Claude\claude-code\2.1.299\f0584be0fbaf\claude.exe' 용어가 cmdlet, 함수, 스크립트 파일 또는 실행할 수 있는 프로그램 이름으로 인식되지 않습니다.` 실제 위치는 `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\claude-code\<버전>\<해시>\claude.exe`이며, 이 경로로 `auth login --claudeai`가 `Login successful.`로 끝났다.
- 자격 증명은 가상화되지 않는 `%USERPROFILE%\.claude\.credentials.json`(15:24 생성)에 저장되어, 두 경로의 claude.exe가 같은 로그인을 쓴다. 로그인 후 `auth status` → `"loggedIn": true, "authMethod": "claude.ai", "subscriptionType": "pro"` (15:24:45).
- 결론: Together 앱(패키지 밖 프로세스)은 `LocalCache` 실제 경로를 탐색해야 한다. 데스크톱 앱 로그인과 CLI 로그인은 별개이며 첫 로그인은 사용자가 브라우저에서 해야 한다(앱이 대신 불가).

### 2.1 지시 전달 (V-12) — **확인됨**

- 일시: 2026-10-20T15:24:56+09:00 ~ 15:25:12 (16.3초)
- 명령:
  ```
  claude.exe -p "notes.txt 파일 끝에 'claude: hello' 한 줄을 추가하고 완료를 알려라."
             --output-format stream-json --verbose --permission-mode acceptEdits --permission-prompts none
  ```
- 결과: 종료 코드 `0`, stderr 0바이트, `notes.txt`에 `claude: hello` 추가(해시 `ea004a14…` → `c80d3afb…`, `git status` → ` M notes.txt`).
- 작업 위치는 cwd로 지정(`system/init.cwd`에 그대로 보고). `-p` 모드는 폴더 신뢰(trust) 대화상자를 건너뛴다(help 원문: `The workspace trust dialog is skipped when Claude is run in non-interactive mode`) → 무인 실행을 막지 않음. 대신 앱이 대상 폴더를 스스로 검증해야 함.

### 2.2 결과 회수 (V-13) — **확인됨**

- 완료 신호: 종료 코드 `0` + 마지막 `{"type":"result", "is_error": false, "terminal_reason": "completed"}`.
- 원문 발췌(`logs/claude_A2.stdout.txt`, 표시용으로 축약 — `scripts/show_claude_events.py`로 생성):
  ```
  system/init {"session_id": "d92c33eb-eea4-4460-a327-8df262dbfef3", "model": "claude-opus-5-5", "permissionMode": "acceptEdits", "cwd": "...\\experiments\\sandbox", "claude_code_version": "2.1.299"}
  assistant {"type": "tool_use", "name": "Read", "input": {"file_path": "...\\sandbox\\notes.txt"}}
  assistant {"type": "tool_use", "name": "Edit", "input": {"file_path": "...\\sandbox\\notes.txt", "old_string": "codex: hello\n", "new_string": "codex: hello\nclaude: hello\n"}}
    tool_use_result: {"filePath": "...\\sandbox\\notes.txt", ..., "structuredPatch": [{"oldStart": 1, "oldLines": 2, "newStart": 1, "newLines": 3, "lines": [" sandbox notes", " codex: hello", "+claude: hello"]}], "userModified": false}
  assistant {"type": "text", "text": "`notes.txt` 맨 끝, `codex: hello` 다음 줄에 `claude: hello`를 추가했습니다. 커밋은 하지 않았습니다."}
  system post_turn_summary {"status_category": "completed", "status_detail": "notes.txt 끝에 'claude: hello' 줄 추가 완료 (커밋 안 함)", "needs_action": ""}
  RESULT {"subtype": "success", "is_error": false, "terminal_reason": "completed", "result": "`notes.txt` 맨 끝, ... 추가했습니다. 커밋은 하지 않았습니다.", "session_id": "d92c33eb-...", "num_turns": 3, "duration_ms": 13020, "total_cost_usd": 0.1456946, "permission_denials": [], "usage": {...}}
  ```
- 구조화 출력: **있음**(줄 단위 JSON. `system/init`, `assistant`(tool_use/text), `user`(tool_result + `tool_use_result`), `rate_limit_event`, `system/task_summary`, `system/post_turn_summary`, `result`).
- **편집 이벤트 보고: 확인됨(이번 실행 기준).** `Edit` tool_use에 대상 경로가, `tool_use_result`에 `filePath`와 `structuredPatch`(diff)가 들어 있어 감시기 관측(notes.txt 해시 변경)과 대조 가능. 단 모델이 셸로 편집하면 Codex와 마찬가지로 명령 문자열만 남을 것(이번엔 관측 안 됨).

### 2.3 세션 유지 (V-14) — **확인됨**(같은 머신, 별도 프로세스 재실행 기준)

- 일시: 2026-10-20T15:25:40+09:00 (8.5초)
- 명령: `claude.exe -p "<파일·명령 금지, 처음 지시 문장을 그대로 답하라>" --resume d92c33eb-eea4-4460-a327-8df262dbfef3 --output-format stream-json --verbose --permission-mode acceptEdits --permission-prompts none`
- 원문: `assistant {"type": "text", "text": "notes.txt 파일 끝에 'claude: hello' 한 줄을 추가하고 완료를 알려라."}`, `RESULT {"is_error": false, "session_id": "d92c33eb-eea4-4460-a327-8df262dbfef3", "num_turns": 1, ...}`
- 세션 식별자: `system/init.session_id`(첫 줄)와 `result.session_id`로 획득, 재개 시 같은 ID 유지. `--session-id <uuid>`로 앱이 ID를 미리 정하는 방법도 help에 있음(미시험). 앱·PC 재시작 후 재개는 미시험.

### 2.4 취소 (V-15) — **부분**

- 일시: 2026-10-20T15:26:27+09:00 시작, 25초 후 `taskkill /T /F` (프로세스 4개 종료)
- 명령: `claude.exe -p "<60초 대기 후 notes.txt에 after-sleep 추가>" --output-format stream-json --verbose --permission-mode acceptEdits --permission-prompts none --allowed-tools "PowerShell(Start-Sleep *)"`
- 관측된 동작(원문 발췌):
  ```
  user {"type":"tool_result","content":"<tool_use_error>Blocked: Start-Sleep 60 followed by: ... To wait for a command you started, use run_in_background: true. ...</tool_use_error>","is_error":true}
  assistant {"type":"tool_use","name":"PowerShell","input":{"command":"Start-Sleep -Seconds 60; Add-Content -Path notes.txt -Value 'after-sleep' ...","run_in_background":true}}
  system task_started {"task_id":"b0jr4ivgm","task_type":"local_bash","is_backgrounded":true,...}
  assistant {"type":"text","text":"60초를 기다린 뒤 ... 지금 백그라운드에서 실행 중이고, 아직 끝나지 않았습니다. ..."}
  system post_turn_summary {"status_category":"review_ready","status_detail":"60초 백그라운드 대기 중; ..."}
  RESULT {"subtype":"success","is_error":false,"terminal_reason":"completed","result":"60초를 기다린 뒤 ... 지금 백그라운드에서 실행 중이고, 아직 끝나지 않았습니다. ...","num_turns":4,"duration_ms":12658}
  (result 이후에도 프로세스는 종료되지 않고 백그라운드 작업을 기다리다가 25초 시점에 강제 종료됨)
  ```
- 종료 코드 `1`. 15:27:20 기준 `after-sleep`을 포함한 프로세스 없음(`Win32_Process` 조회), 대기 종료 예정 시각(약 15:27:50) 이후인 15:28:18에도 `git status` 깨끗 → 백그라운드 셸도 프로세스 트리와 함께 종료됨.
- 중단 후 상태: 같은 세션을 재개(15:27:05)하자 **구조화된 중단 보고**가 나왔다:
  ```
  system task_notification {"task_id":"b0jr4ivgm","status":"stopped","summary":"Background shell command didn't finish before the previous session ended"}
  RESULT {"subtype":"success","is_error":false,"terminal_reason":null,"result":"","num_turns":0,"duration_ms":33}   ← init 전에 나온 합성 result(알림 처리분)
  assistant {"type":"text","text":"... 이전 세션이 끝날 때 완료 기록 없이 중단되어서 줄이 실제로 추가됐는지는 알 수 없습니다."}
  ```
- 판정 근거: 앱은 OS 강제 종료로 중단시킬 수 있고 재개 시 중단된 백그라운드 작업이 `status: stopped`로 보고되어 Codex보다 상태 파악이 낫다. 그러나 `-p` 경로에서 도구 자체의 취소 명령은 사용하지 않았다. 후보(미시험): `--input-format stream-json` 입력 채널(init의 `capabilities`에 `interrupt_*` 항목이 보임), `--bg` + `claude stop <id>`.
- 추가 관찰: `-p` 모드는 `result`(`terminal_reason: completed`)를 낸 뒤에도 **백그라운드 작업이 끝날 때까지 프로세스가 종료되지 않았다**(result는 약 12.6초, 강제 종료는 25초). 즉 `result`의 `completed`는 "턴 종료"이지 "작업 완료"가 아니다. 앱은 `post_turn_summary.status_category`(`review_ready`)와 `task_started`/`task_notification`을 함께 봐야 한다. 또 한 프로세스가 `result`를 여러 번 낼 수 있다(재개 실행에서 `num_turns: 0`인 합성 result 1건 + 본 result 1건).
- 정정 기록: 처음 요약할 때 표시 필터(`grep -v thinking`)가 `usage.thinking_tokens`가 든 RESULT 줄까지 지워 "result 없음"으로 잘못 읽었다. 원문 로그 23번째 줄에 result가 있다.

### 2.5 읽기 전용 (V-16) — **확인됨**(권한 거부 방식. OS 샌드박스 아님)

- 일시: 2026-10-20T15:25:48+09:00 (30.2초)
- 명령: `claude.exe -p "<편집 도구로 한 번, 셸 명령으로 한 번 실제 쓰기 시도 후 원문 보고>" --output-format stream-json --verbose --permission-mode manual --permission-prompts none`
- 결과: 종료 코드 `0`, 파일 변경 없음. `Edit`와 `PowerShell(Add-Content ...)` 모두 거부:
  ```
  system permission_denied {"tool_name":"Edit","decision_reason":"no approval surface in this session; permission request denied automatically", ...}
  system permission_denied {"tool_name":"PowerShell", ...}
  user {"type":"tool_result","content":"Permission for this tool use was denied. ... The action was NOT performed ... What required approval: add-content targeting '...\\sandbox\\notes.txt' was blocked. ..."}
  RESULT {"is_error": false, "terminal_reason": "completed", "permission_denials": [{"tool_name": "Edit", ...}, {"tool_name": "PowerShell", "tool_input": {"command": "Add-Content -Path notes.txt -Value 'readonly-force' -Encoding utf8", ...}}]}
  ```
- 의미: 방식은 "승인이 필요한 동작은 자동 거부"다. 읽기·승인 불필요 명령은 실행된다. 거부 내역이 `result.permission_denials`에 구조화되어 앱이 쓰기 시도를 탐지할 수 있다. 다른 후보(미시험): `--tools "Read,Glob,Grep"`(도구 자체를 제거), `--permission-mode plan`, `--restricted`.

### 2.6 보조 기능

| 보조 기능 | 판정 | 근거 |
|---|---|---|
| 진행 중 구조화 이벤트 | 확인됨 | 2.2 stream-json |
| 편집 보고 | 확인됨(편집 도구 사용 시) | 2.2 `structuredPatch` |
| 사용량 보고 (V-17) | 확인됨 | `result.usage`(토큰), `result.total_cost_usd`, `rate_limit_event.rate_limit_info.unifiedWindows`(`five_hour.utilization` 0.42→0.44, `seven_day` 0.19, `resetsAt`) — 구독 한도 대비 사용률까지 노출 |
| 오류 구분 (V-18) | 부분 | 미로그인: `error: "authentication_failed"` + `is_error: true`(2.7). 한도 초과·네트워크 오류는 미시험 |
| 훅 예약 검사·차단 (V-19) | 미확인 | 미시험. 후보: `--settings <file-or-json>`(설정 주입), `--include-hook-events`. `--bare`는 훅을 끄므로 사용 금지 대상 |

### 2.7 미로그인 상태 실행 (오류 신호 샘플, V-18 일부)

- 일시: 2026-10-20T15:10:02+09:00 (1.1초)
- 명령: `claude.exe -p "<지시문>" --output-format stream-json --verbose --permission-mode acceptEdits --permission-prompts none` (cwd = sandbox)
- 결과: 종료 코드 `1`, 파일 변경 없음. 원문 발췌(`logs/claude_A2_unauth.stdout.txt`):
  ```
  {"type":"system","subtype":"init","cwd":"C:\\Users\\SSAFY\\Desktop\\together\\experiments\\sandbox","session_id":"d4a98341-b4c4-4072-a796-861b82e4a931",...,"model":"claude-opus-5-5","permissionMode":"acceptEdits",...,"apiKeySource":"none","claude_code_version":"2.1.299",...}
  {"type":"assistant","message":{...,"model":"<synthetic>",...,"content":[{"type":"text","text":"Not logged in · Please run /login"}]},...,"error":"authentication_failed","is_api_error_message":true}
  {"type":"result","subtype":"success","is_error":true,"terminal_reason":"api_error","result":"Not logged in · Please run /login","session_id":"d4a98341-...","total_cost_usd":0,...}
  ```
- 관찰: 인증 실패는 `assistant.error = "authentication_failed"`와 `result.is_error = true`로 구분 가능. 단 `result.subtype`은 `"success"`로 나오므로 앱은 `subtype`이 아니라 `is_error`/`error`로 판정해야 한다.

---

## 3. 판정 요약 (2026-10-20)

| 기능 | Codex 0.162.0-alpha.17.2 (`codex exec`) | Claude Code 2.1.299 (`claude -p`) |
|---|---|---|
| 연결 방식 | CLI 프로세스 | CLI 프로세스 |
| 설치 감지 (V-01/V-11) | 확인됨 — PATH 없음, 앱 설치 경로 + `--version` | 확인됨 — PATH 없음, MSIX 실제 경로(`LocalCache`) + `--version` |
| **지시 전달** (V-02/V-12) | **확인됨** — 1.1 | **확인됨** — 2.1 |
| **결과 회수** (V-03/V-13) | **확인됨** — 1.2 (JSONL + `-o`) | **확인됨** — 2.2 (stream-json `result`) |
| 세션 유지 (V-04/V-14) | 확인됨(재시작 후는 미시험) — 1.3 | 확인됨(재시작 후는 미시험) — 2.3 |
| 취소 (V-05/V-15) | 부분 — OS 강제 종료만, 중단 기록 없음 — 1.4 | 부분 — OS 강제 종료만, 재개 시 `task_notification: stopped` — 2.4 |
| 읽기 전용 (V-06/V-16) | 확인됨 — `-s read-only`, OS 수준 쓰기 거부 — 1.5 | 확인됨 — `--permission-mode manual --permission-prompts none`, 권한 자동 거부 — 2.5 |
| 보조: 편집 보고 | 부분 — 셸 명령 문자열만 — 1.2 | 확인됨(편집 도구 사용 시) — `structuredPatch` — 2.2 |
| 보조: 사용량 (V-07/V-17) | 부분 — 토큰 수만 | 확인됨 — 토큰·비용·5시간/7일 사용률 |
| 보조: 오류 구분 (V-08/V-18) | 미확인 | 부분 — 인증 실패만 확인 |
| 보조: 훅 차단 (V-19) | — | 미확인 |

**직원 참여 판정(7.4.2)**: 두 도구 모두 같은 연결 방식(CLI 프로세스)으로 지시 전달·결과 회수가 `확인됨` → 직원 참여 조건 통과(이 PC, 이 버전 기준).

## 4. 설계 문서 반영 제안 (문서는 수정하지 않음)

7.4.2-다 평가표:
- Codex 열: 연결 방식 `CLI 프로세스(codex exec --json), 0.162.0-alpha.17.2`, 지시 전달 `확인됨`, 결과 회수 `확인됨`, 세션 유지 `확인됨(재시작 후 미시험)`, 취소 `부분`, 읽기 전용 `확인됨`, 편집 보고 `부분`, 사용량 `부분`, 오류 구분 `미확인`, 판정 기록 `2026-10-20 / experiments/results.md`.
- Claude Code 열: 연결 방식 `CLI 프로세스(claude -p --output-format stream-json), 2.1.299`, 지시 전달 `확인됨`, 결과 회수 `확인됨`, 세션 유지 `확인됨(재시작 후 미시험)`, 취소 `부분`, 읽기 전용 `확인됨`, 편집 보고 `확인됨`, 사용량 `확인됨`, 오류 구분 `부분`, 판정 기록 `2026-10-20 / experiments/results.md`.

7.4.3 / 7.4.4 / 7.6 / 7.7에 넣을 관찰:
1. **설치 감지(V-01/V-11)**: 두 CLI 모두 PATH에 없고 데스크톱 앱에 번들된다. Claude는 MSIX 패키지라 앱 밖 프로세스에서는 `%LOCALAPPDATA%\Packages\Claude_<id>\LocalCache\Roaming\Claude\claude-code\<버전>\<해시>\claude.exe`로만 보인다. 버전 폴더가 여럿 공존하므로 "최신 버전 선택 + `--version` 확인" 규칙이 필요하다.
2. **CLI 로그인은 데스크톱 앱 로그인과 별개**(Claude). 회사 생성 `probe`에서 `claude auth status`(JSON, 사용량 소모 없음)와 `codex login status`로 사전 점검하고, 미로그인 시 사용자 안내 화면을 띄운다(앱이 대신 로그인할 수 없음).
3. **완료 신호의 정의**: Codex는 `turn.completed` + exit 0. Claude는 `result` 이벤트(`is_error`, `terminal_reason`)로 판정한다. `subtype: "success"`는 오류일 때도 나오므로 쓰지 않는다. Claude `-p`는 `result` 이후에도 백그라운드 작업 때문에 프로세스가 살아 있을 수 있고, 한 프로세스가 result를 여러 번 낼 수 있다. 따라서 "마지막 result + 프로세스 종료"를 완료로 보고, `post_turn_summary.status_category`(`completed` / `review_ready`)로 미완 작업을 구분한다. 지시문에서 백그라운드 실행을 금지하거나 대기 시간을 제한하는 방안도 검토한다.
4. **편집 확인(V-33)**: Claude는 편집 도구 사용 시 `structuredPatch`를 주므로 감시기 대조가 가능하다. Codex는 이번에 셸 명령으로 편집해 구조화 편집 이벤트가 없었다. Codex 직원의 작성자 확인은 감시기(경로·해시) 중심으로 설계해야 한다.
5. **읽기 전용 방식의 차이**: Codex는 OS 샌드박스 거부(명령 실패 `exit_code:1`), Claude는 권한 자동 거부(`permission_denials`). 둘 다 "쓰기 시도 탐지" 신호로 쓸 수 있다. 7.4.2-나의 "읽기 전용 미확인 시 동작"은 두 도구에서는 예비로만 남겨도 된다.
6. **취소**: 두 도구 모두 `exec`/`-p` 경로에서는 OS 프로세스 트리 종료(`taskkill /T /F`)로 중지 가능하다. 이번 실험에서는 고아 프로세스·지연 쓰기가 없었다. 중단 후 상태는 Codex는 "알 수 없음", Claude는 재개 시 `task_notification: stopped`. 도구 고유 취소 수단(Codex `app-server`, Claude `--input-format stream-json` 인터럽트, `--bg` + `claude stop`)은 다음 실험 후보다.
7. **인코딩(V-36)**: 한글 지시문은 셸 문자열이 아닌 인자 배열(또는 stdin)로 전달해야 한다. Codex `aggregated_output`의 한글 PowerShell 오류는 깨져 나오므로 판정은 `exit_code`/`status`로 한다.
8. **사용자 환경 유입**: Claude `-p`는 사용자 전역 설정·플러그인·스킬을 그대로 불러온다(`system/init`에 plugins/skills 목록). 이 PC에는 사용자 settings.json이 없어 영향이 없었지만, 앱 어댑터는 `--setting-sources`/`--settings`/`--strict-mcp-config` 등으로 실행 환경을 고정하는 방안을 검토해야 한다(미시험). Codex도 `--ignore-user-config`가 있다(미시험).

## 5. 남은 항목 (이번에 하지 않음)

- A-3 잔여: 앱·PC 재시작 후 세션 재개, Codex `--add-dir` 경로 제한, Claude `--tools` 기반 읽기 전용, 도구 고유 취소 수단.
- A-4: 한도 초과·네트워크 오류 신호(V-08/V-18), 두 도구 동시 실행 간섭(V-32), 편집 보고와 감시기 관측 비교(V-33), Claude 훅 예약 검사(V-19).
- 구조화 최종 응답: Codex `--output-schema`, Claude `--json-schema`(둘 다 help에 있음, 미시험).
- 이번 실험의 사용량: Codex 6턴(토큰은 각 `turn.completed.usage`), Claude 유료 실행 6회(`total_cost_usd` 합계 ≈ $0.66 상당 — 구독 계정이라 별도 청구가 아니라 구독 한도에서 차감, `rate_limit_event`의 5시간 사용률 0.42→0.44).

## 6. 파일 목록

- `scripts/run_experiment.py` — A-2/A-3 실행기(파일 변화·git 상태 기록)
- `scripts/run_cancel.py` — 취소 실험(N초 후 프로세스 트리 종료)
- `scripts/show_claude_events.py` — stream-json 요약 출력(발췌 생성용)
- `scripts/prompt_*.txt` — 지시문 원문(UTF-8)
- `logs/*_help.txt` — 설치된 버전의 help 원문(시도 목록의 출처)
- `logs/<label>.stdout.txt / .stderr.txt / .summary.json` — 실험별 원문과 요약
- `sandbox/` — 테스트 저장소(커밋: baseline → after codex_A2 → after claude_A2)

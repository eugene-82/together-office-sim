/**
 * B-1 이벤트 스키마 초안 (설계서 7.2, 8.2, 8.3).
 *
 * 실제 어댑터·감시기·Core가 이벤트 로그에 남길 "정규화 이벤트"와 같은 형식이다.
 * 가짜 이벤트 재생기도 이 형식만 사용한다(11.1: 트랙 A/B의 공통 접점).
 * seq는 이벤트 로그에 추가될 때 부여되므로 시나리오 파일에는 없다.
 */

export type EmployeeId = string; // 예: "emp_gpt"
export type TaskId = string; // 예: "T-1"
export type MeetingId = string; // 예: "M-1"
export type DecisionId = string; // 예: "D-1"
export type EvidenceId = string; // 예: "EV-231"

/** 발생원 (7.2 표) */
export type EventSource =
  | 'boss' // 사장(GUI) 조작
  | 'core' // 오케스트레이터 판단·기록
  | 'watcher' // 파일 감시기
  | 'runner' // 실행 프로필 실행기(테스트·미리보기)
  | 'timer'
  | `adapter:${'codex' | 'claude-code' | 'antigravity'}`;

/**
 * 근거·권한 등급. T0=사장 입력, E1=앱 직접 관측, E2=도구 구조화 이벤트,
 * E3=직원 자기 보고, system=Core 내부 판단·타이머.
 */
export type EvidenceLevel = 'T0' | 'E1' | 'E2' | 'E3' | 'system';

// ---------- 상태 열거 (5장) ----------

/** 5.1 직원 연결 상태 (+ 12.7 AC-R5의 '연동 검증 중') */
export type ConnectionState =
  | 'checking'
  | 'not_installed'
  | 'auth_required'
  | 'ready'
  | 'limit_reached'
  | 'disconnected'
  | 'error'
  | 'verifying_integration';

/** 5.2 직원 활동 상태(작업 상태) */
export type ActivityState =
  | 'idle'
  | 'meeting'
  | 'working'
  | 'reviewing'
  | 'blocked'
  | 'paused'
  | 'resting'
  | 'done';

export type MeetingSubState = 'speaking' | 'listening';

/** 5.4 업무 상태 */
export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'blocked' | 'done' | 'cancelled';

export type CriterionStatus = 'unverified' | 'verified' | 'failed' | 'needs_boss';
export type VerifyMethod = 'command:test' | 'manual_preview' | 'review';

/** 5.5 회의 상태 */
export type MeetingState =
  | 'called'
  | 'in_progress'
  | 'confirming'
  | 'ended_agreed'
  | 'ended_approval'
  | 'timeout'
  | 'aborted';
export type MeetingKind = 'kickoff' | 'problem_solving' | 'change_review';

/** 5.6 회사 실행 상태 (시제품에서 쓰는 부분) */
export type CompanyRunState =
  | 'setting_up'
  | 'ready'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'stopping'
  | 'needs_recovery'
  | 'goal_done';

export type DispatchState =
  | 'planned'
  | 'sent'
  | 'acknowledged'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'uncertain';

/** 7.7.1 작성자 판정 (v0.2: 확인됨 / 사장 표시 / 작성자 불명) */
export type AuthorStatus = 'confirmed' | 'boss_marked' | 'unknown';

// ---------- 페이로드 ----------

export interface CriterionSpec {
  id: string;
  text: string;
  verify: VerifyMethod;
}

export interface TaskSpec {
  id: TaskId;
  title: string;
  owner: EmployeeId;
  reviewer: EmployeeId;
  decision: DecisionId | null;
  depends_on: TaskId[];
  criteria: CriterionSpec[];
  leases: { path: string; mode: 'write' | 'read'; serial_slot?: boolean }[];
  impact_flag?: string | null;
}

export interface StructuredUtterance {
  position: string;
  rationale: string[];
  proposals: { task: string; owner?: string; reviewer?: string; acceptance?: string[] }[];
  issues: { id: string; topic: string; stance: 'agree' | 'disagree' | 'new' | 'none' }[];
  needs_boss: boolean;
}

export interface ReportFacts {
  changed_files: { path: string; author: string; evidence_id: EvidenceId }[];
  task_transitions: { task_id: TaskId; from: TaskStatus; to: TaskStatus }[];
  commands: { command: string; exit_code: number; evidence_id: EvidenceId }[];
  in_progress: { task_id: TaskId; owner: EmployeeId; note: string }[];
  waiting: { task_id: TaskId; owner: EmployeeId; note: string }[];
  approvals_pending: number;
  incidents: string[];
  next: string[];
  progress: string[]; // "T-1 완료 기준 2/2 검증됨" 형태만 (퍼센트 금지, 6.7.1)
}

/** 이벤트 타입 → 페이로드 */
export interface EventPayloads {
  'company.run_state_changed': { state: CompanyRunState; reason?: string };
  'employee.connection_changed': { employee_id: EmployeeId; state: ConnectionState; detail?: string };
  'employee.activity_changed': {
    employee_id: EmployeeId;
    state: ActivityState;
    sub?: MeetingSubState;
    task_id?: TaskId;
    meeting_id?: MeetingId;
    /** 상태 텍스트 보조 문구(Core가 정한 사실만). 예: "T-1 완료 대기" */
    detail?: string;
  };
  'boss.goal_set': { goal_id: string; text: string };
  'boss.instruction': { text: string; target: EmployeeId | 'all' };
  'boss.criterion_confirmed': { task_id: TaskId; revision: number; criterion_id: string };
  'memory.recorded': {
    id: string;
    kind: 'goal' | 'rule' | 'preference' | 'decision' | 'fact';
    content: string;
    source: string;
    source_level: EvidenceLevel;
  };
  'checkpoint.created': { checkpoint_id: string; reason: string };
  'meeting.called': {
    meeting_id: MeetingId;
    kind: MeetingKind;
    topic: string;
    topic_key: string;
    related_tasks: TaskId[];
    participants: { employee_id: EmployeeId; role: 'participant' | 'recorder' }[];
    limits: { utterances: number; confirmations: number; minutes: number };
  };
  'meeting.started': { meeting_id: MeetingId };
  'meeting.utterance': {
    meeting_id: MeetingId;
    utterance_id: string;
    speaker: EmployeeId;
    order: number;
    parsed: boolean;
    body: StructuredUtterance;
  };
  'meeting.decision_drafted': {
    meeting_id: MeetingId;
    drafter: EmployeeId;
    decisions: { decision_id: DecisionId; content: string; rationale: string; source_utterances: string[] }[];
    unresolved: string[];
  };
  'meeting.confirmation': { meeting_id: MeetingId; speaker: EmployeeId; accurate: boolean; note?: string };
  'meeting.decision_recorded': {
    meeting_id: MeetingId;
    decision_id: DecisionId;
    content: string;
    rationale: string;
    topic_key: string;
    source_utterances: string[];
    alternatives?: { option: string; rejected_because: string }[];
  };
  'meeting.ended': { meeting_id: MeetingId; outcome: 'agreed' | 'approval_requested' | 'timeout' | 'aborted'; duration_s: number };
  'task.created': { task: TaskSpec };
  'task.status_changed': {
    task_id: TaskId;
    /** 전이 직전 개정. 재작업/재개방은 Core가 다음 개정을 부여한다. */
    revision: number;
    from: TaskStatus;
    to: TaskStatus;
    reason: string;
    evidence_ids: EvidenceId[];
    rework_count?: number;
  };
  'task.criterion_updated': { task_id: TaskId; revision: number; criterion_id: string; status: CriterionStatus; evidence_id?: EvidenceId };
  'task.note_added': { task_id: TaskId; text: string };
  'lease.granted': { lease_id: string; task_id: TaskId; owner: EmployeeId; path: string; mode: 'write' | 'read'; ttl_min: number };
  'lease.released': { lease_id: string; reason: string };
  'dispatch.state_changed': {
    dispatch_id: string;
    task_id: TaskId | null;
    revision?: number;
    employee_id: EmployeeId;
    purpose: 'meeting.utterance' | 'meeting.confirm' | 'task.implement' | 'task.rework' | 'task.review' | 'report.narrative';
    state: DispatchState;
    read_only?: boolean;
  };
  'tool.edit_reported': { evidence_id: EvidenceId; employee_id: EmployeeId; path: string; change_id: string; hash_before: string; hash_after: string };
  'file.changed': {
    change_id: string;
    evidence_id: EvidenceId;
    path: string;
    hash_before: string;
    hash_after: string;
    author_status: AuthorStatus;
    /** 확인·표시된 경우에만 */
    author_id?: EmployeeId | 'boss';
    author_evidence_id?: EvidenceId;
    /** 정황 — 참고용. 판정에 쓰지 않는다(7.7.1-4) */
    context?: { lease_holder?: EmployeeId; running_dispatch?: string };
    diff_summary?: string;
  };
  'file.author_marked': { change_id: string; author_status: 'boss_marked' };
  'employee.claim': { employee_id: EmployeeId; task_id: TaskId | null; text: string; changed_files?: string[] };
  'command.started': { run_id: string; command: string; purpose: 'test' | 'preview'; task_id?: TaskId; revision?: number };
  'command.finished': { run_id: string; command: string; exit_code: number; summary: string; evidence_id: EvidenceId };
  'review.submitted': {
    task_id: TaskId;
    revision: number;
    reviewer: EmployeeId;
    verdict: 'approved' | 'rejected';
    findings: { criterion_id?: string; result: 'met' | 'unmet' | 'unknown'; note: string; required: boolean }[];
    rework_count: number;
    rework_limit: number;
  };
  'report.published': {
    report_id: string;
    kind: 'regular' | 'short' | 'immediate' | 'absence';
    period_start: string;
    period_end: string;
    facts: ReportFacts;
    narrative: string | null;
    narrative_validated: boolean;
    narrator: EmployeeId | null;
  };
  'notification.raised': {
    notification_id: string;
    level: 'info' | 'warn' | 'critical';
    title: string;
    body: string;
    related?: { task_id?: TaskId; change_id?: string };
  };
  'preview.ready': { url: string; command: string };
}

export type EventType = keyof EventPayloads;

/** 정규화 이벤트 봉투 (8.2 Event: seq, ts, type, source, actor, evidence_level, payload, dispatch_id) */
export interface EventEnvelope<T extends EventType = EventType> {
  /** 이벤트 로그 추가 시 부여(추가 전용, 증가) */
  seq?: number;
  /** ISO 8601 (+09:00) */
  ts: string;
  type: T;
  source: EventSource;
  /** 행위 주체: 직원 ID, 'boss', 'core' */
  actor: EmployeeId | 'boss' | 'core';
  evidence_level: EvidenceLevel;
  payload: EventPayloads[T];
  dispatch_id?: string | null;
}

/** 어떤 타입이든 받는 이벤트 (discriminated union) */
export type AnyEvent = { [K in EventType]: EventEnvelope<K> }[EventType];

/** 가짜 이벤트 시나리오 파일 (B-2) */
export interface ScenarioFile {
  schema: 'together.scenario/1';
  id: string;
  title: string;
  description: string;
  /** 화면에 항상 붙는 경고 문구의 근거 */
  fake: true;
  events: AnyEvent[];
}

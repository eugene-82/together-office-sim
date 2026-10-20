/**
 * 투영(projection) 상태 — 이벤트 로그로부터 리듀서가 계산한다(7.2).
 * 이것이 "작업 상태(Work State)"이며 GUI의 시각 상태는 여기서 파생만 된다(5장).
 */
import type {
  ActivityState,
  AnyEvent,
  AuthorStatus,
  CompanyRunState,
  ConnectionState,
  CriterionStatus,
  DispatchState,
  EmployeeId,
  EventPayloads,
  MeetingKind,
  MeetingState,
  MeetingSubState,
  ReportFacts,
  TaskId,
  TaskStatus,
  VerifyMethod,
} from './events';

export interface EmployeeWork {
  id: EmployeeId;
  connection: ConnectionState;
  activity: ActivityState;
  sub?: MeetingSubState;
  taskId?: TaskId;
  meetingId?: string;
  detail?: string;
  /** 현재 활동 상태 진입 시각(ISO) */
  since: string;
  lastFileChangeTs?: string;
}

export interface TaskCriterion {
  id: string;
  text: string;
  verify: VerifyMethod;
  status: CriterionStatus;
  evidenceId?: string;
  revision?: number;
  confirmedByBoss?: boolean;
}

export interface TaskWork {
  id: TaskId;
  title: string;
  status: TaskStatus;
  revision: number;
  owner: EmployeeId;
  reviewer: EmployeeId;
  decision: string | null;
  dependsOn: TaskId[];
  criteria: TaskCriterion[];
  leases: { path: string; mode: 'write' | 'read'; serial_slot?: boolean }[];
  reworkCount: number;
  impactFlag?: string | null;
  notes: { ts: string; text: string }[];
  lastReview?: { verdict: 'approved' | 'rejected'; reviewer: EmployeeId; ts: string; summary: string; revision: number };
  /** 무효화 전 결과를 이력으로 보존하며 현재 완료 판정에는 사용하지 않는다. */
  history: { revision: number; criteria: TaskCriterion[]; review?: TaskWork['lastReview'] }[];
  reviews: NonNullable<TaskWork['lastReview']>[];
  updatedAt: string;
}

export interface MeetingWork {
  id: string;
  kind: MeetingKind;
  topic: string;
  topicKey: string;
  relatedTasks: TaskId[];
  participants: { employee_id: EmployeeId; role: 'participant' | 'recorder' }[];
  limits: { utterances: number; confirmations: number; minutes: number };
  state: MeetingState;
  calledAt: string;
  startedAt?: string;
  endedAt?: string;
  utterances: (EventPayloads['meeting.utterance'] & { ts: string })[];
  draft?: EventPayloads['meeting.decision_drafted'] & { ts: string };
  confirmations: (EventPayloads['meeting.confirmation'] & { ts: string })[];
  decisionIds: string[];
  outcome?: EventPayloads['meeting.ended']['outcome'];
}

export interface DecisionWork {
  id: string;
  meetingId: string;
  content: string;
  rationale: string;
  topicKey: string;
  sourceUtterances: string[];
  status: 'active' | 'superseded' | 'revoked';
  ts: string;
}

export interface FileChangeWork {
  changeId: string;
  evidenceId: string;
  ts: string;
  path: string;
  authorStatus: AuthorStatus;
  authorId?: string;
  authorEvidenceId?: string;
  hashBefore: string;
  hashAfter: string;
  dispatchId?: string;
  taskId?: string;
  revision?: number;
  /** 대조 전 후보. 표시·완료 근거에는 사용하지 않는다. */
  candidateAuthorId?: string;
  candidateEvidenceId?: string;
  context?: { lease_holder?: string; running_dispatch?: string };
  diffSummary?: string;
  markedAt?: string;
}

export interface CommandRun {
  runId: string;
  command: string;
  purpose: 'test' | 'preview';
  startedAt: string;
  finishedAt?: string;
  exitCode?: number;
  summary?: string;
  evidenceId?: string;
  taskId?: string;
  revision?: number;
}

export interface ReportWork {
  id: string;
  ts: string;
  kind: 'regular' | 'short' | 'immediate' | 'absence';
  periodStart: string;
  periodEnd: string;
  facts: ReportFacts;
  narrative: string | null;
  narrativeValidated: boolean;
  narrator: string | null;
}

export interface NotificationWork {
  id: string;
  ts: string;
  level: 'info' | 'warn' | 'critical';
  title: string;
  body: string;
}

export interface Rejection {
  seq: number;
  ts: string;
  type: string;
  reason: string;
}

export interface ProjectionState {
  lastSeq: number;
  lastTs: string | null;
  company: { runState: CompanyRunState; goal?: string; goalDone?: boolean };
  employees: Record<EmployeeId, EmployeeWork>;
  tasks: Record<TaskId, TaskWork>;
  taskOrder: TaskId[];
  meetings: Record<string, MeetingWork>;
  meetingOrder: string[];
  decisions: Record<string, DecisionWork>;
  dispatches: Record<string, { id: string; taskId: string | null; revision?: number; employeeId: string; purpose: string; state: DispatchState; source: string; readOnly?: boolean; updatedAt: string }>;
  editReports: Record<string, EventPayloads['tool.edit_reported'] & { type: 'tool.edit_reported'; source: string; dispatchId: string; taskId: string; revision: number }>;
  leases: Record<string, { id: string; taskId: string; owner: string; path: string; mode: 'write' | 'read'; state: 'active' | 'released'; grantedAt: string }>;
  fileChanges: FileChangeWork[];
  commands: CommandRun[];
  reports: ReportWork[];
  notifications: NotificationWork[];
  claims: { ts: string; employeeId: string; taskId: string | null; text: string }[];
  memory: EventPayloads['memory.recorded'][];
  checkpoints: { id: string; reason: string; ts: string }[];
  instructions: { ts: string; text: string; target: string }[];
  preview?: { url: string; command: string; ts: string };
  rejections: Rejection[];
}

export type ReduceResult = { state: ProjectionState; rejection?: Rejection };
export type Reducer = (s: ProjectionState, e: AnyEvent) => ReduceResult;

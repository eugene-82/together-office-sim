/**
 * 리듀서 — 이벤트를 투영 상태로 반영하고 전이 규칙을 강제한다(7.2).
 * 규칙 위반 이벤트는 상태를 바꾸지 않고 "거부" 기록만 남긴다.
 * 순수 함수: 렌더러·애니메이션·시계에 의존하지 않는다.
 */
import type { AnyEvent, EmployeeId, EventEnvelope, EventType, TaskStatus } from '../schema/events';
import type { FileChangeWork, ProjectionState, ReduceResult, TaskWork } from '../schema/state';

// 가짜 시나리오 직원의 연결 출처. 도구 출력이 이 매핑을 생성/수정하지 않는다.
const ADAPTERS: Record<string, string> = { emp_gpt: 'adapter:codex', emp_claude: 'adapter:claude-code', emp_gemini: 'adapter:antigravity' };

const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress', 'blocked', 'cancelled'],
  in_progress: ['in_review', 'blocked', 'todo', 'cancelled'],
  in_review: ['done', 'in_progress', 'blocked'],
  blocked: ['todo'],
  done: ['in_progress'],
  cancelled: [],
};

function currentRevision(t: TaskWork, revision: number): boolean {
  return Number.isInteger(revision) && revision === t.revision;
}

function isCore(e: AnyEvent): boolean {
  return e.source === 'core' && e.actor === 'core' && e.evidence_level === 'system';
}

function hasEvidence(s: ProjectionState, id: string): boolean {
  return !!s.editReports[id] || s.fileChanges.some((c) => c.evidenceId === id) || s.commands.some((c) => c.evidenceId === id);
}

/** 두 독립 관측이 같은 변경을 특정할 때만 확정한다. 정황 필드는 사용하지 않는다. */
function reconcileAuthors(s: ProjectionState): ProjectionState {
  const employees = { ...s.employees };
  const fileChanges = s.fileChanges.map((c): FileChangeWork => {
    if (c.authorStatus !== 'unknown' || !c.candidateEvidenceId || !c.candidateAuthorId) return c;
    const r = s.editReports[c.candidateEvidenceId];
    if (!r || r.type !== 'tool.edit_reported' || r.source !== ADAPTERS[c.candidateAuthorId] ||
      r.employee_id !== c.candidateAuthorId || r.path !== c.path || r.change_id !== c.changeId ||
      !c.hashBefore || !c.hashAfter || r.hash_before !== c.hashBefore || r.hash_after !== c.hashAfter ||
      !c.dispatchId || r.dispatchId !== c.dispatchId || r.taskId !== c.taskId || r.revision !== c.revision) return c;
    const emp = employees[r.employee_id];
    if (emp) employees[emp.id] = { ...emp, lastFileChangeTs: !emp.lastFileChangeTs || c.ts > emp.lastFileChangeTs ? c.ts : emp.lastFileChangeTs };
    return { ...c, authorStatus: 'confirmed', authorId: r.employee_id, authorEvidenceId: r.evidence_id };
  });
  return { ...s, employees, fileChanges };
}

export function initialState(employeeIds: EmployeeId[]): ProjectionState {
  const employees: ProjectionState['employees'] = {};
  for (const id of employeeIds) {
    employees[id] = { id, connection: 'checking', activity: 'idle', since: '' };
  }
  return {
    lastSeq: 0,
    lastTs: null,
    company: { runState: 'ready' },
    employees,
    tasks: {},
    taskOrder: [],
    meetings: {},
    meetingOrder: [],
    decisions: {},
    dispatches: {},
    editReports: {},
    leases: {},
    fileChanges: [],
    commands: [],
    reports: [],
    notifications: [],
    claims: [],
    memory: [],
    checkpoints: [],
    instructions: [],
    rejections: [],
  };
}

function reject(state: ProjectionState, e: AnyEvent, reason: string): ReduceResult {
  const rejection = { seq: e.seq ?? 0, ts: e.ts, type: e.type, reason };
  return { state: { ...state, lastSeq: e.seq ?? state.lastSeq, lastTs: e.ts, rejections: [...state.rejections, rejection] }, rejection };
}

type Handler<T extends EventType> = (s: ProjectionState, e: EventEnvelope<T>) => ProjectionState | string;

function updateTask(s: ProjectionState, id: string, patch: (t: TaskWork) => TaskWork): ProjectionState {
  const t = s.tasks[id];
  return { ...s, tasks: { ...s.tasks, [id]: patch(t) } };
}

const handlers: { [K in EventType]: Handler<K> } = {
  'company.run_state_changed': (s, e) => ({ ...s, company: { ...s.company, runState: e.payload.state } }),

  'employee.connection_changed': (s, e) => {
    const emp = s.employees[e.payload.employee_id];
    if (!emp) return `알 수 없는 직원 ${e.payload.employee_id}`;
    return { ...s, employees: { ...s.employees, [emp.id]: { ...emp, connection: e.payload.state } } };
  },

  'employee.activity_changed': (s, e) => {
    const p = e.payload;
    const emp = s.employees[p.employee_id];
    if (!emp) return `알 수 없는 직원 ${p.employee_id}`;
    return {
      ...s,
      employees: {
        ...s.employees,
        [emp.id]: { ...emp, activity: p.state, sub: p.sub, taskId: p.task_id, meetingId: p.meeting_id, detail: p.detail, since: e.ts },
      },
    };
  },

  'boss.goal_set': (s, e) => {
    if (e.evidence_level !== 'T0' || e.source !== 'boss') return '목표는 사장 GUI 입력(T0)으로만 설정된다';
    return { ...s, company: { ...s.company, goal: e.payload.text } };
  },

  'boss.instruction': (s, e) => {
    if (e.evidence_level !== 'T0' || e.source !== 'boss') return '사장 지시는 GUI 입력(T0)만 인정된다';
    return { ...s, instructions: [...s.instructions, { ts: e.ts, text: e.payload.text, target: e.payload.target }] };
  },

  'boss.criterion_confirmed': (s, e) => {
    if (e.evidence_level !== 'T0' || e.source !== 'boss' || e.actor !== 'boss') return '사장 확인은 GUI 조작(T0)으로만 생성된다';
    const t = s.tasks[e.payload.task_id];
    if (!t) return `알 수 없는 업무 ${e.payload.task_id}`;
    if (!currentRevision(t, e.payload.revision)) return '이전/불명 개정의 사장 확인';
    const criterion = t.criteria.find((c) => c.id === e.payload.criterion_id);
    if (!criterion || criterion.status !== 'needs_boss' || !['in_review', 'done'].includes(t.status)) return '사장 확인 대기 기준이 아님';
    const next = updateTask(s, t.id, (t) => ({
      ...t,
      criteria: t.criteria.map((c) => (c.id === e.payload.criterion_id ? { ...c, status: 'verified', revision: t.revision, confirmedByBoss: true } : c)),
      updatedAt: e.ts,
    }));
    const allVerified = next.taskOrder.every((id) => {
      const tk = next.tasks[id];
      return tk.status === 'cancelled' || (tk.status === 'done' && tk.criteria.every((c) => c.status === 'verified'));
    });
    return allVerified ? { ...next, company: { ...next.company, goalDone: true } } : next;
  },

  'memory.recorded': (s, e) => ({ ...s, memory: [...s.memory, e.payload] }),

  'checkpoint.created': (s, e) => ({ ...s, checkpoints: [...s.checkpoints, { id: e.payload.checkpoint_id, reason: e.payload.reason, ts: e.ts }] }),

  'meeting.called': (s, e) => {
    const p = e.payload;
    const dup = Object.values(s.decisions).find((d) => d.topicKey === p.topic_key && d.status === 'active');
    if (dup && p.kind === 'kickoff') return `같은 주제(${p.topic_key})의 유효 결정 ${dup.id}가 있어 재소집 거부(6.4.7)`;
    return {
      ...s,
      meetings: {
        ...s.meetings,
        [p.meeting_id]: {
          id: p.meeting_id,
          kind: p.kind,
          topic: p.topic,
          topicKey: p.topic_key,
          relatedTasks: p.related_tasks,
          participants: p.participants,
          limits: p.limits,
          state: 'called',
          calledAt: e.ts,
          utterances: [],
          confirmations: [],
          decisionIds: [],
        },
      },
      meetingOrder: [...s.meetingOrder, p.meeting_id],
    };
  },

  'meeting.started': (s, e) => {
    const m = s.meetings[e.payload.meeting_id];
    if (!m) return '소집되지 않은 회의';
    return { ...s, meetings: { ...s.meetings, [m.id]: { ...m, state: 'in_progress', startedAt: e.ts } } };
  },

  'meeting.utterance': (s, e) => {
    const m = s.meetings[e.payload.meeting_id];
    if (!m) return '없는 회의의 발언';
    if (m.state !== 'in_progress') return `진행 중이 아닌 회의(${m.state})의 발언`;
    if (m.utterances.length >= m.limits.utterances) return `발언 한도 ${m.limits.utterances} 초과(6.4.5)`;
    return { ...s, meetings: { ...s.meetings, [m.id]: { ...m, utterances: [...m.utterances, { ...e.payload, ts: e.ts }] } } };
  },

  'meeting.decision_drafted': (s, e) => {
    const m = s.meetings[e.payload.meeting_id];
    if (!m) return '없는 회의의 결정 초안';
    return { ...s, meetings: { ...s.meetings, [m.id]: { ...m, state: 'confirming', draft: { ...e.payload, ts: e.ts } } } };
  },

  'meeting.confirmation': (s, e) => {
    const m = s.meetings[e.payload.meeting_id];
    if (!m) return '없는 회의의 확인';
    if (m.confirmations.length >= m.limits.confirmations) return '확인 한도 초과';
    return { ...s, meetings: { ...s.meetings, [m.id]: { ...m, confirmations: [...m.confirmations, { ...e.payload, ts: e.ts }] } } };
  },

  'meeting.decision_recorded': (s, e) => {
    const p = e.payload;
    const m = s.meetings[p.meeting_id];
    if (!m) return '없는 회의의 결정';
    if (e.source !== 'core') return '결정은 Core가 초안을 검증한 뒤에만 저장된다(6.4.6)';
    return {
      ...s,
      decisions: {
        ...s.decisions,
        [p.decision_id]: {
          id: p.decision_id,
          meetingId: p.meeting_id,
          content: p.content,
          rationale: p.rationale,
          topicKey: p.topic_key,
          sourceUtterances: p.source_utterances,
          status: 'active',
          ts: e.ts,
        },
      },
      meetings: { ...s.meetings, [m.id]: { ...m, decisionIds: [...m.decisionIds, p.decision_id] } },
    };
  },

  'meeting.ended': (s, e) => {
    const m = s.meetings[e.payload.meeting_id];
    if (!m) return '없는 회의 종료';
    const state = e.payload.outcome === 'agreed' ? 'ended_agreed' : e.payload.outcome === 'approval_requested' ? 'ended_approval' : e.payload.outcome === 'timeout' ? 'timeout' : 'aborted';
    return { ...s, meetings: { ...s.meetings, [m.id]: { ...m, state, endedAt: e.ts, outcome: e.payload.outcome } } };
  },

  'task.created': (s, e) => {
    const t = e.payload.task;
    if (s.tasks[t.id]) return `업무 ${t.id} 중복 생성`;
    if (t.owner === t.reviewer) return `작성자와 검토자가 같음(${t.owner}) — AC-T2`;
    return {
      ...s,
      tasks: {
        ...s.tasks,
        [t.id]: {
          id: t.id,
          title: t.title,
          status: 'todo',
          revision: 1,
          history: [],
          reviews: [],
          owner: t.owner,
          reviewer: t.reviewer,
          decision: t.decision,
          dependsOn: t.depends_on,
          criteria: t.criteria.map((c) => ({ ...c, status: 'unverified' as const })),
          leases: t.leases,
          reworkCount: 0,
          impactFlag: t.impact_flag ?? null,
          notes: [],
          updatedAt: e.ts,
        },
      },
      taskOrder: [...s.taskOrder, t.id],
    };
  },

  'task.status_changed': (s, e) => {
    const p = e.payload;
    const t = s.tasks[p.task_id];
    if (!t) return `알 수 없는 업무 ${p.task_id}`;
    if (t.status !== p.from) return `현재 상태(${t.status})와 이벤트의 from(${p.from}) 불일치`;
    if (e.evidence_level === 'E3') return '직원 자기 보고(E3)만으로는 업무 상태를 바꿀 수 없다(AC-T1)';
    if (!isCore(e) && !(e.source === 'boss' && e.actor === 'boss' && e.evidence_level === 'T0')) return '업무 전이는 Core 또는 사장 GUI만 가능';
    if (!currentRevision(t, p.revision)) return '이전/불명 개정의 업무 전이';
    if (!TRANSITIONS[t.status].includes(p.to)) return `허용되지 않는 업무 전이: ${p.from} → ${p.to}(5.4)`;
    if (p.from === 'done' && !(e.source === 'boss' && e.actor === 'boss' && e.evidence_level === 'T0')) return '재개방은 사장 수정 요청(T0)만 가능';
    if (p.from === 'in_review' && p.to === 'in_progress' && t.lastReview?.verdict !== 'rejected') return '재작업은 검토 반려 후 가능';
    if (p.to === 'in_progress') {
      const unmet = t.dependsOn.filter((d) => s.tasks[d]?.status !== 'done');
      if (unmet.length) return `의존 업무 미완료: ${unmet.join(', ')}`;
      if (s.employees[t.owner]?.connection !== 'ready') return '담당자 가용 상태가 아님';
      if (t.leases.some((spec) => !Object.values(s.leases).some((l) => l.taskId === t.id && l.owner === t.owner && l.path === spec.path && l.mode === spec.mode && l.state === 'active'))) return '필요한 파일 예약 없음';
    }
    if (p.to === 'in_review' && !s.fileChanges.some((c) => c.taskId === t.id && c.revision === t.revision && p.evidence_ids.includes(c.evidenceId))) return '검토중 전이에는 현재 개정의 변경 근거(E1) 필요';
    if (p.to === 'done') {
      if (t.lastReview?.verdict !== 'approved' || t.lastReview.revision !== t.revision) return '현재 개정의 검토 승인 없이 완료 불가(5.4)';
      const bad = t.criteria.filter((c) => c.revision !== t.revision || (c.status !== 'verified' && c.status !== 'needs_boss'));
      if (bad.length) return `완료 기준 미검증: ${bad.map((c) => c.id).join(', ')}`;
      if (Object.values(s.leases).some((l) => l.taskId === t.id && l.state === 'active')) return '예약 해제 전 완료 불가(5.4)';
    }
    const invalidate = (['in_progress', 'in_review', 'done'].includes(p.from) && ['todo', 'blocked'].includes(p.to)) || (['in_review', 'done'].includes(p.from) && p.to === 'in_progress');
    const next = updateTask(s, t.id, (t) => ({
      ...t, status: p.to,
      ...(invalidate ? {
        revision: t.revision + 1,
        history: [...t.history, { revision: t.revision, criteria: t.criteria, review: t.lastReview }],
        lastReview: undefined,
        criteria: t.criteria.map(({ id, text, verify }) => ({ id, text, verify, status: 'unverified' as const })),
      } : {}),
      reworkCount: p.from === 'in_review' && p.to === 'in_progress' ? t.reworkCount + 1 : t.reworkCount,
      updatedAt: e.ts,
    }));
    return invalidate ? { ...next, company: { ...next.company, goalDone: false } } : next;
  },

  'task.criterion_updated': (s, e) => {
    const p = e.payload;
    const t = s.tasks[p.task_id];
    if (!t) return `알 수 없는 업무 ${p.task_id}`;
    if (!isCore(e)) return '기준 검증은 Core가 근거를 확인한 뒤 기록한다';
    if (!currentRevision(t, p.revision)) return '이전/불명 개정의 기준 검증';
    if (!['in_progress', 'in_review'].includes(t.status)) return '작업/검토 중인 업무만 기준 검증 가능';
    const criterion = t.criteria.find((c) => c.id === p.criterion_id);
    if (!criterion) return '없는 완료 기준';
    if (p.status === 'needs_boss' && criterion.verify !== 'manual_preview') return '수동 시각 기준만 사장 확인 대기로 기록 가능';
    if (p.status === 'verified' && !p.evidence_id) return '검증됨 표시는 근거 ID가 필요';
    if (p.status === 'verified') {
      const run = s.commands.find((c) => c.evidenceId === p.evidence_id && c.taskId === t.id && c.revision === t.revision && c.purpose === 'test' && c.exitCode === 0);
      if (!run || criterion.verify === 'manual_preview') return '현재 개정의 성공한 Core 테스트 근거 없음';
    }
    return updateTask(s, t.id, (t) => ({
      ...t,
      criteria: t.criteria.map((c) => (c.id === p.criterion_id ? { ...c, status: p.status, evidenceId: p.evidence_id, revision: t.revision, confirmedByBoss: false } : c)),
      updatedAt: e.ts,
    }));
  },

  'task.note_added': (s, e) => {
    if (!s.tasks[e.payload.task_id]) return '알 수 없는 업무';
    return updateTask(s, e.payload.task_id, (t) => ({ ...t, notes: [...t.notes, { ts: e.ts, text: e.payload.text }] }));
  },

  'lease.granted': (s, e) => {
    const p = e.payload;
    const clash = Object.values(s.leases).find((l) => l.state === 'active' && l.path === p.path && l.mode === 'write' && p.mode === 'write' && l.owner !== p.owner);
    if (clash) return `쓰기 예약 충돌: ${p.path}는 ${clash.owner}가 예약 중(AC-F1)`;
    return { ...s, leases: { ...s.leases, [p.lease_id]: { id: p.lease_id, taskId: p.task_id, owner: p.owner, path: p.path, mode: p.mode, state: 'active', grantedAt: e.ts } } };
  },

  'lease.released': (s, e) => {
    const l = s.leases[e.payload.lease_id];
    if (!l) return '없는 예약 해제';
    return { ...s, leases: { ...s.leases, [l.id]: { ...l, state: 'released' } } };
  },

  'dispatch.state_changed': (s, e) => {
    const p = e.payload;
    const prior = s.dispatches[p.dispatch_id];
    if (!prior && (!isCore(e) || p.state !== 'sent')) return '지시는 Core가 먼저 원장에 등록해야 함';
    if (prior && (prior.taskId !== p.task_id || prior.employeeId !== p.employee_id || prior.purpose !== p.purpose || prior.revision !== p.revision)) return '지시 ID의 직원/업무/개정/목적 변경 금지';
    if (!isCore(e) && (e.source !== ADAPTERS[p.employee_id] || e.actor !== p.employee_id || e.evidence_level !== 'E2')) return '지시 결과의 연결 출처 불일치';
    if (p.task_id && (!s.tasks[p.task_id] || !currentRevision(s.tasks[p.task_id], p.revision!))) return '이전/불명 개정의 지시';
    return {
      ...s,
      dispatches: {
        ...s.dispatches,
        [p.dispatch_id]: { id: p.dispatch_id, taskId: p.task_id, revision: p.revision, employeeId: p.employee_id, purpose: p.purpose, state: p.state, source: ADAPTERS[p.employee_id], readOnly: p.read_only ?? prior?.readOnly, updatedAt: e.ts },
      },
    };
  },

  'tool.edit_reported': (s, e) => {
    const p = e.payload;
    const d = e.dispatch_id ? s.dispatches[e.dispatch_id] : undefined;
    if (e.evidence_level !== 'E2' || e.actor !== p.employee_id || e.source !== ADAPTERS[p.employee_id] ||
      !d || d.source !== e.source || d.employeeId !== p.employee_id || !d.taskId || d.revision === undefined ||
      !['task.implement', 'task.rework'].includes(d.purpose) || d.readOnly || !p.evidence_id || !p.path ||
      !p.change_id || !p.hash_before || !p.hash_after || p.hash_before === p.hash_after) return '특정 변경에 대한 신뢰 가능한 구조화 편집 보고(E2)가 아님';
    if (hasEvidence(s, p.evidence_id)) return '편집 근거 ID 중복(덮어쓰기 금지)';
    return reconcileAuthors({ ...s, editReports: { ...s.editReports, [p.evidence_id]: { ...p, type: 'tool.edit_reported', source: e.source, dispatchId: d.id, taskId: d.taskId, revision: d.revision } } });
  },

  'file.changed': (s, e) => {
    const p = e.payload;
    if (e.source !== 'watcher' || e.evidence_level !== 'E1') return '파일 변경은 감시기 관측(E1)으로만 기록된다';
    if (p.author_status === 'boss_marked') return '사장 표시는 file.author_marked(T0)로만 가능';
    if (hasEvidence(s, p.evidence_id) || s.fileChanges.some((c) => c.changeId === p.change_id)) return '파일 변경/근거 ID 중복';
    const d = e.dispatch_id ? s.dispatches[e.dispatch_id] : undefined;
    const change: FileChangeWork = {
      changeId: p.change_id,
      evidenceId: p.evidence_id,
      ts: e.ts,
      path: p.path,
      authorStatus: 'unknown',
      candidateAuthorId: p.author_status === 'confirmed' ? p.author_id : undefined,
      candidateEvidenceId: p.author_status === 'confirmed' ? p.author_evidence_id : undefined,
      hashBefore: p.hash_before,
      hashAfter: p.hash_after,
      dispatchId: e.dispatch_id ?? undefined,
      taskId: d?.taskId ?? undefined,
      revision: d?.revision,
      context: p.context,
      diffSummary: p.diff_summary,
    };
    return reconcileAuthors({ ...s, fileChanges: [...s.fileChanges, change] });
  },

  'file.author_marked': (s, e) => {
    if (e.source !== 'boss' || e.actor !== 'boss' || e.evidence_level !== 'T0') return '"내가 수정함" 표시는 사장 GUI 조작(T0)만 가능(AC-A2)';
    const idx = s.fileChanges.findIndex((c) => c.changeId === e.payload.change_id);
    if (idx < 0) return '없는 변경';
    if (s.fileChanges[idx].authorStatus === 'confirmed') return '이미 확인된 직원 변경은 사장 표시로 바꾸지 않음';
    const fileChanges = s.fileChanges.slice();
    fileChanges[idx] = { ...fileChanges[idx], authorStatus: 'boss_marked', authorId: 'boss', markedAt: e.ts };
    return { ...s, fileChanges };
  },

  'employee.claim': (s, e) => ({ ...s, claims: [...s.claims, { ts: e.ts, employeeId: e.payload.employee_id, taskId: e.payload.task_id, text: e.payload.text }] }),

  'command.started': (s, e) => {
    const p = e.payload;
    if (e.source !== 'runner' || e.actor !== 'core' || e.evidence_level !== 'E1') return '명령 시작은 Core 실행기 관측(E1)만 인정';
    if (s.commands.some((c) => c.runId === p.run_id)) return '명령 실행 ID 중복';
    if (p.purpose === 'test' && (!p.task_id || !s.tasks[p.task_id] || !currentRevision(s.tasks[p.task_id], p.revision!))) return '현재 업무 개정에 연결되지 않은 테스트';
    return { ...s, commands: [...s.commands, { runId: p.run_id, command: p.command, purpose: p.purpose, taskId: p.task_id, revision: p.revision, startedAt: e.ts }] };
  },

  'command.finished': (s, e) => {
    if (e.source !== 'runner' || e.evidence_level !== 'E1') return '명령 결과는 Core 실행기 관측(E1)만 인정(P-05)';
    const run = s.commands.find((c) => c.runId === e.payload.run_id);
    if (!run || run.finishedAt || run.command !== e.payload.command || hasEvidence(s, e.payload.evidence_id)) return '없는/완료된 명령 또는 중복/불일치 명령 근거';
    const commands = s.commands.map((c) =>
      c.runId === e.payload.run_id ? { ...c, finishedAt: e.ts, exitCode: e.payload.exit_code, summary: e.payload.summary, evidenceId: e.payload.evidence_id } : c,
    );
    return { ...s, commands };
  },

  'review.submitted': (s, e) => {
    const p = e.payload;
    const t = s.tasks[p.task_id];
    if (!t) return '없는 업무 검토';
    if (p.reviewer === t.owner) return '자기 검토 금지(6.6, AC-T2)';
    if (p.reviewer !== t.reviewer || e.actor !== t.reviewer || e.source !== ADAPTERS[t.reviewer] || !['E2', 'E3'].includes(e.evidence_level)) return '지정 검토자/연결 출처 불일치';
    if (!currentRevision(t, p.revision)) return '이전/불명 개정의 검토';
    const d = e.dispatch_id ? s.dispatches[e.dispatch_id] : undefined;
    if (!d || d.taskId !== t.id || d.revision !== t.revision || d.employeeId !== t.reviewer || d.purpose !== 'task.review' || !d.readOnly) return '현재 개정의 읽기 전용 검토 지시 없음';
    if (t.status !== 'in_review') return `검토중이 아닌 업무(${t.status})의 검토 결과`;
    if (t.lastReview) return '현재 개정의 검토 결과는 이미 제출됨';
    const summary = p.findings.map((f) => f.note).join(' / ');
    const review = { verdict: p.verdict, reviewer: p.reviewer, ts: e.ts, summary, revision: t.revision };
    return updateTask(s, t.id, (t) => ({ ...t, lastReview: review, reviews: [...t.reviews, review], updatedAt: e.ts }));
  },

  'report.published': (s, e) => {
    const p = e.payload;
    // 6.7.1: 서술이 검증되지 않았으면 사실 섹션만 게시
    return {
      ...s,
      reports: [
        ...s.reports,
        {
          id: p.report_id,
          ts: e.ts,
          kind: p.kind,
          periodStart: p.period_start,
          periodEnd: p.period_end,
          facts: p.facts,
          narrative: p.narrative_validated ? p.narrative : null,
          narrativeValidated: p.narrative_validated,
          narrator: p.narrator,
        },
      ],
    };
  },

  'notification.raised': (s, e) => ({
    ...s,
    notifications: [...s.notifications, { id: e.payload.notification_id, ts: e.ts, level: e.payload.level, title: e.payload.title, body: e.payload.body }],
  }),

  'preview.ready': (s, e) => ({ ...s, preview: { url: e.payload.url, command: e.payload.command, ts: e.ts } }),
};

export function reduce(state: ProjectionState, e: AnyEvent): ReduceResult {
  if (e.seq !== undefined && e.seq <= state.lastSeq) {
    // 7.3-6: 이미 반영한 seq는 무시(중복 수신)
    return { state };
  }
  const handler = handlers[e.type] as Handler<EventType> | undefined;
  if (!handler) return reject(state, e, `알 수 없는 이벤트 타입 ${e.type}`);
  const out = handler(state, e as EventEnvelope<EventType>);
  if (typeof out === 'string') return reject(state, e, out);
  return { state: { ...out, lastSeq: e.seq ?? state.lastSeq, lastTs: e.ts } };
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EventStore } from '../src/core/store';
import type { AnyEvent, EventEnvelope, EventType, ScenarioFile } from '../src/schema/events';

const scenario = JSON.parse(readFileSync(join(__dirname, '../public/scenarios/s15-budget-report.json'), 'utf8')) as ScenarioFile;
const timing = { dueMs: 0, processedVirtualMs: 0, wallLagMs: 0 };
const makeStore = () => new EventStore(['emp_gpt', 'emp_claude', 'emp_gemini']);
const append = (s: EventStore, e: AnyEvent) => s.append(e, timing);
function event<T extends EventType>(type: T, payload: EventEnvelope<T>['payload'], extra: Partial<Omit<EventEnvelope<T>, 'type' | 'payload'>> = {}): EventEnvelope<T> {
  return { ts: '2026-10-20T15:00:00+09:00', type, payload, source: 'core', actor: 'core', evidence_level: 'system', ...extra };
}
const template = <T extends EventType>(type: T, pred = (_: EventEnvelope<T>) => true) => structuredClone(scenario.events.find((e) => e.type === type && pred(e as EventEnvelope<T>))!) as EventEnvelope<T>;
function through(s: EventStore, pred: (e: AnyEvent) => boolean) {
  for (const e of scenario.events) { append(s, e); if (pred(e)) break; }
}
function reopen() {
  const s = makeStore();
  through(s, (e) => e.type === 'task.status_changed' && e.payload.task_id === 'T-1' && e.payload.to === 'done');
  for (const [i, path] of ['src/lib/aggregate.ts', 'src/lib/aggregate.test.ts'].entries()) {
    expect(append(s, event('lease.granted', { lease_id: `new-${i}`, task_id: 'T-1', owner: 'emp_gpt', path, mode: 'write', ttl_min: 10 }))).toBeUndefined();
  }
  expect(append(s, event('task.status_changed', { task_id: 'T-1', revision: 1, from: 'done', to: 'in_progress', reason: '수정 요청', evidence_ids: [] }, { source: 'boss', actor: 'boss', evidence_level: 'T0' }))).toBeUndefined();
  return s;
}
function newImplementation(s: EventStore) {
  append(s, event('dispatch.state_changed', { dispatch_id: 'new-work', task_id: 'T-1', revision: 2, employee_id: 'emp_gpt', purpose: 'task.rework', state: 'sent' }));
  append(s, event('file.changed', { change_id: 'new-change', evidence_id: 'new-diff', path: 'src/lib/aggregate.ts', hash_before: 'old', hash_after: 'new', author_status: 'unknown' }, { source: 'watcher', evidence_level: 'E1', dispatch_id: 'new-work' }));
  expect(append(s, event('task.status_changed', { task_id: 'T-1', revision: 2, from: 'in_progress', to: 'in_review', reason: '새 변경본 구현 완료', evidence_ids: ['new-diff'] }))).toBeUndefined();
}

describe('업무 개정별 완료 근거', () => {
  it('호출자가 이벤트를 수정해도 저장된 이력은 바뀌지 않는다', () => {
    const s = makeStore();
    const e = template('task.created');
    append(s, e);
    e.payload.task.title = '나중에 바꾼 주장';
    e.payload.task.criteria[0].text = '나중에 바꾼 기준';
    const stored = s.log[0] as EventEnvelope<'task.created'>;
    expect(stored.payload.task.title).not.toBe(e.payload.task.title);
    expect(s.state.tasks[e.payload.task.id].criteria[0].text).not.toBe(e.payload.task.criteria[0].text);
  });
  it('완료 재개방 시 이전 검토·기준·사장 확인을 무효화하고 이력은 보존한다', () => {
    const s = reopen();
    const t = s.state.tasks['T-1'];
    expect(t.revision).toBe(2);
    expect(t.lastReview).toBeUndefined();
    expect(t.criteria.every((c) => c.status === 'unverified' && !c.evidenceId && !c.confirmedByBoss)).toBe(true);
    expect(t.history[0].review?.verdict).toBe('approved');
    expect(t.history[0].criteria.every((c) => c.status === 'verified')).toBe(true);
    expect(t.reviews).toHaveLength(1);
    expect(s.state.company.goalDone).toBe(false);
    expect(append(s, event('task.status_changed', { task_id: t.id, revision: 2, from: 'in_progress', to: 'done', reason: '이전 승인 재사용', evidence_ids: ['EV-231'] }))?.reason).toContain('허용되지 않는');
    newImplementation(s);
    expect(append(s, event('task.status_changed', { task_id: t.id, revision: 2, from: 'in_review', to: 'done', reason: '새 검토 없음', evidence_ids: [] }))?.reason).toContain('검토 승인');
  });

  it('과거 검토·검증 재전송과 개정 번호만 고친 과거 근거도 새 작업을 승인하지 못한다', () => {
    const s = reopen(); newImplementation(s);
    const review = template('review.submitted', (e) => e.payload.task_id === 'T-1');
    const criterion = template('task.criterion_updated', (e) => e.payload.task_id === 'T-1');
    expect(append(s, review)?.reason).toContain('개정');
    expect(append(s, criterion)?.reason).toContain('개정');
    review.payload.revision = 2;
    criterion.payload.revision = 2;
    expect(append(s, review)?.reason).toContain('검토 지시');
    expect(append(s, criterion)?.reason).toContain('테스트 근거');
    expect(s.state.tasks['T-1'].lastReview).toBeUndefined();
    expect(s.state.tasks['T-1'].criteria.every((c) => c.status === 'unverified')).toBe(true);
  });

  it('새 개정의 검토와 테스트를 마치고 예약을 해제하면 정상 완료한다', () => {
    const s = reopen(); newImplementation(s);
    append(s, event('command.started', { run_id: 'new-run', command: 'npm test', purpose: 'test', task_id: 'T-1', revision: 2 }, { source: 'runner', evidence_level: 'E1' }));
    append(s, event('command.finished', { run_id: 'new-run', command: 'npm test', exit_code: 0, summary: '통과', evidence_id: 'new-test' }, { source: 'runner', evidence_level: 'E1' }));
    for (const criterion_id of ['AC-1', 'AC-2']) expect(append(s, event('task.criterion_updated', { task_id: 'T-1', revision: 2, criterion_id, status: 'verified', evidence_id: 'new-test' }))).toBeUndefined();
    append(s, event('dispatch.state_changed', { dispatch_id: 'new-review', task_id: 'T-1', revision: 2, employee_id: 'emp_claude', purpose: 'task.review', state: 'sent', read_only: true }));
    const review = template('review.submitted', (e) => e.payload.task_id === 'T-1');
    review.payload.revision = 2; review.dispatch_id = 'new-review';
    expect(append(s, review)).toBeUndefined();
    const done = event('task.status_changed', { task_id: 'T-1', revision: 2, from: 'in_review', to: 'done', reason: '새 검토·검증 완료', evidence_ids: ['new-test'] });
    expect(append(s, done)?.reason).toContain('예약 해제');
    for (const lease_id of ['new-0', 'new-1']) append(s, event('lease.released', { lease_id, reason: '완료' }));
    expect(append(s, done)).toBeUndefined();
    expect(s.state.tasks['T-1'].status).toBe('done');
  });

  it('지정 검토자만 승인 가능하며 작성자는 검토할 수 없다', () => {
    const s = makeStore();
    through(s, (e) => e.type === 'dispatch.state_changed' && e.payload.dispatch_id === 'dp_r1');
    const r = template('review.submitted', (e) => e.payload.task_id === 'T-1');
    r.payload.reviewer = 'emp_gpt'; r.actor = 'emp_gpt'; r.source = 'adapter:codex';
    expect(append(s, r)?.reason).toContain('자기 검토');
    r.payload.reviewer = 'emp_gemini'; r.actor = 'emp_gemini'; r.source = 'adapter:antigravity';
    expect(append(s, r)?.reason).toContain('지정 검토자');
    expect(s.state.tasks['T-1'].lastReview).toBeUndefined();
  });

  it('반려 후 재작업은 개정을 올리고, 시각 기준은 새 검토 후에도 사장 확인 대기로 구분한다', () => {
    const s = makeStore();
    through(s, (e) => e.type === 'task.status_changed' && e.payload.task_id === 'T-2' && e.payload.from === 'in_review' && e.payload.to === 'in_progress');
    expect(s.state.tasks['T-2']).toMatchObject({ revision: 2, reworkCount: 1, lastReview: undefined });
    expect(s.state.tasks['T-2'].history[0].review?.verdict).toBe('rejected');
    for (const e of scenario.events.slice(s.log.length)) { append(s, e); if (e.type === 'task.status_changed' && e.payload.task_id === 'T-2' && e.payload.to === 'done') break; }
    expect(s.state.rejections).toEqual([]);
    expect(s.state.tasks['T-2'].criteria.find((c) => c.id === 'AC-3')).toMatchObject({ status: 'needs_boss', revision: 2 });
    const confirm = template('boss.criterion_confirmed'); confirm.payload.revision = 1;
    expect(append(s, confirm)?.reason).toContain('개정');
    confirm.payload.revision = 2;
    expect(append(s, confirm)).toBeUndefined();
    expect(s.state.tasks['T-2'].criteria.find((c) => c.id === 'AC-3')).toMatchObject({ status: 'verified', confirmedByBoss: true });
  });
});

function authorSetup() {
  const s = makeStore();
  through(s, (e) => e.type === 'dispatch.state_changed' && e.payload.dispatch_id === 'dp_t1');
  return { s, report: template('tool.edit_reported'), change: template('file.changed') };
}
describe('작성자 확인은 조회 가능한 편집 보고와 관측을 대조한다', () => {
  it('존재하지 않는 ID와 자기 보고에 포함된 ID는 unknown이다', () => {
    const { s, change } = authorSetup();
    change.payload.author_evidence_id = 'does-not-exist';
    append(s, event('employee.claim', { employee_id: 'emp_gpt', task_id: 'T-1', text: 'tool.edit_reported: does-not-exist' }, { source: 'adapter:codex', actor: 'emp_gpt', evidence_level: 'E3' }));
    append(s, change);
    expect(s.state.fileChanges[0].authorStatus).toBe('unknown');
    expect(s.state.fileChanges[0].authorId).toBeUndefined();
    expect(s.state.fileChanges[0].authorEvidenceId).toBeUndefined();
    expect(s.state.editReports).toEqual({});
  });

  it.each(['employee', 'file', 'change', 'hash', 'dispatch', 'missing-hash'] as const)('%s가 다른 근거는 unknown이다', (field) => {
    const { s, report, change } = authorSetup();
    if (field === 'employee') change.payload.author_id = 'emp_claude';
    if (field === 'file') change.payload.path = 'src/other.ts';
    if (field === 'change') change.payload.change_id = 'another-change';
    if (field === 'hash') change.payload.hash_after = 'another-hash';
    if (field === 'dispatch') change.dispatch_id = 'other-dispatch';
    if (field === 'missing-hash') report.payload.hash_after = '';
    append(s, report); append(s, change);
    expect(s.state.fileChanges[0].authorStatus).toBe('unknown');
    expect(s.state.fileChanges[0].authorId).toBeUndefined();
  });

  it.each(['E3', 'watcher', 'other-adapter', 'wrong-actor'] as const)('%s 편집 보고는 신뢰 근거로 저장하지 않는다', (kind) => {
    const { s, report, change } = authorSetup();
    if (kind === 'E3') report.evidence_level = 'E3';
    if (kind === 'watcher') report.source = 'watcher';
    if (kind === 'other-adapter') report.source = 'adapter:claude-code';
    if (kind === 'wrong-actor') report.actor = 'emp_claude';
    expect(append(s, report)).toBeDefined(); append(s, change);
    expect(s.state.editReports).toEqual({});
    expect(s.state.fileChanges[0].authorStatus).toBe('unknown');
  });

  it.each([false, true])('유효한 보고와 관측은 순서가 바뀌어도 대조 후 confirmed(reportFirst=%s)', (reportFirst) => {
    const { s, report, change } = authorSetup();
    if (reportFirst) append(s, report);
    append(s, change);
    expect(s.state.fileChanges[0].authorStatus).toBe(reportFirst ? 'confirmed' : 'unknown');
    if (!reportFirst) append(s, report);
    expect(s.state.fileChanges[0]).toMatchObject({ authorStatus: 'confirmed', authorId: 'emp_gpt', authorEvidenceId: report.payload.evidence_id });
    expect(s.state.editReports[report.payload.evidence_id].type).toBe('tool.edit_reported');
  });

  it('늦게 온 불일치 보고는 확정하지 않으며 사장 표시는 덮어쓰지 않는다', () => {
    const { s, report, change } = authorSetup(); append(s, change);
    report.payload.hash_after = 'different'; append(s, report);
    expect(s.state.fileChanges[0].authorStatus).toBe('unknown');
    const boss = event('file.author_marked', { change_id: change.payload.change_id, author_status: 'boss_marked' }, { source: 'boss', actor: 'boss', evidence_level: 'T0' });
    expect(append(s, { ...boss, actor: 'emp_gpt' })?.reason).toContain('T0');
    expect(append(s, boss)).toBeUndefined();
    report.payload.evidence_id = 'late-valid'; report.payload.hash_after = change.payload.hash_after;
    append(s, report);
    expect(s.state.fileChanges[0]).toMatchObject({ authorStatus: 'boss_marked', authorId: 'boss' });
  });
  it('다른 이벤트 종류의 ID로는 작성자를 확인할 수 없다', () => {
    const s = makeStore();
    through(s, (e) => e.type === 'command.finished');
    const change = template('file.changed');
    change.payload.change_id = 'different-change'; change.payload.evidence_id = 'different-observation';
    change.payload.author_evidence_id = 'EV-231';
    append(s, change);
    expect(s.state.fileChanges.at(-1)?.authorStatus).toBe('unknown');
    const report = template('tool.edit_reported'); report.payload.evidence_id = 'EV-231';
    expect(append(s, report)?.reason).toContain('중복');
    expect(s.state.fileChanges.at(-1)?.authorStatus).toBe('unknown');
  });
});

import type { TaskStatus } from '../schema/events';
import type { ProjectionState } from '../schema/state';
import { CRITERION_LABEL, TASK_STATUS_LABEL, hms } from './format';

const COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'in_review', 'blocked', 'done'];

export function BoardScreen({ state, name }: { state: ProjectionState; name: (id: string) => string }) {
  const tasks = state.taskOrder.map((id) => state.tasks[id]);
  const cancelled = tasks.filter((t) => t.status === 'cancelled');
  if (!tasks.length) return <div className="empty">아직 업무가 없습니다. 시작 회의가 끝나면 업무가 생성됩니다.</div>;
  return (
    <div className="board">
      {COLUMNS.map((col) => {
        const list = tasks.filter((t) => t.status === col);
        return (
          <section key={col} className={`col col-${col}`} aria-label={TASK_STATUS_LABEL[col]}>
            <h3>
              {TASK_STATUS_LABEL[col]} <span className="count">{list.length}</span>
            </h3>
            {list.map((t) => {
              const verified = t.criteria.filter((c) => c.status === 'verified').length;
              const leases = Object.values(state.leases).filter((l) => l.taskId === t.id && l.state === 'active');
              const deps = t.dependsOn.map((d) => `${d}${state.tasks[d]?.status === 'done' ? '✓' : ''}`);
              return (
                <article key={t.id} className="card">
                  <header>
                    <b>{t.id}</b> {t.title}
                  </header>
                  <div className="row">
                    담당 <b>{name(t.owner)}</b> · 검토 <b>{name(t.reviewer)}</b>
                  </div>
                  <div className="row muted">작업 개정 {t.revision} · {t.status === 'done' ? (t.criteria.some((c) => c.status === 'needs_boss') ? '검토 완료 · 사장 확인 대기' : '검토·검증 완료') : t.status === 'in_review' ? (t.lastReview?.verdict === 'approved' ? '검토 완료 · 기준 검증 대기' : '구현 완료 · 검토 대기') : '완료 전'}</div>
                  {deps.length > 0 && <div className="row">의존: {deps.join(', ')}</div>}
                  {t.decision && <div className="row muted">결정 {t.decision}</div>}
                  <div className="row">
                    완료 기준 {verified}/{t.criteria.length} 검증됨
                  </div>
                  <ul className="crit">
                    {t.criteria.map((c) => (
                      <li key={c.id} className={`crit-${c.status}`}>
                        <span className="chip">{CRITERION_LABEL[c.status]}{c.confirmedByBoss ? '(사장 확인)' : ''}</span> {c.id} {c.text}
                        {c.evidenceId && <span className="muted"> · 근거 {c.evidenceId}</span>}
                      </li>
                    ))}
                  </ul>
                  <div className="row muted">
                    예약 파일 {leases.length}
                    {leases.length ? `: ${leases.map((l) => l.path).join(', ')}` : ''} · 재작업 {t.reworkCount}회
                  </div>
                  {t.lastReview && (
                    <div className={`row review ${t.lastReview.verdict}`}>
                      검토 {t.lastReview.verdict === 'approved' ? '승인' : '반려'}({name(t.lastReview.reviewer)} {hms(t.lastReview.ts)}): {t.lastReview.summary}
                    </div>
                  )}
                  {t.impactFlag && <div className="row impact">⚑ {t.impactFlag}</div>}
                  {t.notes.length > 0 && <div className="row muted">메모: {t.notes[t.notes.length - 1].text}</div>}
                </article>
              );
            })}
          </section>
        );
      })}
      {cancelled.length > 0 && <div className="muted">취소 {cancelled.length}건(접힘)</div>}
    </div>
  );
}

import { useState } from 'react';
import type { CompanyConfig } from '../schema/packages';
import type { MeetingWork, ProjectionState } from '../schema/state';
import { hms } from './format';

const KIND: Record<MeetingWork['kind'], string> = { kickoff: '시작 회의', problem_solving: '문제 해결 회의', change_review: '변경 검토 회의' };
const STATE: Record<MeetingWork['state'], string> = {
  called: '소집',
  in_progress: '진행 중',
  confirming: '합의 확인',
  ended_agreed: '종료(합의)',
  ended_approval: '종료(결재 요청)',
  timeout: '시간 초과',
  aborted: '중단',
};
const STANCE: Record<string, string> = { agree: '동의', disagree: '반대', new: '새 쟁점', none: '의견 없음' };

export function MeetingScreen({ state, name }: { state: ProjectionState; name: (id: string) => string; company: CompanyConfig }) {
  const [sel, setSel] = useState<string | null>(null);
  const ids = state.meetingOrder;
  const current = sel && state.meetings[sel] ? state.meetings[sel] : ids.length ? state.meetings[ids[ids.length - 1]] : null;
  if (!current) return <div className="empty">아직 소집된 회의가 없습니다. 재생을 시작하세요.</div>;
  const m = current;
  const ongoing = m.state === 'in_progress' || m.state === 'confirming';
  const speaking = Object.values(state.employees).find((e) => e.activity === 'meeting' && e.meetingId === m.id && e.sub === 'speaking');
  const elapsed = m.startedAt && state.lastTs ? Math.round((Date.parse(m.endedAt ?? state.lastTs) - Date.parse(m.startedAt)) / 1000) : 0;
  return (
    <div className="meeting">
      <div className="meeting-tabs" role="tablist">
        {ids.map((id) => (
          <button key={id} role="tab" aria-selected={m.id === id} className={m.id === id ? 'on' : ''} onClick={() => setSel(id)}>
            {id} · {KIND[state.meetings[id].kind]} · {STATE[state.meetings[id].state]}
          </button>
        ))}
      </div>
      <header className="meeting-head">
        <h2>
          {m.topic} <span className={`chip ${ongoing ? 'live' : ''}`}>{STATE[m.state]}</span>
        </h2>
        <div className="meta">
          <span>종류: {KIND[m.kind]}</span>
          <span>관련 업무: {m.relatedTasks.length ? m.relatedTasks.join(', ') : '— (회의에서 생성)'}</span>
          <span>참석: {m.participants.map((p) => `${name(p.employee_id)}${p.role === 'recorder' ? '(기록)' : ''}`).join(', ')}</span>
          <span>
            발언 {m.utterances.length}/{m.limits.utterances} · 확인 {m.confirmations.length}/{m.limits.confirmations} · 경과 {Math.floor(elapsed / 60)}분 {elapsed % 60}초 / 한도 {m.limits.minutes}분
          </span>
          {speaking && <span className="speaking">지금 발언: {name(speaking.id)}</span>}
        </div>
      </header>
      <div className="meeting-body">
        <section className="timeline" aria-label="발언 타임라인">
          <h3>발언 타임라인</h3>
          {m.utterances.length === 0 && <p className="muted">첫 발언 대기 중…</p>}
          <ol>
            {m.utterances.map((u) => (
              <li key={u.utterance_id} className="utter">
                <div className="utter-head">
                  <b>{name(u.speaker)}</b> <span className="muted">발언 {u.order} · {u.utterance_id}</span> <time>{hms(u.ts)}</time>
                  <span className="lvl lvl-E3" title="직원 발언은 자기 보고(E3)">E3</span>
                </div>
                <div className="pos">입장: {u.body.position}</div>
                {u.body.rationale.length > 0 && (
                  <div>
                    근거:
                    <ul>
                      {u.body.rationale.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {u.body.proposals.length > 0 && (
                  <div>
                    제안:
                    <ul>
                      {u.body.proposals.map((pr, i) => (
                        <li key={i}>
                          {pr.task}
                          {pr.owner ? ` — 담당 ${pr.owner}` : ''}
                          {pr.reviewer ? `, 검토 ${pr.reviewer}` : ''}
                          {pr.acceptance?.length ? ` · 기준: ${pr.acceptance.join(', ')}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="issues">
                  {u.body.issues.map((is) => (
                    <span key={is.id} className={`chip stance-${is.stance}`}>
                      {is.id} {is.topic}: {STANCE[is.stance]}
                    </span>
                  ))}
                  {u.body.needs_boss && <span className="chip warn">사장 판단 필요</span>}
                </div>
              </li>
            ))}
            {m.draft && (
              <li className="utter draft">
                <div className="utter-head">
                  <b>{name(m.draft.drafter)}</b> <span className="muted">결정 초안</span> <time>{hms(m.draft.ts)}</time>
                </div>
                <ul>
                  {m.draft.decisions.map((d) => (
                    <li key={d.decision_id}>
                      {d.decision_id}: {d.content} <span className="muted">(근거 발언 {d.source_utterances.join(', ')})</span>
                    </li>
                  ))}
                </ul>
              </li>
            )}
            {m.confirmations.map((c, i) => (
              <li key={i} className="utter confirm">
                <b>{name(c.speaker)}</b> 초안 확인: {c.accurate ? '정확함' : '이견'} {c.note ? `— ${c.note}` : ''} <time>{hms(c.ts)}</time>
              </li>
            ))}
          </ol>
        </section>
        <aside className="minutes" aria-label="회의록">
          <h3>결정 기록 (회의록)</h3>
          {m.decisionIds.length === 0 && <p className="muted">Core 검증을 거친 결정이 아직 없습니다.</p>}
          {m.decisionIds.map((id) => {
            const d = state.decisions[id];
            const tasks = state.taskOrder.filter((t) => state.tasks[t].decision === id);
            return (
              <div key={id} className="decision">
                <div>
                  <b>{id}</b> {d.content} <span className="chip ok">{d.status === 'active' ? '유효' : d.status}</span>
                </div>
                <div className="muted">이유: {d.rationale}</div>
                <div className="muted">근거 발언: {d.sourceUtterances.join(', ')} · 주제 키 {d.topicKey}</div>
                {tasks.length > 0 && (
                  <table className="mini">
                    <thead>
                      <tr>
                        <th>업무</th>
                        <th>담당</th>
                        <th>검토</th>
                        <th>완료 기준</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tasks.map((tid) => {
                        const t = state.tasks[tid];
                        return (
                          <tr key={tid}>
                            <td>
                              {tid} {t.title}
                            </td>
                            <td>{name(t.owner)}</td>
                            <td>{name(t.reviewer)}</td>
                            <td>{t.criteria.map((c) => c.text).join(' / ')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })}
          <h4>미해결 쟁점</h4>
          <p className="muted">{m.draft ? (m.draft.unresolved.length ? m.draft.unresolved.join(', ') : '없음') : '초안 전'}</p>
        </aside>
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { EventStore } from '../core/store';
import type { ProjectionState } from '../schema/state';
import { AUTHOR_LABEL, TASK_STATUS_LABEL, authorText, hm, hms, summarize } from './format';

type Tab = 'reports' | 'files' | 'log' | 'timing';

export function ReportsScreen({ state, store, name, animations }: { state: ProjectionState; store: EventStore; name: (id: string) => string; animations: boolean }) {
  const [tab, setTab] = useState<Tab>('reports');
  const tabs: [Tab, string][] = [
    ['reports', `정기 보고 (${state.reports.length})`],
    ['files', `파일 변경 (${state.fileChanges.length})`],
    ['log', `이벤트 로그 (${store.log.length})`],
    ['timing', '처리 시점 검증'],
  ];
  return (
    <div className="reports">
      <div className="meeting-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'reports' && <ReportList state={state} name={name} />}
      {tab === 'files' && <FileChanges state={state} name={name} />}
      {tab === 'log' && <EventLog state={state} store={store} name={name} />}
      {tab === 'timing' && <Timing store={store} animations={animations} />}
    </div>
  );
}

function authorOf(a: string, name: (id: string) => string): string {
  if (a === 'unknown' || a === 'boss_marked') return AUTHOR_LABEL[a];
  return `확인됨: ${name(a)}`;
}

function ReportList({ state, name }: { state: ProjectionState; name: (id: string) => string }) {
  if (!state.reports.length) return <div className="empty">첫 정기 보고는 14:05에 생성됩니다(5분 주기).</div>;
  return (
    <ol className="report-list">
      {state.reports
        .slice()
        .reverse()
        .map((r) => {
          const f = r.facts;
          return (
            <li key={r.id} className="report">
              <header>
                <b>{hm(r.ts)} 보고</b> <span className="muted">{r.id} · 기간 {hm(r.periodStart)}–{hm(r.periodEnd)}</span>
              </header>
              <div className="report-cols">
                <section>
                  <h4>
                    사실 섹션 <span className="muted">(Core가 이벤트에서 결정적으로 생성)</span>
                  </h4>
                  <ul>
                    {f.changed_files.length > 0 && (
                      <li>
                        변경 파일:{' '}
                        {f.changed_files.map((c, i) => (
                          <span key={i} className="chip">
                            {c.path.split('/').pop()} · {authorOf(c.author, name)} · {c.evidence_id}
                          </span>
                        ))}
                      </li>
                    )}
                    {f.task_transitions.length > 0 && (
                      <li>
                        상태 전이: {f.task_transitions.map((t) => `${t.task_id} ${TASK_STATUS_LABEL[t.from]}→${TASK_STATUS_LABEL[t.to]}`).join(', ')}
                      </li>
                    )}
                    {f.commands.length > 0 && <li>Core 실행: {f.commands.map((c) => `npm test 종료 코드 ${c.exit_code} (${c.evidence_id})`).join(', ')}</li>}
                    {f.in_progress.length > 0 && <li>진행 중: {f.in_progress.map((t) => `${t.task_id}(${name(t.owner)}) ${t.note}`).join(' / ')}</li>}
                    {f.waiting.length > 0 && <li>대기: {f.waiting.map((t) => `${t.task_id}(${name(t.owner)}) ${t.note}`).join(' / ')}</li>}
                    <li>진행률: {f.progress.join(' · ') || '—'}</li>
                    <li>사장 판단 필요: {f.approvals_pending ? `${f.approvals_pending}건` : '없음'} · 장애: {f.incidents.length ? f.incidents.join(' / ') : '없음'}</li>
                    {f.next.length > 0 && <li>다음: {f.next.join(', ')}</li>}
                  </ul>
                </section>
                <section>
                  <h4>
                    서술 <span className="muted">({r.narrator ? name(r.narrator) : '—'} 작성)</span>{' '}
                    {r.narrativeValidated ? <span className="chip ok">근거 ID 검증 통과</span> : <span className="chip warn">서술 검증 실패 — 사실 섹션만 게시</span>}
                  </h4>
                  <p>{r.narrative ?? '—'}</p>
                </section>
              </div>
            </li>
          );
        })}
    </ol>
  );
}

function FileChanges({ state, name }: { state: ProjectionState; name: (id: string) => string }) {
  if (!state.fileChanges.length) return <div className="empty">아직 파일 변경이 관측되지 않았습니다.</div>;
  return (
    <div>
      <p className="muted">
        작성자는 도구의 편집 보고(E2)가 감시기 관측(E1)과 맞을 때만 “확인됨”입니다. 그 외는 “작성자 불명”으로 보호되며, 정황(당시 예약 보유자·실행 중 지시)은 참고용으로만 표시합니다(7.7.1).
      </p>
      <table className="grid">
        <thead>
          <tr>
            <th>시각</th>
            <th>변경</th>
            <th>파일</th>
            <th>작성자 판정</th>
            <th>판정 근거</th>
            <th>정황(참고용)</th>
            <th>diff 요약</th>
          </tr>
        </thead>
        <tbody>
          {state.fileChanges.map((c) => (
            <tr key={c.changeId} className={`author-${c.authorStatus}`}>
              <td>{hms(c.ts)}</td>
              <td>
                {c.changeId} <span className="muted">{c.evidenceId}</span>
              </td>
              <td>{c.path}</td>
              <td>
                <span className={`chip author-${c.authorStatus}`}>{authorText(c.authorStatus, c.authorId, name)}</span>
                {c.authorStatus !== 'confirmed' && <div className="muted">자동 복구 대상 아님(보호)</div>}
              </td>
              <td>{c.authorStatus === 'confirmed' ? `편집 보고 ${c.authorEvidenceId}` : c.authorStatus === 'boss_marked' ? `사장 표시(T0) ${hms(c.markedAt)}` : '편집 보고 없음'}</td>
              <td className="muted">
                {c.context?.lease_holder ? `예약 보유자 ${name(c.context.lease_holder)}` : ''}
                {c.context?.running_dispatch ? ` · 실행 중 지시 ${c.context.running_dispatch}` : ''}
              </td>
              <td>{c.diffSummary}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EventLog({ state, store, name }: { state: ProjectionState; store: EventStore; name: (id: string) => string }) {
  const [filter, setFilter] = useState('');
  const rej = new Map(state.rejections.map((r) => [r.seq, r.reason]));
  const rows = store.log.filter((e) => !filter || e.type.startsWith(filter) || e.evidence_level === filter);
  const types = ['employee', 'meeting', 'task', 'file', 'command', 'review', 'report', 'dispatch', 'boss', 'E1', 'E2', 'E3', 'T0'];
  return (
    <div>
      <div className="filters">
        필터:{' '}
        <button className={!filter ? 'on' : ''} onClick={() => setFilter('')}>
          전체
        </button>
        {types.map((t) => (
          <button key={t} className={filter === t ? 'on' : ''} onClick={() => setFilter(t)}>
            {t}
          </button>
        ))}
        {state.rejections.length > 0 && <span className="chip danger">거부 {state.rejections.length}건</span>}
      </div>
      <table className="grid log">
        <thead>
          <tr>
            <th>seq</th>
            <th>시각</th>
            <th>type</th>
            <th>source</th>
            <th>등급</th>
            <th>내용</th>
          </tr>
        </thead>
        <tbody>
          {rows
            .slice()
            .reverse()
            .map((e) => (
              <tr key={e.seq} className={rej.has(e.seq!) ? 'rejected' : ''}>
                <td>{e.seq}</td>
                <td>{hms(e.ts)}</td>
                <td>
                  <code>{e.type}</code>
                </td>
                <td>{e.source}</td>
                <td>
                  <span className={`lvl lvl-${e.evidence_level}`}>{e.evidence_level}</span>
                </td>
                <td>
                  {summarize(e, name)}
                  {rej.has(e.seq!) && <div className="reject-reason">거부됨(상태 변경 없음): {rej.get(e.seq!)}</div>}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function Timing({ store, animations }: { store: EventStore; animations: boolean }) {
  const p = store.processed;
  const maxLag = p.reduce((m, r) => Math.max(m, r.wallLagMs), 0);
  const avgLag = p.length ? p.reduce((s, r) => s + r.wallLagMs, 0) / p.length : 0;
  const maxVirtualSkew = p.reduce((m, r) => Math.max(m, r.processedVirtualMs - r.dueMs), 0);
  return (
    <div>
      <p>
        재생 시계는 렌더 루프와 별개인 타이머로 진행합니다. 아래 값은 각 이벤트가 <b>예정 시각</b> 이후 실제로 리듀서에 반영되기까지의 벽시계 지연입니다. 애니메이션을 끄거나 켜도 이 값의 분포가 같아야 합니다(R-24, AC-G2).
      </p>
      <div className="stats">
        <span className="chip">현재 애니메이션: {animations ? '켜짐' : '꺼짐'}</span>
        <span className="chip">처리 {p.length}건</span>
        <span className="chip">최대 지연 {maxLag.toFixed(1)}ms</span>
        <span className="chip">평균 지연 {avgLag.toFixed(1)}ms</span>
        <span className="chip">가상 시각 최대 오차 {(maxVirtualSkew / 1000).toFixed(2)}s(재생 배속 × 타이머 간격 이내)</span>
        <span className="chip">거부 {p.filter((r) => r.rejected).length}건</span>
      </div>
      <table className="grid">
        <thead>
          <tr>
            <th>seq</th>
            <th>type</th>
            <th>예정(시작 기준)</th>
            <th>반영 가상 시각</th>
            <th>벽시계 지연</th>
          </tr>
        </thead>
        <tbody>
          {p
            .slice(-60)
            .reverse()
            .map((r) => (
              <tr key={r.seq} className={r.rejected ? 'rejected' : ''}>
                <td>{r.seq}</td>
                <td>
                  <code>{r.type}</code>
                </td>
                <td>{(r.dueMs / 1000).toFixed(1)}s</td>
                <td>{(r.processedVirtualMs / 1000).toFixed(1)}s</td>
                <td>{r.wallLagMs.toFixed(1)}ms</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

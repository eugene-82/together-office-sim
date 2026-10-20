import type { ReactNode } from 'react';
import type { EventStore } from '../core/store';
import type { CompanyConfig } from '../schema/packages';
import type { ProjectionState } from '../schema/state';
import { ACTIVITY_LABEL, connectionText, type VisualTarget } from '../visual/director';
import { hms, summarize } from './format';

export function OfficeScreen(p: { state: ProjectionState; store: EventStore; targets: VisualTarget[]; name: (id: string) => string; company: CompanyConfig; children: ReactNode }) {
  const feed = p.store.log.slice(-40).reverse();
  const rejectedSeqs = new Set(p.state.rejections.map((r) => r.seq));
  return (
    <div className="office">
      <section className="office-stage">{p.children}</section>
      <aside className="office-side">
        <h3>알림</h3>
        <ul className="notes">
          {p.state.notifications.length === 0 && <li className="muted">알림 없음</li>}
          {p.state.notifications
            .slice()
            .reverse()
            .map((n) => (
              <li key={n.id} className={`note ${n.level}`}>
                <div>
                  <b>{n.title}</b> <time>{hms(n.ts)}</time>
                </div>
                <div>{n.body}</div>
              </li>
            ))}
        </ul>
        <h3>활동 피드</h3>
        <ol className="feed" aria-label="최근 이벤트">
          {feed.map((e) => (
            <li key={e.seq} className={rejectedSeqs.has(e.seq!) ? 'rejected' : ''}>
              <time>{hms(e.ts)}</time>
              <span className={`lvl lvl-${e.evidence_level}`} title="근거·권한 등급">
                {e.evidence_level}
              </span>
              <span>{summarize(e, p.name)}</span>
              {rejectedSeqs.has(e.seq!) && <em> — 거부됨: {p.state.rejections.find((r) => r.seq === e.seq)?.reason}</em>}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

/** 애니메이션 끄기 시 대체 뷰: 목록형 "직원 현황"(9.5) */
export function StaffListView({ targets, company }: { targets: VisualTarget[]; company: CompanyConfig }) {
  return (
    <div className="staff-list">
      <h2>직원 현황 (애니메이션 꺼짐 — 렌더 루프 정지, 이벤트 처리는 계속)</h2>
      <table>
        <thead>
          <tr>
            <th>직원</th>
            <th>연결 도구</th>
            <th>연결 상태</th>
            <th>작업 상태</th>
            <th>위치</th>
            <th>상태 텍스트</th>
          </tr>
        </thead>
        <tbody>
          {targets.map((t) => {
            const emp = company.employees.find((e) => e.id === t.employeeId)!;
            return (
              <tr key={t.employeeId} className={`tone-${t.tone}`}>
                <td>
                  <b>{t.name}</b> {t.badge}
                </td>
                <td>{emp.tool}</td>
                <td>{connectionText(t.connection)}</td>
                <td>{ACTIVITY_LABEL[t.workState]}</td>
                <td>{t.area === 'meeting' ? '회의실' : t.area === 'lounge' ? '휴게실' : '자기 자리'}</td>
                <td>{t.statusText}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

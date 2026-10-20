import type { CompanyConfig } from '../schema/packages';
import type { ProjectionState } from '../schema/state';
import { ACTIVITY_LABEL, connectionText, type VisualTarget } from '../visual/director';

/** 모든 화면 하단에 항상 보이는 직원 상태 텍스트(R-24, AC-G3) */
export function StaffStrip({ targets, company, state }: { targets: VisualTarget[]; company: CompanyConfig; state: ProjectionState }) {
  return (
    <footer className="staff-strip" aria-live="polite" aria-label="직원 상태">
      {targets.map((t) => {
        const emp = company.employees.find((e) => e.id === t.employeeId)!;
        return (
          <div key={t.employeeId} className={`staff tone-${t.tone}`}>
            <div className="staff-head">
              <b>{t.name}</b>
              <span className="tool">{emp.tool}</span>
              <span className={`chip conn-${t.connection}`}>{connectionText(t.connection)}</span>
              <span className="chip">{ACTIVITY_LABEL[t.workState]}</span>
              {t.badge && <span aria-hidden="true">{t.badge}</span>}
            </div>
            <div className="staff-text">{t.statusText}</div>
          </div>
        );
      })}
      <div className="staff boss">
        <div className="staff-head">
          <b>사장 지시</b>
        </div>
        <div className="staff-text muted">{state.instructions.at(-1)?.text ?? state.company.goal ?? '시제품에서는 지시 입력 대신 시나리오의 사장 입력이 재생됩니다'}</div>
      </div>
    </footer>
  );
}

import type { Replayer, ReplayClockInfo } from '../core/replayer';
import type { ScenarioFile } from '../schema/events';
import type { CompanyConfig } from '../schema/packages';
import type { ProjectionState } from '../schema/state';
import { hmsFromMs, RUN_STATE_LABEL } from './format';

const SPEEDS = [1, 5, 10, 30, 60, 120];

interface Props {
  company: CompanyConfig;
  state: ProjectionState;
  clock: ReplayClockInfo | null;
  replayer: Replayer | null;
  scenario: ScenarioFile | null;
  scenarios: { id: string; title: string }[];
  scenarioId: string;
  onScenario: (id: string) => void;
  speed: number;
  onSpeed: (s: number) => void;
  animations: boolean;
  onAnimations: (v: boolean) => void;
  reducedMotion: boolean;
  onReducedMotion: (v: boolean) => void;
}

export function TopBar(p: Props) {
  const c = p.clock;
  const startMs = p.replayer?.startMs ?? 0;
  const pct = c ? Math.min(100, (c.virtualMs / c.durationMs) * 100) : 0;
  const pendingNotes = p.state.notifications.filter((n) => n.level !== 'info').length;
  return (
    <header className="topbar">
      <div className="fake-banner" role="status">
        <strong>⚠ 가짜 이벤트 재생 중</strong>
        <span>실제 도구(Codex·Claude Code·Antigravity) 연동 결과가 아닙니다 · 시나리오: {p.scenario?.title ?? '…'}</span>
      </div>
      <div className="bar">
        <div className="brand">
          <span className="logo">Together</span>
          <span className="company">{p.company.name}</span>
          <span className={`chip run-${p.state.company.runState}`}>{RUN_STATE_LABEL[p.state.company.runState]}</span>
          {p.state.company.goalDone && <span className="chip ok">목표 1차 완료</span>}
          {pendingNotes > 0 && <span className="chip warn">주의 알림 {pendingNotes}</span>}
        </div>
        <div className="replay" aria-label="가짜 이벤트 재생 제어">
          <span className="clock" aria-label="시나리오 시각">{c ? hmsFromMs(startMs + c.virtualMs) : '--:--:--'}</span>
          {c?.status === 'playing' ? (
            <button onClick={() => p.replayer?.pause()}>⏸ 일시정지</button>
          ) : (
            <button className="primary" onClick={() => p.replayer?.play()}>
              ▶ {c?.status === 'ended' ? '처음부터 재생' : c && c.cursor > 0 ? '계속' : '재생'}
            </button>
          )}
          <button onClick={() => p.replayer?.stepNext()} disabled={!c || c.cursor >= c.total} title="다음 이벤트 시각으로 이동">
            ⏭ 다음 이벤트
          </button>
          <button onClick={() => p.replayer?.restart()}>↺ 처음으로</button>
          <label>
            속도
            <select value={p.speed} onChange={(e) => p.onSpeed(Number(e.target.value))}>
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </label>
          <label>
            시나리오
            <select value={p.scenarioId} onChange={(e) => p.onScenario(e.target.value)}>
              {p.scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          <div className="progress" title={c ? `이벤트 ${c.cursor}/${c.total}` : ''}>
            <div style={{ width: `${pct}%` }} />
            <span>
              이벤트 {c?.cursor ?? 0}/{c?.total ?? 0}
              {c?.status === 'ended' ? ' · 재생 끝' : ''}
            </span>
          </div>
        </div>
        <div className="toggles">
          <label>
            <input type="checkbox" checked={p.animations} onChange={(e) => p.onAnimations(e.target.checked)} /> 애니메이션
          </label>
          <label>
            <input type="checkbox" checked={p.reducedMotion} onChange={(e) => p.onReducedMotion(e.target.checked)} /> 모션 감소
          </label>
        </div>
      </div>
    </header>
  );
}

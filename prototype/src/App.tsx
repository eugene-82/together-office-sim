import { useEffect, useMemo, useRef, useState } from 'react';
import { Replayer } from './core/replayer';
import { EventStore } from './core/store';
import type { ScenarioFile } from './schema/events';
import type { CompanyConfig } from './schema/packages';
import { applyPalette, characterFor, loadPackages, type LoadedPackages } from './theme/loader';
import { computeTargets } from './visual/director';
import { makeNamer } from './ui/format';
import { prefersReducedMotion, usePersisted, useProjection, useReplayClock } from './ui/hooks';
import { TopBar } from './ui/TopBar';
import { OfficeCanvas, type OfficeCanvasHandle } from './ui/OfficeCanvas';
import { OfficeScreen, StaffListView } from './ui/OfficeScreen';
import { MeetingScreen } from './ui/MeetingScreen';
import { BoardScreen } from './ui/BoardScreen';
import { ReportsScreen } from './ui/ReportsScreen';
import { PackagesScreen } from './ui/PackagesScreen';
import { StaffStrip } from './ui/StaffStrip';
import { Toasts } from './ui/Toasts';

export type Screen = 'office' | 'meeting' | 'board' | 'reports' | 'packages';

interface Boot {
  company: CompanyConfig;
  pkgs: LoadedPackages;
  scenarios: { id: string; file: string; title: string }[];
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

export default function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const company = await getJson<CompanyConfig>('/company/company.json');
      const [pkgs, idx] = await Promise.all([loadPackages(company), getJson<{ scenarios: Boot['scenarios'] }>('/scenarios/index.json')]);
      applyPalette(pkgs.office.palette, pkgs.office.manifest.fonts?.ui);
      setBoot({ company, pkgs, scenarios: idx.scenarios });
    })().catch((e) => setErr(String(e)));
  }, []);
  if (err) return <div className="boot-error">시제품을 시작하지 못했습니다: {err}</div>;
  if (!boot) return <div className="boot">패키지와 시나리오를 불러오는 중…</div>;
  return <Main boot={boot} />;
}

const NAV: { id: Screen; label: string }[] = [
  { id: 'office', label: '사무실' },
  { id: 'meeting', label: '회의실' },
  { id: 'board', label: '업무 보드' },
  { id: 'reports', label: '보고·기록' },
  { id: 'packages', label: '테마·캐릭터' },
];

function Main({ boot }: { boot: Boot }) {
  const { company, pkgs } = boot;
  const store = useMemo(() => new EventStore(company.employees.map((e) => e.id)), [company]);
  const [scenarioId, setScenarioId] = usePersisted('scenario', boot.scenarios[0].id);
  const [speed, setSpeed] = usePersisted('speed', 30);
  const [screen, setScreen] = usePersisted<Screen>('screen', 'office');
  const [animations, setAnimations] = usePersisted('animations', true);
  const [reducedMotion, setReducedMotion] = usePersisted('reducedMotion', prefersReducedMotion());
  const [charOverrides, setCharOverrides] = usePersisted<Record<string, string>>('charOverrides', {});
  const [replayer, setReplayer] = useState<Replayer | null>(null);
  const [scenario, setScenario] = useState<ScenarioFile | null>(null);
  const canvasRef = useRef<OfficeCanvasHandle>(null);

  // 시나리오 로드 → 재생기 생성(재생기는 렌더러와 독립)
  useEffect(() => {
    let r: Replayer | null = null;
    let cancelled = false;
    const entry = boot.scenarios.find((s) => s.id === scenarioId) ?? boot.scenarios[0];
    getJson<ScenarioFile>(`/scenarios/${entry.file}`).then((sc) => {
      if (cancelled) return;
      store.reset();
      r = new Replayer(store, sc, { speed });
      setScenario(sc);
      setReplayer(r);
      // 개발 도구: 콘솔에서 재생·처리 기록 확인
      (window as unknown as Record<string, unknown>).__together = { store, replayer: r, renderer: () => canvasRef.current?.renderer() };
    });
    return () => {
      cancelled = true;
      r?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarioId, store]);

  const state = useProjection(store);
  const clock = useReplayClock(replayer);
  const nowMs = (replayer?.startMs ?? 0) + (clock?.virtualMs ?? 0);
  const minuteBucket = Math.floor(nowMs / 15000);
  const name = useMemo(() => makeNamer(company), [company]);

  const characters = useMemo(() => {
    const out: Record<string, ReturnType<typeof characterFor>> = {};
    for (const e of company.employees) out[e.id] = characterFor(pkgs, charOverrides[e.id] ?? e.character_ref);
    return out;
  }, [company, pkgs, charOverrides]);

  // 작업 상태 → 시각 상태 (순수 계산). 렌더러에는 최신 목표만 전달.
  const targets = useMemo(
    () => computeTargets(state, company, pkgs.office.layout, pkgs.office.manifest.stateMapping, nowMs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, company, pkgs, minuteBucket],
  );

  const officeVisible = screen === 'office';
  const canvasRunning = animations && officeVisible;

  return (
    <div className="app">
      <TopBar
        company={company}
        state={state}
        clock={clock}
        replayer={replayer}
        scenario={scenario}
        scenarios={boot.scenarios}
        scenarioId={scenarioId}
        onScenario={setScenarioId}
        speed={speed}
        onSpeed={(s) => {
          setSpeed(s);
          replayer?.setSpeed(s);
        }}
        animations={animations}
        onAnimations={setAnimations}
        reducedMotion={reducedMotion}
        onReducedMotion={setReducedMotion}
      />
      <div role="status" className="package-errors">
        {pkgs.office.safeMode && <p>사무실 테마 로딩 실패 → 내장 안전 사무실: {pkgs.office.validation.errors.join('; ')}</p>}
        {company.employees.filter((e) => !pkgs.characters[charOverrides[e.id] ?? e.character_ref]).map((e) => {
          const ref = charOverrides[e.id] ?? e.character_ref;
          const rejected = pkgs.rejected.find((r) => r.id === ref);
          return <p key={e.id}>{e.display_name}: {ref} 로딩 실패 → 내장 기본 캐릭터. {rejected?.validation.errors.join('; ') ?? '설치된 캐릭터 없음'}</p>;
        })}
      </div>
      <div className="body">
        <nav className="nav" aria-label="화면">
          {NAV.map((n) => (
            <button key={n.id} className={screen === n.id ? 'on' : ''} onClick={() => setScreen(n.id)} aria-current={screen === n.id ? 'page' : undefined}>
              {n.label}
              {n.id === 'meeting' && state.meetingOrder.some((id) => state.meetings[id].state === 'in_progress' || state.meetings[id].state === 'confirming') ? <span className="dot live" /> : null}
            </button>
          ))}
          <div className="nav-note">결재함·결과물·설정 화면은 이 시제품 범위 밖(트랙 B는 B-1~B-4만)</div>
        </nav>
        <main className="main">
          <div className={officeVisible ? 'screen' : 'screen hidden'}>
            <OfficeScreen state={state} store={store} targets={targets} name={name} company={company}>
              <div className={animations ? 'canvas-wrap' : 'canvas-wrap hidden'}>
                <OfficeCanvas ref={canvasRef} office={pkgs.office} company={company} characters={characters} targets={targets} running={canvasRunning} reducedMotion={reducedMotion} />
              </div>
              {!animations && <StaffListView targets={targets} company={company} />}
            </OfficeScreen>
          </div>
          {screen === 'meeting' && <MeetingScreen state={state} name={name} company={company} />}
          {screen === 'board' && <BoardScreen state={state} name={name} />}
          {screen === 'reports' && <ReportsScreen state={state} store={store} name={name} animations={animations} />}
          {screen === 'packages' && (
            <PackagesScreen
              pkgs={pkgs}
              company={company}
              overrides={charOverrides}
              onOverride={(emp, ref) => setCharOverrides({ ...charOverrides, [emp]: ref })}
              onReset={() => setCharOverrides({})}
            />
          )}
        </main>
      </div>
      <StaffStrip targets={targets} company={company} state={state} />
      <Toasts notifications={state.notifications} />
    </div>
  );
}

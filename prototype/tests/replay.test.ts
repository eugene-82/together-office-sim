import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Replayer, type Scheduler } from '../src/core/replayer';
import { EventStore } from '../src/core/store';
import type { ScenarioFile } from '../src/schema/events';
import type { CharacterManifest, CompanyConfig, OfficeLayout, OfficeManifest } from '../src/schema/packages';
import { validateCharacter, validateOffice } from '../src/theme/validate';
import { computeTargets } from '../src/visual/director';
import { resolveMotion } from '../src/visual/motion';

const pub = (p: string) => JSON.parse(readFileSync(join(__dirname, '..', 'public', p), 'utf8'));
const company = pub('company/company.json') as CompanyConfig;
const s15 = pub('scenarios/s15-budget-report.json') as ScenarioFile;
const demo = pub('scenarios/demo-states.json') as ScenarioFile;
const layout = pub('packages/office.basic-studio/layout.json') as OfficeLayout;
const officeManifest = pub('packages/office.basic-studio/manifest.json') as OfficeManifest;
const ids = company.employees.map((e) => e.id);

/** 가짜 시계·타이머로 재생기를 끝까지 돌린다 */
function runReplay(sc: ScenarioFile, speed: number, onState?: (store: EventStore, nowMs: number) => void) {
  let now = 0;
  let tickFn: (() => void) | null = null;
  const scheduler: Scheduler = {
    setInterval: (fn) => {
      tickFn = fn;
      return 1;
    },
    clearInterval: () => {
      tickFn = null;
    },
  };
  const store = new EventStore(ids);
  const r = new Replayer(store, sc, { clock: { now: () => now }, scheduler, speed });
  if (onState) store.subscribe(() => onState(store, r.startMs + r.info().virtualMs));
  r.play();
  let guard = 0;
  while (r.info().status !== 'ended' && guard++ < 100000) {
    now += 20;
    tickFn!();
  }
  return { store, r };
}

describe('15장 시나리오 재생', () => {
  it('끝까지 재생되고 거부 없이 기대 상태에 도달한다', () => {
    const { store, r } = runReplay(s15, 60);
    const s = store.state;
    expect(r.info().status).toBe('ended');
    expect(store.log.length).toBe(s15.events.length);
    expect(s.rejections).toEqual([]);
    expect(['T-1', 'T-2', 'T-3'].map((t) => s.tasks[t].status)).toEqual(['done', 'done', 'done']);
    expect(s.tasks['T-4'].status).toBe('todo');
    expect(s.tasks['T-2'].reworkCount).toBe(1);
    expect(s.reports.map((x) => x.id)).toEqual(['R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6']);
    expect(s.meetings['M-1'].state).toBe('ended_agreed');
    expect(s.meetings['M-1'].utterances).toHaveLength(4);
    expect(s.meetings['M-2'].state).toBe('in_progress');
    expect(Object.keys(s.decisions)).toEqual(['D-1', 'D-2']);
    const c4 = s.fileChanges.find((c) => c.changeId === 'C-4')!;
    expect(c4.authorStatus).toBe('boss_marked');
    expect(s.fileChanges.filter((c) => c.authorStatus === 'confirmed')).toHaveLength(6);
    const crit = ['T-1', 'T-2', 'T-3'].flatMap((t) => s.tasks[t].criteria);
    expect(crit).toHaveLength(5);
    expect(crit.every((c) => c.status === 'verified')).toBe(true);
    expect(s.company.goalDone).toBe(true);
    expect(Object.values(s.leases).filter((l) => l.state === 'active')).toHaveLength(0);
  });

  it('작성자 확인 근거 없는 변경은 정황이 있어도 작성자 불명으로 남는다(AC-F3)', () => {
    const store = new EventStore(ids);
    for (const e of s15.events) {
      if (e.type === 'file.author_marked') break; // 사장 표시 직전까지
      store.append(e, { dueMs: 0, processedVirtualMs: 0, wallLagMs: 0 });
    }
    const c4 = store.state.fileChanges.find((c) => c.changeId === 'C-4')!;
    expect(c4.authorStatus).toBe('unknown');
    expect(c4.authorId).toBeUndefined();
    expect(c4.context?.lease_holder).toBe('emp_claude');
  });
});

describe('리듀서 전이 규칙', () => {
  it('직원 자기 보고(E3)만으로는 완료되지 않는다(AC-T1)', () => {
    const { store } = runReplay(demo, 60);
    expect(store.state.rejections).toHaveLength(1);
    expect(store.state.rejections[0].reason).toContain('E3');
    expect(store.state.tasks['T-6'].status).toBe('blocked');
  });

  it('직원이나 감시기가 보낸 "사장 표시"는 거부된다(AC-A2)', () => {
    const store = new EventStore(ids);
    for (const e of s15.events.slice(0, s15.events.findIndex((x) => x.type === 'file.author_marked'))) store.append(e, { dueMs: 0, processedVirtualMs: 0, wallLagMs: 0 });
    const fake = { ts: '2026-10-20T14:16:30+09:00', type: 'file.author_marked', source: 'adapter:claude-code', actor: 'emp_claude', evidence_level: 'E3', payload: { change_id: 'C-4', author_status: 'boss_marked' } } as const;
    const rej = store.append(fake, { dueMs: 0, processedVirtualMs: 0, wallLagMs: 0 });
    expect(rej?.reason).toContain('T0');
    expect(store.state.fileChanges.find((c) => c.changeId === 'C-4')!.authorStatus).toBe('unknown');
  });
});

describe('시각 상태는 작업 상태 처리를 늦추지 않는다(R-24, AC-G2)', () => {
  it('시각 계층 구독(무거운 계산·오류 포함) 유무와 관계없이 처리 시점이 같다', () => {
    const key = (s: EventStore) => s.processed.map((p) => `${p.seq}:${p.type}:${p.dueMs}:${p.processedVirtualMs}`);
    const plain = runReplay(s15, 30).store;
    let calls = 0;
    const visual = runReplay(s15, 30, (store, nowMs) => {
      calls++;
      computeTargets(store.state, company, layout, officeManifest.stateMapping, nowMs);
      const until = Date.now() + 0.2;
      while (Date.now() < until); // 바쁜 렌더러 흉내
      if (calls % 50 === 0) throw new Error('시각 계층 오류');
    }).store;
    expect(calls).toBeGreaterThan(100);
    expect(key(visual)).toEqual(key(plain));
    expect(visual.state).toEqual(plain.state);
    // 가상 시각 오차는 배속 × 타이머 간격(30 × 20ms = 0.6s) 이내
    for (const p of plain.processed) expect(p.processedVirtualMs - p.dueMs).toBeLessThanOrEqual(600);
  });

  it('회의 시작 즉시(같은 시각) 첫 발언 지시가 나간다 — 이동 애니메이션을 기다리지 않음', () => {
    const called = s15.events.find((e) => e.type === 'meeting.called')!;
    const firstDispatch = s15.events.find((e) => e.type === 'dispatch.state_changed' && e.payload.purpose === 'meeting.utterance')!;
    expect(firstDispatch.ts).toBe(called.ts);
  });
});

describe('9.4 모션 대체 규칙', () => {
  const bot = pub('packages/char.pixel-bot/manifest.json') as CharacterManifest;
  const mannequin = pub('packages/char.mannequin/manifest.json') as CharacterManifest;
  it('패키지 → fallbacks → 엔진 체인 → 내장 순서', () => {
    expect(resolveMotion(bot, 'work.desk')).toMatchObject({ key: 'work.desk', source: 'package' });
    expect(resolveMotion(bot, 'meeting.listen')).toMatchObject({ key: 'idle', source: 'package-fallback' });
    expect(resolveMotion(bot, 'review')).toMatchObject({ key: 'work.desk', source: 'engine-chain' });
    expect(resolveMotion(bot, 'blocked')).toMatchObject({ key: 'idle', badge: '❗' });
    expect(resolveMotion(bot, 'done')).toMatchObject({ key: 'idle', badge: '✔' });
    expect(resolveMotion(bot, 'rest')).toMatchObject({ key: 'idle', alpha: 0.5 });
    expect(resolveMotion(mannequin, 'walk')).toMatchObject({ key: 'idle', teleport: true });
    const empty = { ...mannequin, motions: {} } as CharacterManifest;
    expect(resolveMotion(empty, 'meeting.speak')).toMatchObject({ source: 'builtin', key: 'meeting.speak' });
  });
});

describe('패키지 검증(9.6)', () => {
  it('기본 패키지는 통과, 스크립트·경로 탈출 패키지는 거부(AC-G5)', () => {
    for (const id of ['char.mint-hoodie', 'char.amber-cardigan', 'char.sky-beret', 'char.mannequin']) {
      expect(validateCharacter(pub(`packages/${id}/manifest.json`)).errors).toEqual([]);
    }
    expect(validateCharacter(pub('packages/char.pixel-bot/manifest.json'), { sheetSize: [256, 96] }).ok).toBe(true);
    const bad = validateCharacter(pub('packages/char.broken-script/manifest.json'));
    expect(bad.ok).toBe(false);
    expect(bad.errors.join('\n')).toMatch(/경로 탈출/);
    expect(bad.errors.join('\n')).toMatch(/hook\.js/);
    expect(validateOffice(officeManifest, layout, 3).errors).toEqual([]);
  });
});

describe('시각 상태 디렉터(5.3)', () => {
  it('회의 중에는 회의실 좌석과 발언 텍스트, 기록자는 기록석', () => {
    const store = new EventStore(ids);
    const upto = s15.events.findIndex((e) => e.type === 'meeting.utterance');
    for (const e of s15.events.slice(0, upto)) store.append(e, { dueMs: 0, processedVirtualMs: 0, wallLagMs: 0 });
    const t = computeTargets(store.state, company, layout, officeManifest.stateMapping, Date.parse(s15.events[upto].ts));
    const by = Object.fromEntries(t.map((x) => [x.employeeId, x]));
    expect(by.emp_gpt).toMatchObject({ motion: 'meeting.speak', area: 'meeting', node: 'meet-1' });
    expect(by.emp_gpt.statusText).toContain('회의 발언 중');
    expect(by.emp_claude).toMatchObject({ motion: 'meeting.listen', node: 'meet-3' });
    expect(by.emp_gemini).toMatchObject({ node: 'meet-5' });
  });
});

/**
 * B-2 가짜 이벤트 재생기 (개발 도구로만 남긴다 — 11.3).
 *
 * 시나리오의 이벤트를 ts 순서대로 EventStore에 넣는다. 재생 시계는 렌더 루프(requestAnimationFrame,
 * PixiJS ticker)와 무관한 자체 타이머로 진행하므로, 애니메이션을 끄거나 창이 렌더링을 멈춰도
 * 이벤트 처리 시점은 같다(R-24, AC-G2).
 */
import type { AnyEvent, ScenarioFile } from '../schema/events';
import type { EventStore } from './store';

export interface WallClock {
  now(): number;
}
export interface Scheduler {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export type ReplayStatus = 'paused' | 'playing' | 'ended';

export interface ReplayClockInfo {
  status: ReplayStatus;
  virtualMs: number;
  durationMs: number;
  speed: number;
  startIso: string;
  cursor: number;
  total: number;
}

const defaultClock: WallClock = { now: () => performance.now() };
const defaultScheduler: Scheduler = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

/** 마지막 이벤트 뒤 여유 시간 */
const TAIL_MS = 3000;

export class Replayer {
  readonly startMs: number;
  readonly startIso: string;
  readonly durationMs: number;
  private items: { due: number; ev: AnyEvent }[];
  private cursor = 0;
  private vt = 0;
  private lastWall = 0;
  private speed: number;
  private status: ReplayStatus = 'paused';
  private handle: unknown = null;
  private listeners = new Set<(c: ReplayClockInfo) => void>();

  constructor(
    private store: EventStore,
    scenario: ScenarioFile,
    private opts: { clock?: WallClock; scheduler?: Scheduler; tickMs?: number; speed?: number } = {},
  ) {
    const evs = scenario.events.map((ev, i) => ({ ev, t: Date.parse(ev.ts), i }));
    if (evs.some((x) => Number.isNaN(x.t))) throw new Error('시나리오에 해석할 수 없는 ts가 있음');
    // ts 순 정렬(같은 ts는 파일 순서 유지)
    evs.sort((a, b) => a.t - b.t || a.i - b.i);
    this.startMs = evs[0]?.t ?? 0;
    this.startIso = evs[0]?.ev.ts ?? new Date().toISOString();
    this.items = evs.map((x) => ({ due: x.t - this.startMs, ev: x.ev }));
    this.durationMs = (this.items.at(-1)?.due ?? 0) + TAIL_MS;
    this.speed = opts.speed ?? 30;
    this.handle = this.sched.setInterval(() => this.tick(), opts.tickMs ?? 20);
  }

  private get clock(): WallClock {
    return this.opts.clock ?? defaultClock;
  }
  private get sched(): Scheduler {
    return this.opts.scheduler ?? defaultScheduler;
  }

  dispose(): void {
    this.sched.clearInterval(this.handle);
    this.listeners.clear();
  }

  info(): ReplayClockInfo {
    return {
      status: this.status,
      virtualMs: this.vt,
      durationMs: this.durationMs,
      speed: this.speed,
      startIso: this.startIso,
      cursor: this.cursor,
      total: this.items.length,
    };
  }

  subscribe(fn: (c: ReplayClockInfo) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  play(): void {
    if (this.status === 'ended') this.restart();
    this.status = 'playing';
    this.lastWall = this.clock.now();
    this.notify();
  }

  pause(): void {
    if (this.status === 'playing') {
      this.tick();
      this.status = 'paused';
      this.notify();
    }
  }

  setSpeed(speed: number): void {
    this.tick();
    this.speed = speed;
    this.notify();
  }

  restart(): void {
    this.store.reset();
    this.cursor = 0;
    this.vt = 0;
    this.status = 'paused';
    this.notify();
  }

  /** 다음 이벤트 시각으로 즉시 이동해 그 시각의 이벤트를 모두 처리 */
  stepNext(): void {
    const next = this.items[this.cursor];
    if (!next) return;
    this.vt = Math.max(this.vt, next.due);
    this.lastWall = this.clock.now();
    this.flush(this.lastWall, this.vt, this.vt);
    this.notify();
  }

  /** 재생 타이머 한 번. 테스트에서는 직접 호출할 수 있다. */
  tick(): void {
    if (this.status !== 'playing') return;
    const now = this.clock.now();
    const prevVt = this.vt;
    this.vt = Math.min(this.durationMs, this.vt + (now - this.lastWall) * this.speed);
    this.lastWall = now;
    this.flush(now, prevVt, this.vt);
    if (this.vt >= this.durationMs && this.cursor >= this.items.length) this.status = 'ended';
    this.notify();
  }

  private flush(now: number, prevVt: number, vt: number): void {
    const span = vt - prevVt;
    while (this.cursor < this.items.length && this.items[this.cursor].due <= vt) {
      const { due, ev } = this.items[this.cursor++];
      // 예정 시각에 해당하는 벽시계 시점을 보간해 처리 지연을 기록
      const dueWall = span > 0 ? now - ((vt - Math.max(due, prevVt)) / this.speed) : now;
      this.store.append(ev, { dueMs: due, processedVirtualMs: vt, wallLagMs: Math.max(0, now - dueWall) });
    }
  }

  private notify(): void {
    const info = this.info();
    for (const fn of this.listeners) {
      try {
        fn(info);
      } catch (err) {
        console.error('[replayer] 구독자 오류(무시):', err);
      }
    }
  }
}

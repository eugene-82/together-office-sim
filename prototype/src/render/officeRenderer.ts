/**
 * 사무실 렌더러(PixiJS). 시각 상태 디렉터의 최신 목표만 받아 그린다.
 * 작업 상태·재생기에 아무것도 되돌려 보내지 않으며, 렌더 루프를 멈춰도 이벤트 처리는 계속된다(R-24).
 */
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { CompanyConfig, OfficeLayout } from '../schema/packages';
import type { LoadedCharacter, LoadedOffice } from '../theme/loader';
import type { VisualTarget } from '../visual/director';
import { CharacterView } from './characterView';

type Pt = [number, number];

interface Actor {
  id: string;
  name: string;
  view: CharacterView;
  root: Container;
  bubble: Container;
  bubbleBg: Graphics;
  nameText: Text;
  statusText: Text;
  badgeText: Text;
  pos: Pt;
  path: Pt[];
  node: string | null;
  target: VisualTarget | null;
  lastBubble: string;
}

function hexOr(palette: Record<string, string>, key: string, d: string): string {
  return palette[key] ?? (key.startsWith('#') ? key : d);
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export class OfficeRenderer {
  private app = new Application();
  private world = new Container();
  private sortLayer = new Container();
  private labelLayer = new Container();
  private actors = new Map<string, Actor>();
  private layout: OfficeLayout;
  private colors: Record<string, string>;
  private reducedMotion = false;
  private running = true;
  private initDone: Promise<void>;
  private destroyed = false;
  private resizeObs: ResizeObserver | null = null;
  private onVisibility = () => this.applyRunState();
  private font: string;

  constructor(
    private host: HTMLElement,
    office: LoadedOffice,
    private company: CompanyConfig,
  ) {
    this.layout = office.layout;
    this.colors = office.palette.office;
    this.font = office.manifest.fonts?.ui ?? 'sans-serif';
    this.initDone = this.init();
  }

  ready(): Promise<void> {
    return this.initDone;
  }

  private async init(): Promise<void> {
    await this.app.init({
      background: hexOr(this.colors, 'outside', '#d9d3c4'),
      antialias: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
      resizeTo: this.host,
    });
    if (this.destroyed) {
      this.app.destroy({ removeView: true });
      return;
    }
    this.app.canvas.setAttribute('aria-hidden', 'true');
    this.host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.buildStatic();
    this.sortLayer.sortableChildren = true;
    this.world.addChild(this.sortLayer, this.labelLayer);
    this.buildFurniture();
    for (const e of this.company.employees) this.addActor(e.id, e.display_name, e.desk_id);
    // Pixi ticker는 프레임당 경과 시간을 100ms로 자르므로, 프레임이 드물어도 이동 속도가 유지되게 실제 경과 시간을 쓴다
    let last = performance.now();
    this.app.ticker.add(() => {
      const now = performance.now();
      this.update(Math.min(1000, now - last));
      last = now;
    });
    this.resizeObs = new ResizeObserver(() => this.fit());
    this.resizeObs.observe(this.host);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.fit();
    this.applyRunState();
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.initDone.then(() => {
      try {
        this.app.destroy({ removeView: true }, { children: true });
      } catch {
        /* 이미 해제됨 */
      }
    });
  }

  private fit(): void {
    // resizeTo는 창 크기 변화만 따라가므로, 요소 크기 변화(숨김→표시 등)는 여기서 반영
    if (this.host.clientWidth && this.host.clientHeight) this.app.resize();
    const [lw, lh] = this.layout.size;
    const w = this.host.clientWidth || lw;
    const h = this.host.clientHeight || lh;
    const s = Math.min(w / lw, h / lh);
    this.world.scale.set(s);
    this.world.position.set((w - lw * s) / 2, (h - lh * s) / 2);
    if (!this.running) this.app.render();
  }

  private c(key: string, d = '#999999'): string {
    return hexOr(this.colors, key, d);
  }

  private text(s: string, size: number, color: string, weight: 'normal' | 'bold' = 'normal'): Text {
    return new Text({
      text: s,
      style: new TextStyle({ fontFamily: this.font, fontSize: size, fill: color, fontWeight: weight }),
      resolution: 2,
    });
  }

  private buildStatic(): void {
    const g = new Graphics();
    const wall = this.c('wall', '#6b5f50');
    for (const r of this.layout.rooms) {
      const [x, y, w, h] = r.rect;
      g.rect(x - 4, y - 4, w + 8, h + 8).fill(wall);
      g.rect(x, y, w, h).fill(this.c(r.floor, '#eeeeee'));
    }
    for (const d of this.layout.doors) {
      const [x, y, w, h] = d.rect;
      g.rect(x, y, w, h).fill(this.c('door', '#c9b99a'));
    }
    this.world.addChild(g);
    for (const r of this.layout.rooms) {
      const t = this.text(r.name, 13, this.c('roomLabel', '#7a6e5d'), 'bold');
      t.position.set(r.rect[0] + 10, r.rect[1] + r.rect[3] - 22);
      this.world.addChild(t);
    }
  }

  private buildFurniture(): void {
    const floorG = new Graphics();
    this.world.addChildAt(floorG, 2);
    for (const f of this.layout.furniture) {
      if (f.kind === 'text') {
        const t = this.text(f.text, f.size ?? 11, this.c(f.color, '#555555'));
        t.anchor.set(0.5, 0.5);
        t.position.set(f.at[0], f.at[1]);
        t.zIndex = 10000;
        this.sortLayer.addChild(t);
        continue;
      }
      const target = f.z === 'floor' ? floorG : new Graphics();
      if (f.kind === 'rect') {
        const [x, y, w, h] = f.rect;
        target.roundRect(x, y, w, h, f.radius ?? 0).fill(this.c(f.color));
        if (f.stroke) target.stroke({ width: 1, color: this.c(f.stroke) });
        if (target !== floorG) target.zIndex = y + h;
      } else if (f.kind === 'circle') {
        target.circle(f.center[0], f.center[1], f.r).fill(this.c(f.color));
        if (f.stroke) target.stroke({ width: 1, color: this.c(f.stroke) });
        if (target !== floorG) target.zIndex = f.center[1] + f.r;
      }
      if (target !== floorG) this.sortLayer.addChild(target);
    }
    // 자리 명패: 직원 이름은 회사 설정에서(패키지는 이름을 모름)
    for (const e of this.company.employees) {
      const d = this.layout.desks.find((x) => x.id === e.desk_id);
      if (!d) continue;
      const t = this.text(`${e.display_name}의 자리`, 11, this.c('nameplate', '#5b4f40'));
      t.anchor.set(0.5, 0);
      t.position.set(d.nameplate[0], d.nameplate[1]);
      this.world.addChildAt(t, 3);
    }
  }

  private addActor(id: string, name: string, deskId: string): void {
    const desk = this.layout.desks.find((d) => d.id === deskId) ?? this.layout.desks[0];
    const pos = [...this.layout.nodes[desk.seat]] as Pt;
    const view = new CharacterView();
    const root = new Container();
    root.addChild(view);
    root.position.set(pos[0], pos[1]);
    root.zIndex = pos[1];
    this.sortLayer.addChild(root);

    const bubble = new Container();
    const bubbleBg = new Graphics();
    const nameText = this.text(name, 12, this.c('bubbleText', '#222'), 'bold');
    const statusText = this.text('', 11, this.c('bubbleText', '#222'));
    const badgeText = this.text('', 16, '#000000');
    bubble.addChild(bubbleBg, nameText, statusText);
    badgeText.anchor.set(0.5, 1);
    this.labelLayer.addChild(bubble, badgeText);
    this.actors.set(id, { id, name, view, root, bubble, bubbleBg, nameText, statusText, badgeText, pos, path: [], node: desk.seat, target: null, lastBubble: '' });
  }

  async setCharacter(employeeId: string, c: LoadedCharacter): Promise<void> {
    await this.initDone;
    if (this.destroyed) return;
    const a = this.actors.get(employeeId);
    if (!a) return;
    await a.view.setCharacter(c);
    if (this.destroyed) return;
    this.layoutBubble(a, true);
    if (!this.running) this.app.render();
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
    if (on) for (const a of this.actors.values()) this.snap(a);
  }

  /** 애니메이션 끄기 = 렌더 루프 정지(9.5). 다시 켜면 최신 목표 위치로 바로 놓는다. */
  setRunning(on: boolean): void {
    this.running = on;
    if (on) for (const a of this.actors.values()) this.snap(a);
    this.initDone.then(() => this.applyRunState());
  }

  isTickerRunning(): boolean {
    return this.app.ticker?.started ?? false;
  }

  private applyRunState(): void {
    if (this.destroyed || !this.app.ticker) return;
    const shouldRun = this.running && document.visibilityState !== 'hidden';
    if (shouldRun && !this.app.ticker.started) {
      for (const a of this.actors.values()) this.snap(a);
      this.app.ticker.start();
    }
    if (!shouldRun && this.app.ticker.started) this.app.ticker.stop();
  }

  /** 디렉터의 최신 목표. 큐 없이 덮어쓴다(9.5). */
  setTargets(targets: VisualTarget[]): void {
    if (this.destroyed) return;
    for (const t of targets) {
      const a = this.actors.get(t.employeeId);
      if (!a) continue;
      const prevNode = a.target?.node;
      a.target = t;
      if (t.node !== prevNode) this.route(a, t.node);
    }
  }

  private snap(a: Actor): void {
    if (!a.target) return;
    const p = this.layout.nodes[a.target.node];
    if (!p) return;
    a.pos = [p[0], p[1]];
    a.path = [];
    a.node = a.target.node;
  }

  private route(a: Actor, dest: string): void {
    const destPt = this.layout.nodes[dest];
    if (!destPt) return;
    // 현재 위치에서 가장 가까운 노드부터 최단 경로(이동 중이면 경로를 바꾼다)
    const start = this.nearestNode(a.pos);
    const nodes = this.shortestPath(start, dest);
    a.path = (nodes ?? [dest]).map((n) => [...this.layout.nodes[n]] as Pt);
    a.node = null;
    // 모션 감소 또는 walk 모션이 없어 순간 이동이 지정되면 즉시 이동
    const walk = a.view.setMotion('walk');
    if (this.reducedMotion || walk?.teleport) {
      a.pos = [destPt[0], destPt[1]];
      a.path = [];
      a.node = dest;
    }
  }

  private nearestNode(p: Pt): string {
    let best = '';
    let bd = Infinity;
    for (const [k, v] of Object.entries(this.layout.nodes)) {
      const d = Math.hypot(v[0] - p[0], v[1] - p[1]);
      if (d < bd) (bd = d), (best = k);
    }
    return best;
  }

  private shortestPath(from: string, to: string): string[] | null {
    const adj = new Map<string, string[]>();
    for (const [a, b] of this.layout.edges) {
      adj.set(a, [...(adj.get(a) ?? []), b]);
      adj.set(b, [...(adj.get(b) ?? []), a]);
    }
    const dist = new Map<string, number>([[from, 0]]);
    const prev = new Map<string, string>();
    const todo = new Set(Object.keys(this.layout.nodes));
    while (todo.size) {
      let u = '';
      let ud = Infinity;
      for (const n of todo) {
        const d = dist.get(n) ?? Infinity;
        if (d < ud) (ud = d), (u = n);
      }
      if (!u || ud === Infinity) break;
      todo.delete(u);
      if (u === to) break;
      for (const v of adj.get(u) ?? []) {
        const [x1, y1] = this.layout.nodes[u];
        const [x2, y2] = this.layout.nodes[v];
        const nd = ud + Math.hypot(x2 - x1, y2 - y1);
        if (nd < (dist.get(v) ?? Infinity)) dist.set(v, nd), prev.set(v, u);
      }
    }
    if (!dist.has(to)) return null;
    const out = [to];
    while (out[0] !== from) out.unshift(prev.get(out[0])!);
    return out;
  }

  private update(dtMs: number): void {
    const speed = this.layout.walkSpeed ?? 160;
    for (const a of this.actors.values()) {
      const t = a.target;
      let moving = false;
      if (a.path.length) {
        moving = true;
        let budget = (speed * dtMs) / 1000;
        while (budget > 0 && a.path.length) {
          const [tx, ty] = a.path[0];
          const dx = tx - a.pos[0];
          const dy = ty - a.pos[1];
          const d = Math.hypot(dx, dy);
          if (Math.abs(dy) > 0.5 || Math.abs(dx) > 0.5) a.view.setDirection(dy < -Math.abs(dx) * 0.5 ? 'up' : 'down');
          if (d <= budget) {
            a.pos = [tx, ty];
            a.path.shift();
            budget -= d;
          } else {
            a.pos = [a.pos[0] + (dx / d) * budget, a.pos[1] + (dy / d) * budget];
            budget = 0;
          }
        }
        if (!a.path.length) {
          a.node = t?.node ?? null;
          a.view.setDirection('down');
          moving = false;
        }
      }
      const resolved = a.view.setMotion(moving ? 'walk' : (t?.motion ?? 'idle'));
      a.view.tick(dtMs, this.reducedMotion);
      a.root.position.set(a.pos[0], a.pos[1]);
      a.root.zIndex = a.pos[1];
      // 9.4: 휴식/오프라인 대체 시 반투명, 연결 안 됨도 반투명
      const off = t && (t.tone === 'off');
      a.root.alpha = resolved?.alpha ?? (off ? 0.6 : 1);
      // 배지: 테마 매핑 배지 우선, 없으면 엔진 대체 배지
      const badge = t?.badge ?? resolved?.badge ?? '';
      if (a.badgeText.text !== badge) a.badgeText.text = badge;
      a.badgeText.position.set(a.pos[0] + 16, a.pos[1] - 58);
      this.layoutBubble(a, false, moving);
    }
  }

  private layoutBubble(a: Actor, force: boolean, moving = false): void {
    const t = a.target;
    const area = moving ? 'walk' : (t?.area ?? 'desk');
    const maxChars = area === 'meeting' ? 9 : area === 'lounge' ? 12 : 19;
    const status = truncate(t?.statusText ?? '', maxChars);
    const name = moving ? `${a.name} · 이동 중` : a.name;
    const key = `${name}|${status}|${area}`;
    if (force || key !== a.lastBubble) {
      a.lastBubble = key;
      a.nameText.text = name;
      a.statusText.text = status;
      const w = Math.max(a.nameText.width, a.statusText.width) + 14;
      const h = 34;
      a.bubbleBg.clear();
      a.bubbleBg.roundRect(-w / 2, -h, w, h, 7).fill({ color: this.c('bubble', '#ffffff'), alpha: 0.94 }).stroke({ width: 1, color: this.c('bubbleBorder', '#ccc') });
      a.bubbleBg.poly([-5, 0, 5, 0, 0, 6]).fill({ color: this.c('bubble', '#ffffff'), alpha: 0.94 });
      a.nameText.position.set(-w / 2 + 7, -h + 3);
      a.statusText.position.set(-w / 2 + 7, -h + 18);
    }
    a.bubble.position.set(a.pos[0], a.pos[1] - 70);
  }

  /** 테스트·진단용: 직원별 현재 화면 위치와 모션 */
  debugSnapshot(): Record<string, { pos: Pt; motion: string | undefined; resolved: string | undefined; source: string | undefined; walking: boolean }> {
    const out: ReturnType<OfficeRenderer['debugSnapshot']> = {};
    for (const a of this.actors.values())
      out[a.id] = { pos: a.pos, motion: a.view.resolved?.requested, resolved: a.view.resolved?.key, source: a.view.resolved?.source, walking: a.path.length > 0 };
    return out;
  }
}

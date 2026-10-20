/**
 * 캐릭터 한 명의 그림. 패키지 manifest만 보고 그린다(스프라이트 시트 또는 임시 도형).
 */
import { Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import type { CharacterManifest, Pose, ShapeSpec } from '../schema/packages';
import type { LoadedCharacter } from '../theme/loader';
import { framesFor, resolveMotion, type ResolvedMotion } from '../visual/motion';

const sheetCache = new Map<string, Promise<Texture>>();

function loadSheet(url: string): Promise<Texture> {
  let p = sheetCache.get(url);
  if (!p) {
    p = new Promise<Texture>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const t = Texture.from(img);
        t.source.scaleMode = 'nearest';
        resolve(t);
      };
      img.onerror = () => reject(new Error(`스프라이트 시트 로드 실패: ${url}`));
      img.src = url;
    });
    sheetCache.set(url, p);
  }
  return p;
}

const col = (c: string | undefined, d = '#000000') => c ?? d;

export function drawShapePose(g: Graphics, s: ShapeSpec, pose: Pose): void {
  const b = pose.bob ?? 0;
  const outline = { width: 1.5, color: col(s.outline, '#222222') };
  g.clear();
  // 그림자
  g.ellipse(0, 0, 15, 4).fill({ color: 0x000000, alpha: 0.16 });
  // 다리
  const lUp = pose.legs === 'stepL' ? 3 : 0;
  const rUp = pose.legs === 'stepR' ? 3 : 0;
  g.roundRect(-9, -15 - lUp, 7, 15 - 1, 2).fill(s.legs);
  g.roundRect(2, -15 - rUp, 7, 15 - 1, 2).fill(s.legs);
  g.roundRect(-10, -3 - lUp, 9, 4, 2).fill(col(s.outline, '#222'));
  g.roundRect(1, -3 - rUp, 9, 4, 2).fill(col(s.outline, '#222'));
  // 몸통
  g.roundRect(-13, -37 + b, 26, 25, 8).fill(s.body).stroke(outline);
  g.roundRect(-5, -37 + b, 10, 6, 3).fill(s.accent);
  // 팔
  const sh: [number, number][] = [[-12, -33 + b], [12, -33 + b]];
  let hands: [number, number][] = [[-16, -18 + b], [16, -18 + b]];
  switch (pose.arms) {
    case 'type': hands = [[-7, -21 + b], [7, -22 + b]]; break;
    case 'up': hands = [[-16, -18 + b], [18, -47 + b]]; break;
    case 'wave': hands = [[-16, -18 + b], [21, -42 + b]]; break;
    case 'cross': hands = [[5, -25 + b], [-5, -25 + b]]; break;
    case 'hold': hands = [[-6, -24 + b], [7, -24 + b]]; break;
  }
  for (let i = 0; i < 2; i++) {
    g.moveTo(sh[i][0], sh[i][1]).lineTo(hands[i][0], hands[i][1]).stroke({ width: 5.5, color: s.body, cap: 'round' });
  }
  if (pose.arms === 'hold') g.roundRect(-8, -33 + b, 16, 12, 1).fill('#ffffff').stroke({ width: 1, color: '#9ca3af' });
  for (const [x, y] of hands) g.circle(x, y, 2.8).fill(s.skin);
  // 머리
  const hy = -48 + b;
  g.circle(0, hy, 12).fill(s.skin).stroke(outline);
  // 머리카락
  const hair = s.hair;
  if (s.hairStyle !== 'none') {
    g.moveTo(-12.6, hy - 1).arc(0, hy - 1, 12.6, Math.PI, 2 * Math.PI).closePath().fill(hair);
    if (s.hairStyle === 'long') {
      g.roundRect(-13.5, hy - 2, 5, 16, 2).fill(hair);
      g.roundRect(8.5, hy - 2, 5, 16, 2).fill(hair);
    } else if (s.hairStyle === 'bun') {
      g.circle(0, hy - 14, 5.5).fill(hair);
    } else if (s.hairStyle === 'spiky') {
      g.poly([-12, hy - 4, -8, hy - 17, -3, hy - 7, 1, hy - 18, 5, hy - 7, 9, hy - 16, 12, hy - 4]).fill(hair);
    }
  }
  // 눈
  const ey = hy + 2 + (pose.eyes === 'look' ? 1.2 : 0);
  const dark = '#2a2a2a';
  if (pose.eyes === 'closed') {
    g.moveTo(-6.5, ey).lineTo(-2.5, ey).stroke({ width: 1.4, color: dark });
    g.moveTo(2.5, ey).lineTo(6.5, ey).stroke({ width: 1.4, color: dark });
  } else if (pose.eyes === 'half') {
    g.roundRect(-6.3, ey - 0.6, 3.8, 1.8, 1).fill(dark);
    g.roundRect(2.5, ey - 0.6, 3.8, 1.8, 1).fill(dark);
  } else {
    g.circle(-4.5, ey, 1.9).fill(dark);
    g.circle(4.5, ey, 1.9).fill(dark);
  }
  // 입
  const my = hy + 7;
  if (pose.mouth === 'open') g.ellipse(0, my, 2.6, 2).fill('#7f1d1d');
  else if (pose.mouth === 'smile') g.moveTo(-3, my - 1).quadraticCurveTo(0, my + 2.2, 3, my - 1).stroke({ width: 1.3, color: dark });
  else g.moveTo(-2.4, my).lineTo(2.4, my).stroke({ width: 1.2, color: dark });
  // 소품
  const ac = col(s.accessoryColor, '#333333');
  switch (s.accessory) {
    case 'headset':
      g.moveTo(-13.5, hy).arc(0, hy, 13.5, Math.PI, 2 * Math.PI).stroke({ width: 2.4, color: ac });
      g.roundRect(-16, hy - 3, 4.5, 8, 2).fill(ac);
      g.roundRect(11.5, hy - 3, 4.5, 8, 2).fill(ac);
      g.moveTo(-13.5, hy + 4).lineTo(-6, hy + 8).stroke({ width: 1.6, color: ac });
      break;
    case 'glasses':
      g.circle(-4.5, ey, 3.4).stroke({ width: 1.3, color: ac });
      g.circle(4.5, ey, 3.4).stroke({ width: 1.3, color: ac });
      g.moveTo(-1.1, ey).lineTo(1.1, ey).stroke({ width: 1.3, color: ac });
      break;
    case 'beret':
      g.ellipse(2, hy - 10, 13, 5).fill(ac);
      g.circle(2, hy - 15, 1.6).fill(ac);
      break;
    case 'antenna':
      g.moveTo(0, hy - 12).lineTo(0, hy - 20).stroke({ width: 1.5, color: ac });
      g.circle(0, hy - 21, 2.5).fill(ac);
      break;
    case 'bow':
      g.poly([6, hy - 9, 13, hy - 13, 13, hy - 5]).fill(ac);
      g.poly([6, hy - 9, -1, hy - 13, -1, hy - 5]).fill(ac);
      break;
  }
}

export class CharacterView extends Container {
  private gfx = new Graphics();
  private sprite: Sprite | null = null;
  private frames: Texture[] = [];
  private loaded: LoadedCharacter | null = null;
  private builtinGfxManifest: CharacterManifest | null = null;
  resolved: ResolvedMotion | null = null;
  private frameIdx = 0;
  private acc = 0;
  private lastDrawn = '';
  private dir = 'down';

  constructor() {
    super();
    this.addChild(this.gfx);
  }

  async setCharacter(c: LoadedCharacter): Promise<void> {
    if (this.destroyed) return;
    this.loaded = c;
    this.lastDrawn = '';
    this.frames = [];
    if (this.sprite) {
      this.sprite.destroy();
      this.sprite = null;
    }
    const m = c.manifest;
    if (m.spritesheet && c.sheetUrl && m.frameSize) {
      const base = await loadSheet(c.sheetUrl);
      if (this.destroyed || this.loaded !== c) return; // 그 사이 교체/해제됨
      const [fw, fh] = m.frameSize;
      const cols = Math.floor(base.width / fw);
      const rows = Math.floor(base.height / fh);
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < cols; k++) this.frames.push(new Texture({ source: base.source, frame: new Rectangle(k * fw, r * fh, fw, fh) }));
      this.sprite = new Sprite(this.frames[0]);
      this.sprite.anchor.set(0.5, 1);
      this.sprite.scale.set(m.scale ?? 1);
      this.addChild(this.sprite);
    }
    if (this.resolved) this.setMotion(this.resolved.requested, true);
  }

  /** 요청 모션을 9.4 규칙으로 해석해 적용 */
  setMotion(requested: string, force = false): ResolvedMotion | null {
    if (!this.loaded) return null;
    if (!force && this.resolved?.requested === requested) return this.resolved;
    this.resolved = resolveMotion(this.loaded.manifest, requested);
    this.frameIdx = 0;
    this.acc = 0;
    this.lastDrawn = '';
    this.builtinGfxManifest = this.resolved.source === 'builtin' ? this.resolved.character : null;
    return this.resolved;
  }

  setDirection(dir: string): void {
    this.dir = dir;
  }

  /** dtMs만큼 프레임 진행. reducedMotion이면 첫 프레임 고정(9.5). */
  tick(dtMs: number, reducedMotion: boolean): void {
    const r = this.resolved;
    if (!r || !this.loaded) return;
    const frames = framesFor(r.def, this.dir);
    if (reducedMotion) {
      this.frameIdx = 0;
    } else {
      this.acc += dtMs;
      const step = 1000 / Math.max(0.1, r.def.fps);
      while (this.acc >= step) {
        this.acc -= step;
        if (this.frameIdx < frames.length - 1) this.frameIdx++;
        else if (r.def.loop) this.frameIdx = 0;
      }
    }
    const frame = frames[Math.min(this.frameIdx, frames.length - 1)] ?? 0;
    this.draw(frame);
  }

  private draw(frame: number): void {
    const usingBuiltin = !!this.builtinGfxManifest;
    const m = usingBuiltin ? this.builtinGfxManifest! : this.loaded!.manifest;
    const key = `${m.id}:${frame}`;
    if (key === this.lastDrawn) return;
    this.lastDrawn = key;
    if (!usingBuiltin && this.sprite && this.frames.length) {
      this.gfx.visible = false;
      this.sprite.visible = true;
      this.sprite.texture = this.frames[frame] ?? this.frames[0];
      return;
    }
    if (this.sprite) this.sprite.visible = false;
    this.gfx.visible = true;
    if (m.shapes && m.poses) {
      const pose = m.poses[frame] ?? m.poses[0];
      drawShapePose(this.gfx, m.shapes, pose);
      this.gfx.rotation = pose.tilt ?? 0;
    }
  }
}

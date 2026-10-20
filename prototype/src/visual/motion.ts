/**
 * 9.4 모션 대체 규칙.
 *  1. 캐릭터 패키지의 해당 키
 *  2. 캐릭터 패키지의 fallbacks 지정
 *  3. 엔진 기본 대체 체인
 *  4. 내장 기본 캐릭터(항상 존재, 모든 모션 보유)
 * 누락돼도 상태 텍스트·배지는 항상 표시되므로 정보 손실이 없다.
 */
import type { CharacterManifest, MotionDef } from '../schema/packages';
import { BUILTIN_CHARACTER } from '../theme/builtin';

export const MOTION_KEYS = ['idle', 'work.desk', 'walk', 'meeting.speak', 'meeting.listen', 'review', 'blocked', 'done', 'rest', 'offline'] as const;

/** 엔진 기본 대체 체인 (요청 키 → 순서대로 시도할 키) */
export const ENGINE_CHAIN: Record<string, string[]> = {
  'meeting.speak': ['meeting.listen', 'meeting', 'idle'],
  'meeting.listen': ['meeting', 'idle'],
  meeting: ['idle'],
  review: ['work.desk', 'idle'],
  'work.desk': ['idle'],
  blocked: ['idle'],
  offline: ['rest', 'idle'],
  rest: ['offline', 'idle'],
  walk: ['idle'],
  done: ['idle'],
};

/** 엔진 대체 시 덧붙는 표현 (9.4-3 괄호 안) */
const ENGINE_EFFECT: Record<string, { badge?: string; alpha?: number; teleport?: boolean }> = {
  blocked: { badge: '❗' },
  offline: { alpha: 0.5 },
  rest: { alpha: 0.5 },
  walk: { teleport: true },
  done: { badge: '✔' },
};

export interface ResolvedMotion {
  requested: string;
  key: string;
  def: MotionDef;
  /** 실제로 프레임을 가져올 캐릭터(내장 대체 시 BUILTIN) */
  character: CharacterManifest;
  source: 'package' | 'package-fallback' | 'engine-chain' | 'builtin';
  chain: string[];
  badge?: string;
  alpha?: number;
  teleport?: boolean;
}

export function resolveMotion(pkg: CharacterManifest, requested: string): ResolvedMotion {
  const has = (k: string) => !!pkg.motions?.[k];
  const chain: string[] = [requested];
  if (has(requested)) return { requested, key: requested, def: pkg.motions[requested], character: pkg, source: 'package', chain };

  // 2. 패키지 fallbacks (순환 방지)
  let k = requested;
  const seen = new Set([k]);
  while (pkg.fallbacks?.[k] && !seen.has(pkg.fallbacks[k])) {
    k = pkg.fallbacks[k];
    seen.add(k);
    chain.push(k);
    if (has(k)) return { requested, key: k, def: pkg.motions[k], character: pkg, source: 'package-fallback', chain, ...ENGINE_EFFECT[requested] };
  }

  // 3. 엔진 기본 체인
  for (const alt of ENGINE_CHAIN[requested] ?? ['idle']) {
    chain.push(alt);
    if (has(alt)) return { requested, key: alt, def: pkg.motions[alt], character: pkg, source: 'engine-chain', chain, ...ENGINE_EFFECT[requested] };
  }

  // 4. 내장 기본 캐릭터
  const b = BUILTIN_CHARACTER;
  const bk = b.motions[requested] ? requested : 'idle';
  chain.push(`builtin:${bk}`);
  return { requested, key: bk, def: b.motions[bk], character: b, source: 'builtin', chain };
}

/** 방향에 맞는 프레임 목록 */
export function framesFor(def: MotionDef, dir: string): number[] {
  if (Array.isArray(def.frames)) return def.frames;
  return def.frames[dir] ?? def.frames.down ?? Object.values(def.frames)[0] ?? [0];
}

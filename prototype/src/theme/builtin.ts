/**
 * 내장 기본 캐릭터·테마 — 항상 존재하며 모든 모션을 가진다(9.4 단계 4, 9.6 안전 모드).
 */
import type { CharacterManifest, Pose } from '../schema/packages';

const poses: Pose[] = [
  { arms: 'down', eyes: 'open', mouth: 'closed' }, // 0 idle
  { arms: 'down', eyes: 'closed', mouth: 'closed' }, // 1 blink
  { arms: 'type', eyes: 'look' }, // 2 work
  { arms: 'type', eyes: 'look', bob: -1 }, // 3
  { legs: 'stepL', bob: -2 }, // 4 walk
  { legs: 'stand' }, // 5
  { legs: 'stepR', bob: -2 }, // 6
  { arms: 'wave', mouth: 'open' }, // 7 speak
  { arms: 'down', mouth: 'smile' }, // 8
  { arms: 'cross', eyes: 'half' }, // 9 listen
  { arms: 'hold', eyes: 'look' }, // 10 review
  { arms: 'down', mouth: 'flat', eyes: 'half', tilt: -0.06 }, // 11 blocked
  { arms: 'up', mouth: 'smile', bob: -3 }, // 12 done
  { arms: 'down', eyes: 'closed', bob: 1, mouth: 'flat' }, // 13 rest
];

export const BUILTIN_CHARACTER: CharacterManifest = {
  schema: 'together.character/1',
  id: 'char.builtin-default',
  version: '1.0.0',
  engine: '>=1.0 <2.0',
  name: '내장 기본 캐릭터',
  shapes: {
    size: [40, 60],
    skin: '#e8d5c0',
    hair: '#57534e',
    hairStyle: 'short',
    body: '#a8a29e',
    accent: '#f5f5f4',
    legs: '#57534e',
    accessory: 'none',
    outline: '#3f3a36',
  },
  poses,
  directions: ['down'],
  motions: {
    idle: { frames: [0, 0, 0, 1], fps: 2, loop: true },
    'work.desk': { frames: [2, 3], fps: 6, loop: true },
    walk: { frames: [4, 5, 6, 5], fps: 8, loop: true },
    'meeting.speak': { frames: [7, 8], fps: 3, loop: true },
    'meeting.listen': { frames: [9], fps: 1, loop: true },
    review: { frames: [10], fps: 1, loop: true },
    blocked: { frames: [11], fps: 1, loop: true },
    done: { frames: [12, 0], fps: 2, loop: false },
    rest: { frames: [13], fps: 1, loop: true },
    offline: { frames: [13], fps: 1, loop: true },
  },
  fallbacks: {},
};

// 예시 스프라이트 시트 생성기: public/packages/char.pixel-bot/sheet.png (32x48 프레임, 8열 x 2행).
// 외부 의존성 없이 PNG를 직접 쓴다. 이미지 기반 캐릭터 패키지도 같은 엔진으로 동작함을 보이기 위한 것.
// 일부 모션(청취·검토·차단·완료·휴식)은 일부러 그리지 않아 9.4 모션 대체 규칙이 적용된다.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FW = 32, FH = 48, COLS = 8, ROWS = 2;
const W = FW * COLS, H = FH * ROWS;
const buf = Buffer.alloc(W * H * 4);

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const C = {
  outline: hex('#1f2a44'), head: hex('#5b7db1'), body: hex('#7ea0d6'), screen: hex('#1e293b'),
  eye: hex('#5eead4'), bulbOn: hex('#facc15'), bulbOff: hex('#78716c'), panel: hex('#f59e0b'),
  joint: hex('#94a3b8'), leg: hex('#475569'), foot: hex('#1e293b'), vent: hex('#4a6a9c'),
};

function rect(f, x, y, w, h, col) {
  const ox = (f % COLS) * FW, oy = Math.floor(f / COLS) * FH;
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      if (xx < 0 || yy < 0 || xx >= FW || yy >= FH) continue;
      const i = ((oy + yy) * W + ox + xx) * 4;
      buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = col[3];
    }
}
function box(f, x, y, w, h, fill) {
  rect(f, x, y, w, h, C.outline);
  rect(f, x + 1, y + 1, w - 2, h - 2, fill);
}

function robot(f, o = {}) {
  const { bob = 0, bulb = true, arms = 'down', legs = 'stand', mouth = 'small', back = false, armPhase = 0 } = o;
  const b = bob;
  // 다리
  const lUp = legs === 'stepL' ? 2 : 0, rUp = legs === 'stepR' ? 2 : 0;
  box(f, 10, 37 - lUp + b, 6, 9, C.leg); rect(f, 10, 45 - lUp, 6, 3, C.foot);
  box(f, 17, 37 - rUp + b, 6, 9, C.leg); rect(f, 17, 45 - rUp, 6, 3, C.foot);
  // 몸통
  box(f, 7, 21 + b, 18, 17, C.body);
  if (!back) box(f, 12, 25 + b, 8, 6, C.panel); else { rect(f, 11, 26 + b, 10, 1, C.vent); rect(f, 11, 29 + b, 10, 1, C.vent); }
  // 팔
  if (arms === 'down') { box(f, 3, 22 + b, 5, 13, C.joint); box(f, 24, 22 + b, 5, 13, C.joint); }
  else if (arms === 'type') { box(f, 4, 25 + b + armPhase, 6, 7, C.joint); box(f, 22, 25 + b - armPhase, 6, 7, C.joint); }
  else if (arms === 'up') { box(f, 3, 22 + b, 5, 13, C.joint); box(f, 24, 12 + b, 5, 12, C.joint); }
  // 목·머리
  rect(f, 14, 19 + b, 4, 3, C.joint);
  box(f, 6, 5 + b, 20, 15, C.head);
  if (!back) {
    rect(f, 9, 8 + b, 14, 9, C.screen);
    rect(f, 11, 10 + b, 2, 3, C.eye); rect(f, 19, 10 + b, 2, 3, C.eye);
    if (mouth === 'small') rect(f, 14, 15 + b, 4, 1, C.eye);
    if (mouth === 'open') rect(f, 12, 14 + b, 8, 2, C.eye);
  } else {
    rect(f, 9, 9 + b, 14, 1, C.vent); rect(f, 9, 12 + b, 14, 1, C.vent);
  }
  // 안테나
  rect(f, 15, 1 + b, 2, 4, C.outline);
  rect(f, 14, 0 + b, 4, 2, bulb ? C.bulbOn : C.bulbOff);
}

robot(0, {}); // idle a
robot(1, { bulb: false, bob: 1 }); // idle b
robot(2, { arms: 'type', armPhase: 0 }); // work a
robot(3, { arms: 'type', armPhase: 1 }); // work b
robot(4, { legs: 'stepL', bob: -1 }); // walk down
robot(5, { legs: 'stand' });
robot(6, { legs: 'stepR', bob: -1 });
robot(7, { legs: 'stand', bulb: false });
robot(8, { mouth: 'open', arms: 'up' }); // speak a
robot(9, { mouth: 'small', arms: 'down', bob: -1 }); // speak b
robot(10, { back: true, legs: 'stepL', bob: -1 }); // walk up
robot(11, { back: true, legs: 'stand' });
robot(12, { back: true, legs: 'stepR', bob: -1 });
robot(13, { back: true, legs: 'stand', bulb: false });

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; buf.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4); }
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'packages', 'char.pixel-bot', 'sheet.png');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log('wrote', out, `${W}x${H}`);

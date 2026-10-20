/** 외부 JSON은 unknown으로 받고 렌더러가 사용하는 구조를 검사한다. */
import { ENGINE_VERSION } from '../schema/packages';
export interface ValidationResult { ok: boolean; errors: string[]; warnings: string[] }
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const positive = (v: unknown): v is number => finite(v) && v > 0 && v <= 4096;
const tuple = (v: unknown, n: number, check = finite): v is number[] => Array.isArray(v) && v.length === n && v.every(check);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
const color = (v: unknown): v is string => typeof v === 'string' && /^#(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(v);
const result = (errors: string[], warnings: string[] = []): ValidationResult => ({ ok: errors.length === 0, errors, warnings });
export function isSafeRelPath(p: unknown): p is string {
  return text(p) && !/[\\:%?#\u0000-\u0020]/.test(p) && !p.startsWith('/') && !p.split('/').some((s) => s === '..' || s === '.' || s === '');
}
const ext = (p: string) => p.slice(p.lastIndexOf('.')).toLowerCase();
const asset = (p: unknown, extensions: string[]) => isSafeRelPath(p) && extensions.includes(ext(p));
export function engineSatisfies(range: unknown, version = ENGINE_VERSION): boolean {
  if (!text(range) || !range.trim()) return false;
  const v = version.split('.').map(Number);
  return range.trim().split(/\s+/).every((part) => {
    const m = /^(>=|<=|>|<|=)?(\d+(?:\.\d+){0,2})$/.exec(part);
    if (!m) return false;
    const rhs = m[2].split('.').map(Number);
    let c = 0;
    for (let i = 0; i < 3; i++) { c = (v[i] ?? 0) - (rhs[i] ?? 0); if (c) break; }
    switch (m[1] ?? '=') {
      case '>=': return c >= 0;
      case '<=': return c <= 0;
      case '>': return c > 0;
      case '<': return c < 0;
      default: return c === 0;
    }
  });
}
function common(m: Record<string, unknown>, schema: string, errors: string[], warnings: string[]) {
  if (m.schema !== schema) errors.push(`schema는 ${schema}여야 함`);
  if (!text(m.id) || !/^(office|char)\.[a-z0-9-]+$/.test(m.id)) errors.push('id 형식 오류');
  if (!text(m.version) || !/^\d+\.\d+\.\d+$/.test(m.version)) errors.push('version 형식 오류');
  if (!engineSatisfies(m.engine)) errors.push(`엔진 ${ENGINE_VERSION}과 호환되지 않는 engine`);
  if (!text(m.name)) errors.push('name 형식 오류');
  if (m.files !== undefined) {
    if (!strings(m.files)) errors.push('files는 문자열 배열이어야 함');
    else {
      for (const f of m.files) {
        if (!isSafeRelPath(f)) errors.push(`경로 탈출·절대 경로 금지: ${f}`);
        else if (!['.png', '.webp', '.json', '.ogg', '.woff2', '.ttf'].includes(ext(f)) && f !== 'LICENSE') errors.push(`허용되지 않는 파일 형식(스크립트·HTML·SVG 금지): ${f}`);
      }
      if (!m.files.some((f) => f.toUpperCase().startsWith('LICENSE'))) warnings.push('라이선스 파일 없음');
    }
  }
}
export function validateCharacter(m: unknown, opts: { sheetSize?: unknown } = {}): ValidationResult {
  const errors: string[] = [], warnings: string[] = [];
  if (!isRecord(m)) return result(['manifest는 객체여야 함']);
  common(m, 'together.character/1', errors, warnings);
  if (!strings(m.directions) || !m.directions.length) errors.push('directions는 비어 있지 않은 문자열 배열이어야 함');
  if (m.scale !== undefined && (!positive(m.scale) || m.scale > 10)) errors.push('scale 범위 오류');
  let count = Infinity;
  if (m.spritesheet !== undefined && (m.shapes !== undefined || m.poses !== undefined)) errors.push('spritesheet와 shapes/poses 모드를 함께 지정할 수 없음');
  if (m.spritesheet !== undefined) {
    if (!isSafeRelPath(m.spritesheet)) errors.push('spritesheet 경로 탈출·절대 경로 금지');
    else if (!asset(m.spritesheet, ['.png', '.webp'])) errors.push('spritesheet는 PNG/WebP만 허용');
    const frame = m.frameSize;
    const validFrame = tuple(frame, 2, (v): v is number => positive(v) && Number.isInteger(v));
    if (!validFrame) errors.push('frameSize는 양의 정수 크기 2개(최대 4096)여야 함');
    if (opts.sheetSize !== undefined) {
      const sheet = opts.sheetSize;
      if (!tuple(sheet, 2, (v): v is number => positive(v) && Number.isInteger(v))) errors.push('참조 파일 없음 또는 이미지 크기 오류(1~4096)');
      else if (validFrame) {
        if (sheet[0] % frame[0] || sheet[1] % frame[1]) errors.push('이미지 크기는 frameSize의 배수여야 함');
        count = Math.floor(sheet[0] / frame[0]) * Math.floor(sheet[1] / frame[1]);
        if (!count) errors.push('이미지보다 프레임이 큼');
      }
    }
  } else {
    const s = m.shapes;
    if (!isRecord(s)) errors.push('shapes 객체 또는 spritesheet 필요');
    else {
      if (!tuple(s.size, 2, positive)) errors.push('shapes.size 크기 오류');
      for (const k of ['skin', 'hair', 'body', 'accent', 'legs']) if (!color(s[k])) errors.push(`shapes.${k} 색상 오류`);
      for (const k of ['outline', 'accessoryColor']) if (s[k] !== undefined && !color(s[k])) errors.push(`shapes.${k} 색상 오류`);
      if (typeof s.hairStyle !== 'string' || !['short', 'long', 'bun', 'spiky', 'none'].includes(s.hairStyle)) errors.push('shapes.hairStyle 오류');
      if (typeof s.accessory !== 'string' || !['none', 'headset', 'glasses', 'beret', 'antenna', 'bow'].includes(s.accessory)) errors.push('shapes.accessory 오류');
    }
    if (!Array.isArray(m.poses) || !m.poses.length) errors.push('poses는 비어 있지 않은 배열이어야 함');
    else {
      count = m.poses.length;
      const enums: Record<string, string[]> = { arms: ['down', 'type', 'up', 'hold', 'cross', 'wave'], eyes: ['open', 'closed', 'half', 'look'], mouth: ['closed', 'open', 'smile', 'flat'], legs: ['stand', 'stepL', 'stepR'] };
      for (const p of m.poses) {
        if (!isRecord(p)) { errors.push('pose는 객체여야 함'); continue; }
        for (const k of ['bob', 'tilt']) if (p[k] !== undefined && !finite(p[k])) errors.push(`pose.${k} 숫자 오류`);
        for (const [k, values] of Object.entries(enums)) if (p[k] !== undefined && (typeof p[k] !== 'string' || !values.includes(p[k] as string))) errors.push(`pose.${k} 형식 오류`);
      }
    }
  }
  if (!isRecord(m.motions)) errors.push('motions는 객체여야 함');
  else for (const [key, d] of Object.entries(m.motions)) {
    if (!isRecord(d)) { errors.push(`모션 ${key}: 객체여야 함`); continue; }
    const lists = Array.isArray(d.frames) ? [d.frames] : isRecord(d.frames) ? Object.values(d.frames) : [];
    if (!lists.length || lists.some((l) => !Array.isArray(l) || !l.length)) errors.push(`모션 ${key}: 프레임 배열 필요`);
    for (const list of lists) if (Array.isArray(list) && list.some((f) => !finite(f) || !Number.isInteger(f) || f < 0 || f >= count)) errors.push(`모션 ${key}: 프레임 범위/정수 오류`);
    if (!finite(d.fps) || d.fps <= 0 || d.fps > 30) errors.push(`모션 ${key}: fps 범위 오류`);
    if (typeof d.loop !== 'boolean') errors.push(`모션 ${key}: loop 형식 오류`);
  }
  if (m.fallbacks !== undefined && (!isRecord(m.fallbacks) || !Object.values(m.fallbacks).every(text))) errors.push('fallbacks 형식 오류');
  if (isRecord(m.motions) && !m.motions.idle) warnings.push('idle 모션 없음 — 내장 기본 모션 사용');
  return result(errors, warnings);
}
/** 에셋을 읽기 전 참조 경로를 포함한 manifest 구조부터 검사한다. */
export function validateOfficeManifest(m: unknown): ValidationResult {
  const errors: string[] = [], warnings: string[] = [];
  if (!isRecord(m)) return result(['manifest는 객체여야 함']);
  common(m, 'together.theme/1', errors, warnings);
  if (m.type !== 'office') errors.push('type은 office여야 함');
  for (const k of ['palette', 'layout']) if (!asset(m[k], ['.json'])) errors.push(`${k} 참조 경로 오류`);
  if (!isRecord(m.seats) || !Number.isInteger(m.seats.desk) || !Number.isInteger(m.seats.meeting) || Number(m.seats.desk) < 1 || Number(m.seats.meeting) < 1) errors.push('seats 형식 오류');
  if (m.fonts !== undefined && (!isRecord(m.fonts) || (m.fonts.ui !== undefined && !text(m.fonts.ui)))) errors.push('fonts 형식 오류');
  if (m.notifications !== undefined && (!isRecord(m.notifications) || typeof m.notifications.style !== 'string' || !['toast', 'banner'].includes(m.notifications.style) || (m.notifications.sound !== undefined && !asset(m.notifications.sound, ['.ogg'])))) errors.push('notifications 형식/경로 오류');
  if (m.stateMapping !== undefined) {
    if (!isRecord(m.stateMapping)) errors.push('stateMapping 형식 오류');
    else for (const v of Object.values(m.stateMapping)) {
      if (!isRecord(v) || (v.motion !== undefined && !text(v.motion)) || (v.badge !== undefined && !text(v.badge)) || (v.location !== undefined && (typeof v.location !== 'string' || !['desk', 'meeting', 'lounge'].includes(v.location)))) errors.push('stateMapping 항목 오류');
    }
  }
  return result(errors, warnings);
}
export function validateOffice(m: unknown, layout: unknown, employeeCount: number): ValidationResult {
  const pre = validateOfficeManifest(m);
  const errors = [...pre.errors], warnings = [...pre.warnings];
  if (!isRecord(layout)) return result([...errors, 'layout은 객체여야 함'], warnings);
  if (!tuple(layout.size, 2, positive)) errors.push('layout.size 오류');
  if (!isRecord(layout.nodes) || !Object.keys(layout.nodes).length || !Object.values(layout.nodes).every((v) => tuple(v, 2))) errors.push('nodes 형식 오류');
  const nodes = isRecord(layout.nodes) ? layout.nodes : {};
  const node = (v: unknown) => text(v) && Object.hasOwn(nodes, v);
  if (!Array.isArray(layout.edges) || !layout.edges.every((v) => Array.isArray(v) && v.length === 2 && v.every(node))) errors.push('edges 형식/노드 오류');
  if (!Array.isArray(layout.desks) || !layout.desks.length || !layout.desks.every((v) => isRecord(v) && text(v.id) && node(v.seat) && tuple(v.nameplate, 2))) errors.push('desks 형식/자리 오류');
  for (const k of ['meetingSeats', 'loungeSpots']) if (!Array.isArray(layout[k]) || !(layout[k] as unknown[]).every(node) || (k === 'meetingSeats' && !(layout[k] as unknown[]).length)) errors.push(`${k} 형식/자리 오류`);
  if (layout.recorderSeat !== undefined && !node(layout.recorderSeat)) errors.push('recorderSeat 오류');
  if (layout.walkSpeed !== undefined && !positive(layout.walkSpeed)) errors.push('walkSpeed 오류');
  if (!Array.isArray(layout.rooms) || !layout.rooms.every((v) => isRecord(v) && text(v.id) && text(v.name) && tuple(v.rect, 4) && v.rect[2] > 0 && v.rect[3] > 0 && text(v.floor))) errors.push('rooms 형식 오류');
  if (!Array.isArray(layout.doors) || !layout.doors.every((v) => isRecord(v) && tuple(v.rect, 4) && v.rect[2] > 0 && v.rect[3] > 0)) errors.push('doors 형식 오류');
  if (!Array.isArray(layout.furniture) || !layout.furniture.every((v) => {
    if (!isRecord(v) || !text(v.color) || (v.stroke !== undefined && !text(v.stroke)) || (v.z !== undefined && (typeof v.z !== 'string' || !['floor', 'sort'].includes(v.z)))) return false;
    if (v.kind === 'rect') return tuple(v.rect, 4) && v.rect[2] > 0 && v.rect[3] > 0 && (v.radius === undefined || (finite(v.radius) && v.radius >= 0));
    if (v.kind === 'circle') return tuple(v.center, 2) && positive(v.r);
    return v.kind === 'text' && tuple(v.at, 2) && typeof v.text === 'string' && (v.size === undefined || positive(v.size));
  })) errors.push('furniture 형식 오류');
  if (errors.length) return result(errors, warnings);
  const l = layout as unknown as import('../schema/packages').OfficeLayout;
  const adj = new Map<string, string[]>();
  for (const [a, b] of l.edges) { adj.set(a, [...(adj.get(a) ?? []), b]); adj.set(b, [...(adj.get(b) ?? []), a]); }
  for (const d of l.desks) {
    const seen = new Set([d.seat]), queue = [d.seat];
    while (queue.length) for (const n of adj.get(queue.shift()!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    if (l.meetingSeats.some((n) => !seen.has(n))) errors.push(`자리 ${d.seat}가 회의실과 연결되지 않음`);
  }
  if (l.desks.length < employeeCount) warnings.push(`좌석 수(${l.desks.length}) < 직원 수(${employeeCount}) — 임시 자리 사용`);
  return result(errors, warnings);
}
export function validatePalette(p: unknown): ValidationResult {
  if (!isRecord(p) || !isRecord(p.ui) || !isRecord(p.office) || !Object.keys(p.ui).length || !Object.values(p.ui).every(color) || !Object.values(p.office).every(color)) return result(['palette.ui/office는 색상 객체여야 함']);
  return result([]);
}

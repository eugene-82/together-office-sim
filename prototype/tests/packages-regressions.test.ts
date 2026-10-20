import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompanyConfig } from '../src/schema/packages';
import { BUILTIN_CHARACTER } from '../src/theme/builtin';
import { characterFor, loadCharacter, loadPackages } from '../src/theme/loader';
import { validateCharacter, validateOffice, validateOfficeManifest, validatePalette } from '../src/theme/validate';
import { initialState } from '../src/core/reducer';
import { computeTargets } from '../src/visual/director';

const pub = (p: string) => JSON.parse(readFileSync(join(__dirname, '../public', p), 'utf8'));
const company = pub('company/company.json') as CompanyConfig;
const shape = () => pub('packages/char.mint-hoodie/manifest.json');
const sprite = () => pub('packages/char.pixel-bot/manifest.json');
const office = () => pub('packages/office.basic-studio/manifest.json');
const layout = () => pub('packages/office.basic-studio/layout.json');
afterEach(() => { vi.unstubAllGlobals(); });

function network(overrides: Record<string, unknown> = {}, images: Record<string, [number, number] | null> = {}) {
  const requests: string[] = [], imageRequests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    requests.push(url);
    const key = url.replace(/^\/packages\//, '');
    if (Object.hasOwn(overrides, key)) {
      const raw = overrides[key];
      if (raw instanceof Error) throw raw;
      return { ok: true, json: async () => structuredClone(raw) };
    }
    try { const data = pub(`packages/${key}`); return { ok: true, json: async () => data }; }
    catch { return { ok: false, status: 404 }; }
  }));
  vi.stubGlobal('Image', class {
    onload?: () => void;
    onerror?: () => void;
    naturalWidth = 0;
    naturalHeight = 0;
    set src(url: string) {
      imageRequests.push(url);
      const key = url.split('?')[0];
      const size = Object.hasOwn(images, key) ? images[key] : [256, 96];
      queueMicrotask(() => {
        if (!size) this.onerror?.();
        else { [this.naturalWidth, this.naturalHeight] = size; this.onload?.(); }
      });
    }
  });
  return { requests, imageRequests };
}

describe('잘못된 JSON은 예외 대신 검증 오류', () => {
  it.each([null, [], 1, 'manifest', {}, { schema: null, files: 3, engine: [] }])('manifest 구조 거부: %j', (raw) => {
    expect(() => validateCharacter(raw)).not.toThrow();
    expect(validateCharacter(raw).ok).toBe(false);
    expect(() => validateOffice(raw, raw, 3)).not.toThrow();
    expect(validateOffice(raw, raw, 3).ok).toBe(false);
  });
  it.each([
    { motions: { idle: null } }, { motions: [] }, { motions: { idle: [] } },
    { motions: { idle: { frames: null, fps: 1, loop: true } } },
    { motions: { idle: { frames: { down: null }, fps: 1, loop: true } } },
    { motions: { idle: { frames: [0, '1'], fps: 1, loop: true } } },
    { motions: { idle: { frames: [0.5], fps: 1, loop: true } } },
    { motions: { idle: { frames: [-1], fps: 1, loop: true } } },
    { motions: { idle: { frames: [999], fps: 1, loop: true } } },
    { motions: { idle: { frames: [0], fps: 0, loop: 'yes' } } },
    { shapes: null }, { poses: [null] }, { poses: {} }, { directions: null },
    { engine: {} }, { files: [null] }, { fallbacks: [] },
  ])('중첩 형식 거부: %j', (patch) => {
    const raw = { ...shape(), ...patch };
    expect(() => validateCharacter(raw)).not.toThrow();
    expect(validateCharacter(raw).ok).toBe(false);
  });
  it.each([null, [], [0, 32], [-1, 32], ['32', 32], [32.5, 32], [32, Infinity], [5000, 32]])('frameSize 거부: %j', (frameSize) => {
    expect(validateCharacter({ ...sprite(), frameSize }).ok).toBe(false);
  });
  it.each([null, [0, 96], [5000, 96], [255, 96], [32, 1], [NaN, 96]])('누락/파손/분할 불가 이미지 거부: %j', (sheetSize) => {
    expect(validateCharacter(sprite(), { sheetSize }).ok).toBe(false);
  });
  it.each([{ edges: null }, { nodes: [] }, { desks: [null] }, { rooms: [null] }, { furniture: [null] }, { size: [0, 640] }, { meetingSeats: [] }, { doors: 'door' }])('잘못된 layout 거부: %j', (patch) => {
    expect(() => validateOffice(office(), { ...layout(), ...patch }, 3)).not.toThrow();
    expect(validateOffice(office(), { ...layout(), ...patch }, 3).ok).toBe(false);
  });
  it('사무실 참조·팔레트 타입도 검증한다', () => {
    expect(validateOfficeManifest({ ...office(), layout: '../escape.json' }).ok).toBe(false);
    expect(validateOfficeManifest({ ...office(), stateMapping: { idle: null } }).ok).toBe(false);
    expect(validatePalette({ ui: { bg: [] }, office: {} }).ok).toBe(false);
  });
});

describe('패키지별 로딩 격리·내장 복구', () => {
  it.each([null, { ...shape(), motions: { idle: null } }, new SyntaxError('JSON 파손')])('선택 캐릭터 파손 시 다른 패키지는 유지하고 내장 캐릭터로 대체: %j', async (bad) => {
    network({ 'char.mint-hoodie/manifest.json': bad });
    const pkgs = await loadPackages(company);
    expect(pkgs.office.safeMode).not.toBe(true);
    expect(pkgs.characters['char.amber-cardigan']).toBeDefined();
    expect(pkgs.characters['char.pixel-bot']).toBeDefined();
    expect(pkgs.characters['char.mint-hoodie']).toBeUndefined();
    expect(characterFor(pkgs, company.employees[0].character_ref).manifest).toBe(BUILTIN_CHARACTER);
    const rejection = pkgs.rejected.find((r) => r.id === 'char.mint-hoodie')!;
    expect(rejection.validation.ok).toBe(false);
    expect(rejection.validation.errors.length).toBeGreaterThan(0);
    expect(pkgs.rejected.some((r) => r.id === 'char.broken-script')).toBe(true);
  });
  it.each(['sprite.svg', '../escape.png', '%2e%2e/escape.png', 'sprite.png?x=1'])('허용되지 않은 에셋 경로는 읽지 않는다: %s', async (spritesheet) => {
    const io = network({ 'char.pixel-bot/manifest.json': { ...sprite(), spritesheet } });
    expect((await loadCharacter('char.pixel-bot')).validation.ok).toBe(false);
    expect(io.imageRequests).toEqual([]);
  });
  it('다른 manifest 구조 검증도 통과하기 전에는 이미지를 읽지 않는다', async () => {
    const io = network({ 'char.pixel-bot/manifest.json': { ...sprite(), motions: { idle: null } } });
    expect((await loadCharacter('char.pixel-bot')).validation.ok).toBe(false);
    expect(io.imageRequests).toEqual([]);
  });
  it('누락 이미지 패키지를 격리하고 기본 캐릭터로 대체한다', async () => {
    // 실제 manifest의 파일명을 사용한다.
    const ref = sprite().spritesheet;
    network({}, { [`/packages/char.pixel-bot/${ref}`]: null });
    const pkgs = await loadPackages(company);
    expect(pkgs.characters['char.pixel-bot']).toBeUndefined();
    expect(characterFor(pkgs, 'char.pixel-bot').id).toBe(BUILTIN_CHARACTER.id);
    expect(pkgs.rejected.find((r) => r.id === 'char.pixel-bot')?.validation.errors.join(';')).toContain('참조 파일 없음');
  });
  it.each([
    { 'office.basic-studio/manifest.json': null },
    { 'office.basic-studio/manifest.json': new Error('manifest HTTP 404') },
    { 'office.basic-studio/layout.json': { edges: null } },
    { 'office.basic-studio/palette.json': null },
    { 'office.basic-studio/palette.json': new SyntaxError('palette JSON 파손') },
    { 'index.json': null },
    { 'index.json': new Error('index HTTP 404') },
  ])('사무실/목록 파손도 안전 화면으로 시작: %j', async (overrides) => {
    network(overrides);
    const pkgs = await loadPackages(company);
    expect(pkgs.office.safeMode).toBe(true);
    expect(pkgs.office.validation.ok).toBe(false);
    expect(pkgs.office.validation.errors.length).toBeGreaterThan(0);
    const targets = computeTargets(initialState(company.employees.map((e) => e.id)), company, pkgs.office.layout, undefined, 0);
    expect(targets).toHaveLength(3);
    expect(targets.every((t) => pkgs.office.layout.nodes[t.node])).toBe(true);
    expect(characterFor(pkgs, company.employees[0].character_ref)).toBeDefined();
  });
  it('위험한 사무실 참조·설치 경로는 fetch하지 않고 정상 패키지는 유지한다', async () => {
    const index = pub('packages/index.json'); index.installed.push({ id: 'char.escape', type: 'character', path: '../outside' });
    const io = network({ 'index.json': index, 'office.basic-studio/manifest.json': { ...office(), layout: '../escape.json' } });
    const pkgs = await loadPackages(company);
    expect(io.requests.some((p) => p.includes('..'))).toBe(false);
    expect(pkgs.office.safeMode).toBe(true);
    expect(pkgs.characters['char.mint-hoodie']).toBeDefined();
  });
});

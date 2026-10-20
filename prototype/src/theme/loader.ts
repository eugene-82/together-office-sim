/**
 * 테마/캐릭터 로더. 설치된 패키지(public/packages)를 읽고 검증한다.
 * 실패한 캐릭터 패키지는 내장 기본 캐릭터로, 실패한 사무실 테마는 안전 모드로 대체한다(9.6).
 */
import type { CharacterManifest, CompanyConfig, OfficeLayout, OfficeManifest, PackageIndex, Palette } from '../schema/packages';
import { BUILTIN_CHARACTER } from './builtin';
import { isRecord, isSafeRelPath, validateCharacter, validateOffice, validateOfficeManifest, validatePalette, type ValidationResult } from './validate';

export const PACKAGES_BASE = '/packages';

export interface LoadedCharacter {
  id: string;
  path: string;
  manifest: CharacterManifest;
  /** 스프라이트 시트 URL(있을 때) */
  sheetUrl?: string;
  validation: ValidationResult;
}

export interface LoadedOffice {
  id: string;
  manifest: OfficeManifest;
  layout: OfficeLayout;
  palette: Palette;
  validation: ValidationResult;
  safeMode?: boolean;
}

export interface LoadedPackages {
  office: LoadedOffice;
  characters: Record<string, LoadedCharacter>;
  /** 검증 실패로 격리된 패키지 */
  rejected: { id: string; path: string; validation: ValidationResult }[];
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

function imageSize(url: string): Promise<[number, number] | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const failed = (error: unknown): ValidationResult => ({ ok: false, errors: [String(error)], warnings: [] });

export async function loadCharacter(path: string): Promise<LoadedCharacter> {
  const base = `${PACKAGES_BASE}/${path}`;
  try {
    if (!isSafeRelPath(path)) throw new Error('패키지 경로 탈출·절대 경로 금지');
    const raw = await getJson(`${base}/manifest.json`);
    const pre = validateCharacter(raw);
    if (!pre.ok) return { id: isRecord(raw) && typeof raw.id === 'string' ? raw.id : path, path, manifest: BUILTIN_CHARACTER, validation: pre };
    // 타입 단언은 런타임 구조 검증 후에만 사용한다.
    const manifest = raw as CharacterManifest;
    const sheetUrl = manifest.spritesheet ? `${base}/${manifest.spritesheet}?v=${encodeURIComponent(manifest.version)}` : undefined;
    const sheetSize = sheetUrl ? await imageSize(sheetUrl) : undefined;
    const validation = validateCharacter(raw, { sheetSize });
    return { id: manifest.id, path, manifest: validation.ok ? manifest : BUILTIN_CHARACTER, sheetUrl: validation.ok ? sheetUrl : undefined, validation };
  } catch (e) {
    return { id: path, path, manifest: BUILTIN_CHARACTER, validation: failed(e) };
  }
}

export const SAFE_MODE_PALETTE: Palette = {
  ui: { bg: '#f3f4f6', panel: '#ffffff', 'panel-2': '#f9fafb', text: '#111827', muted: '#6b7280', border: '#e5e7eb', accent: '#2563eb', 'accent-soft': '#dbeafe', ok: '#15803d', 'ok-soft': '#dcfce7', warn: '#b45309', 'warn-soft': '#fef3c7', danger: '#b91c1c', 'danger-soft': '#fee2e2', fake: '#7c2d12', 'fake-bg': '#fde68a' },
  office: {},
};

/** 외부 에셋 없이 시작 가능한 최소 사무실. 오류 결과는 그대로 보존한다. */
function safeOffice(company: CompanyConfig, validation: ValidationResult): LoadedOffice {
  const desks = company.employees.map((e, i) => ({ id: e.desk_id, seat: `safe-${i}`, nameplate: [100 + 140 * i, 230] as [number, number] }));
  if (!desks.length) desks.push({ id: 'safe-desk', seat: 'safe-0', nameplate: [100, 230] });
  const nodes: OfficeLayout['nodes'] = { meeting: [500, 350] };
  desks.forEach((d) => { nodes[d.seat] = [d.nameplate[0], 200]; });
  return {
    id: 'office.builtin-safe', safeMode: true,
    manifest: { schema: 'together.theme/1', id: 'office.builtin-safe', name: '내장 안전 사무실', version: '1.0.0', engine: '>=1.0 <2.0', type: 'office', palette: 'palette.json', layout: 'layout.json', seats: { desk: desks.length, meeting: 1 } },
    layout: { size: [Math.max(960, desks.length * 140 + 100), 640], rooms: [], doors: [], furniture: [], nodes, edges: desks.map((d) => [d.seat, 'meeting']), desks, meetingSeats: ['meeting'], loungeSpots: [] },
    palette: SAFE_MODE_PALETTE, validation,
  };
}

async function loadOffice(company: CompanyConfig, index: PackageIndex): Promise<LoadedOffice> {
  const officeEntry = index.installed.find((p) => p.id === company.theme_ref && p.type === 'office');
  if (!officeEntry) throw new Error(`사무실 테마 ${company.theme_ref}가 설치되어 있지 않음`);
  const obase = `${PACKAGES_BASE}/${officeEntry.path}`;
  const raw = await getJson(`${obase}/manifest.json`);
  const pre = validateOfficeManifest(raw);
  if (!pre.ok) throw new Error(pre.errors.join('; '));
  const manifest = raw as OfficeManifest;
  if (manifest.id !== officeEntry.id) throw new Error('사무실 manifest와 설치 목록 ID 불일치');
  const [layout, palette] = await Promise.all([
    getJson(`${obase}/${manifest.layout}`),
    getJson(`${obase}/${manifest.palette}`),
  ]);
  const ov = validateOffice(manifest, layout, company.employees.length);
  const pv = validatePalette(palette);
  if (!ov.ok || !pv.ok) throw new Error(`사무실 테마 검증 실패: ${[...ov.errors, ...pv.errors].join('; ')}`);
  return { id: manifest.id, manifest, layout: layout as OfficeLayout, palette: palette as Palette, validation: ov };
}

export async function loadPackages(company: CompanyConfig): Promise<LoadedPackages> {
  const rejected: LoadedPackages['rejected'] = [];
  const index: PackageIndex = { installed: [] };
  try {
    const raw = await getJson(`${PACKAGES_BASE}/index.json`);
    if (!isRecord(raw) || !Array.isArray(raw.installed)) throw new Error('패키지 index.installed는 배열이어야 함');
    for (const entry of raw.installed) {
      if (!isRecord(entry) || typeof entry.id !== 'string' || !/^(office|char)\.[a-z0-9-]+$/.test(entry.id) || typeof entry.type !== 'string' || !['office', 'character'].includes(entry.type) || !isSafeRelPath(entry.path)) {
        rejected.push({ id: 'invalid-index-entry', path: '(index)', validation: failed('설치 목록 항목의 ID/종류/경로 오류') });
      } else if (index.installed.some((p) => p.id === entry.id)) {
        rejected.push({ id: entry.id, path: entry.path, validation: failed('중복 설치 ID') });
      } else index.installed.push(entry as unknown as PackageIndex['installed'][number]);
    }
  } catch (e) { rejected.push({ id: 'package-index', path: 'index.json', validation: failed(e) }); }

  let office: LoadedOffice;
  try { office = await loadOffice(company, index); }
  catch (e) {
    const validation = failed(e);
    rejected.push({ id: company.theme_ref, path: index.installed.find((p) => p.id === company.theme_ref)?.path ?? '(미설치)', validation });
    office = safeOffice(company, validation);
  }

  // 캐릭터
  const characters: Record<string, LoadedCharacter> = Object.create(null);
  const entries = index.installed.filter((p) => p.type === 'character');
  const loaded = await Promise.allSettled(entries.map((p) => loadCharacter(p.path)));
  for (const [i, item] of loaded.entries()) {
    const entry = entries[i];
    if (item.status === 'rejected') { rejected.push({ ...entry, validation: failed(item.reason) }); continue; }
    const c = item.value;
    if (c.validation.ok && c.id === entry.id && c.id !== BUILTIN_CHARACTER.id) characters[c.id] = c;
    else rejected.push({ id: entry.id, path: entry.path, validation: c.validation.ok ? failed('manifest와 설치 목록 ID 불일치 또는 내장 ID 사용') : c.validation });
  }
  characters[BUILTIN_CHARACTER.id] = {
    id: BUILTIN_CHARACTER.id,
    path: '(내장)',
    manifest: BUILTIN_CHARACTER,
    validation: { ok: true, errors: [], warnings: [] },
  };
  return { office, characters, rejected };
}

/** 직원의 character_ref → 로드된 캐릭터. 없거나 격리되면 내장 기본 캐릭터(9.2). */
export function characterFor(pkgs: LoadedPackages, ref: string): LoadedCharacter {
  return pkgs.characters[ref] ?? pkgs.characters[BUILTIN_CHARACTER.id];
}

/** palette.ui → CSS 변수 */
export function applyPalette(p: Palette, fontFamily?: string): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(p.ui)) root.style.setProperty(`--${k}`, v);
  if (fontFamily) root.style.setProperty('--font-ui', fontFamily);
}

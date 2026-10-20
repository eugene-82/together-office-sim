/**
 * 테마·캐릭터 패키지 스키마 (설계서 9.3). 스크립트 없는 선언형 JSON + 이미지.
 * 엔진(이 GUI 코드)은 아래 형식만 해석하며, 패키지를 바꿔도 코드 수정은 필요 없다(R-25).
 */

export const ENGINE_VERSION = '1.0.0';

export interface MotionDef {
  /** 프레임 인덱스. 방향별로 다르면 {down: [...], up: [...]} */
  frames: number[] | Record<string, number[]>;
  fps: number;
  loop: boolean;
}

/** 이미지가 아직 없을 때 쓰는 "임시 도형" 캐릭터 정의 */
export interface ShapeSpec {
  size: [number, number];
  skin: string;
  hair: string;
  hairStyle: 'short' | 'long' | 'bun' | 'spiky' | 'none';
  body: string;
  accent: string;
  legs: string;
  accessory: 'none' | 'headset' | 'glasses' | 'beret' | 'antenna' | 'bow';
  accessoryColor?: string;
  outline?: string;
}

/** 임시 도형 모드의 한 프레임(포즈) */
export interface Pose {
  bob?: number;
  arms?: 'down' | 'type' | 'up' | 'hold' | 'cross' | 'wave';
  eyes?: 'open' | 'closed' | 'half' | 'look';
  mouth?: 'closed' | 'open' | 'smile' | 'flat';
  legs?: 'stand' | 'stepL' | 'stepR';
  tilt?: number;
}

export interface CharacterManifest {
  schema: 'together.character/1';
  id: string;
  version: string;
  engine: string;
  name: string;
  author?: string;
  license?: string;
  /** 스프라이트 시트 모드 */
  spritesheet?: string;
  frameSize?: [number, number];
  scale?: number;
  /** 임시 도형 모드 */
  shapes?: ShapeSpec;
  poses?: Pose[];
  directions: string[];
  motions: Record<string, MotionDef>;
  fallbacks?: Record<string, string>;
  /** 패키지에 포함된 파일 목록(검증용, 선택) */
  files?: string[];
}

export interface StateMappingEntry {
  motion?: string;
  badge?: string;
  location?: 'desk' | 'meeting' | 'lounge';
}

export interface OfficeManifest {
  schema: 'together.theme/1';
  id: string;
  version: string;
  engine: string;
  name: string;
  type: 'office';
  palette: string;
  layout: string;
  seats: { desk: number; meeting: number };
  notifications?: { style: 'toast' | 'banner'; sound?: string };
  fonts?: { ui?: string };
  stateMapping?: Record<string, StateMappingEntry>;
  files?: string[];
}

export type FurnitureItem =
  | { kind: 'rect'; rect: [number, number, number, number]; color: string; radius?: number; stroke?: string; z?: 'floor' | 'sort' }
  | { kind: 'circle'; center: [number, number]; r: number; color: string; stroke?: string; z?: 'floor' | 'sort' }
  | { kind: 'text'; at: [number, number]; text: string; color: string; size?: number };

export interface OfficeLayout {
  size: [number, number];
  rooms: { id: string; name: string; rect: [number, number, number, number]; floor: string }[];
  doors: { rect: [number, number, number, number] }[];
  furniture: FurnitureItem[];
  nodes: Record<string, [number, number]>;
  edges: [string, string][];
  desks: { id: string; seat: string; nameplate: [number, number] }[];
  meetingSeats: string[];
  recorderSeat?: string;
  loungeSpots: string[];
  walkSpeed?: number;
}

export interface Palette {
  ui: Record<string, string>;
  office: Record<string, string>;
}

export interface PackageIndex {
  installed: { id: string; type: 'office' | 'character'; path: string }[];
}

export interface CompanyConfig {
  id: string;
  name: string;
  project_dir: string;
  theme_ref: string;
  employees: {
    id: string;
    display_name: string;
    tool: string;
    model_note?: string;
    character_ref: string;
    desk_id: string;
    roles: string[];
  }[];
}

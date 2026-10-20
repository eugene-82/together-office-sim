/**
 * 시각 상태 디렉터 — 작업 상태(투영) → 시각 상태(모션 키 + 목적지 + 상태 텍스트) 변환(5.3, 9.2).
 * 순수 함수이며 작업 상태를 절대 바꾸지 않는다. 직원별 "최신 목표"만 계산하므로 큐가 쌓이지 않는다(9.5).
 */
import type { ActivityState, ConnectionState } from '../schema/events';
import type { CompanyConfig, OfficeLayout, StateMappingEntry } from '../schema/packages';
import type { EmployeeWork, ProjectionState } from '../schema/state';

export interface VisualTarget {
  employeeId: string;
  name: string;
  workState: ActivityState;
  connection: ConnectionState;
  motion: string;
  /** 목적지 노드(layout.nodes 키) */
  node: string;
  area: 'desk' | 'meeting' | 'lounge';
  badge?: string;
  /** 항상 표시하는 상태 텍스트(작업 상태 기준, 이동 중에도 즉시 갱신) */
  statusText: string;
  tone: 'idle' | 'active' | 'meeting' | 'warn' | 'off' | 'ok';
}

/** 5.3 기본 매핑. 테마 stateMapping이 덮어쓸 수 있다. */
const DEFAULT_MAPPING: Record<string, StateMappingEntry> = {
  idle: { motion: 'idle', location: 'desk' },
  working: { motion: 'work.desk', location: 'desk' },
  'meeting.speaking': { motion: 'meeting.speak', location: 'meeting' },
  'meeting.listening': { motion: 'meeting.listen', location: 'meeting' },
  reviewing: { motion: 'review', location: 'desk' },
  blocked: { motion: 'blocked', location: 'desk', badge: '❗' },
  done: { motion: 'done', location: 'desk', badge: '✔' },
  paused: { motion: 'idle', location: 'desk', badge: '⏸' },
  resting: { motion: 'rest', location: 'desk' },
  offline: { motion: 'offline', location: 'desk' },
};

const CONNECTION_TEXT: Record<ConnectionState, string> = {
  checking: '연결 확인 중',
  not_installed: '도구 미설치',
  auth_required: '인증 필요(도구에서 로그인)',
  ready: '준비됨',
  limit_reached: '사용량 한도',
  disconnected: '연결 끊김',
  error: '연결 오류',
  verifying_integration: '연동 검증 중',
};

export function connectionText(c: ConnectionState): string {
  return CONNECTION_TEXT[c];
}

function minutesAgo(fromIso: string | undefined, nowMs: number): string | null {
  if (!fromIso) return null;
  const d = Math.max(0, Math.floor((nowMs - Date.parse(fromIso)) / 60000));
  return d === 0 ? '방금' : `${d}분 전`;
}

export function statusTextOf(e: EmployeeWork, nowMs: number, state: ProjectionState): string {
  const t = e.taskId ? state.tasks[e.taskId] : undefined;
  const task = e.taskId ? `${e.taskId} ` : '';
  const detail = e.detail ?? '';
  if (e.connection !== 'ready' && e.connection !== 'checking' && e.activity !== 'working') {
    return detail || CONNECTION_TEXT[e.connection];
  }
  switch (e.activity) {
    case 'idle':
      return detail || '대기 중';
    case 'working': {
      const fc = minutesAgo(e.lastFileChangeTs && t && Date.parse(e.lastFileChangeTs) >= Date.parse(e.since) ? e.lastFileChangeTs : undefined, nowMs);
      return `${task}${detail || t?.title || '작업'} 중 · ${fc ? `마지막 파일 변경 ${fc}` : '파일 변경 아직 없음'}`;
    }
    case 'meeting': {
      const m = e.meetingId ? state.meetings[e.meetingId] : undefined;
      if (e.sub === 'speaking') return `회의 발언 중: ${detail || m?.topic || ''}`;
      return detail || '회의 참석 중';
    }
    case 'reviewing':
      return `${task}검토 중${detail ? ' · ' + detail : ''}`;
    case 'blocked':
      return detail || `${task}차단됨`;
    case 'done':
      return `${task}${detail || '완료'}`;
    case 'paused':
      return `일시정지${detail ? ' · ' + detail : ''}`;
    case 'resting':
      return detail || '휴식';
  }
}

function workKey(e: EmployeeWork): string {
  if (e.connection === 'disconnected' || e.connection === 'error' || e.connection === 'not_installed' || e.connection === 'auth_required') return 'offline';
  if (e.activity === 'meeting') return e.sub === 'speaking' ? 'meeting.speaking' : 'meeting.listening';
  return e.activity;
}

function toneOf(e: EmployeeWork): VisualTarget['tone'] {
  if (e.connection !== 'ready' && e.connection !== 'checking') return 'off';
  switch (e.activity) {
    case 'working':
    case 'reviewing':
      return 'active';
    case 'meeting':
      return 'meeting';
    case 'blocked':
    case 'paused':
      return 'warn';
    case 'resting':
      return 'off';
    case 'done':
      return 'ok';
    default:
      return 'idle';
  }
}

export function computeTargets(
  state: ProjectionState,
  company: CompanyConfig,
  layout: OfficeLayout,
  themeMapping: Record<string, StateMappingEntry> | undefined,
  nowMs: number,
): VisualTarget[] {
  return company.employees.map((emp, idx) => {
    const e = state.employees[emp.id];
    const key = workKey(e);
    const map = { ...DEFAULT_MAPPING[key], ...(themeMapping?.[key] ?? {}) };
    const desk = layout.desks.find((d) => d.id === emp.desk_id) ?? layout.desks[idx % layout.desks.length];
    let node = desk.seat;
    let area: VisualTarget['area'] = 'desk';
    if (map.location === 'meeting' && e.meetingId) {
      const m = state.meetings[e.meetingId];
      const part = m?.participants ?? [];
      const me = part.find((p) => p.employee_id === emp.id);
      if (me?.role === 'recorder' && layout.recorderSeat) node = layout.recorderSeat;
      else {
        const i = part.filter((p) => p.role === 'participant').findIndex((p) => p.employee_id === emp.id);
        node = layout.meetingSeats[Math.max(0, i) % layout.meetingSeats.length];
      }
      area = 'meeting';
    } else if (map.location === 'lounge' && layout.loungeSpots.length) {
      node = layout.loungeSpots[idx % layout.loungeSpots.length];
      area = 'lounge';
    }
    return {
      employeeId: emp.id,
      name: emp.display_name,
      workState: e.activity,
      connection: e.connection,
      motion: map.motion ?? 'idle',
      node,
      area,
      badge: map.badge,
      statusText: statusTextOf(e, nowMs, state),
      tone: toneOf(e),
    };
  });
}

export const ACTIVITY_LABEL: Record<ActivityState, string> = {
  idle: '대기',
  meeting: '회의중',
  working: '작업중',
  reviewing: '검토중',
  blocked: '차단',
  paused: '일시정지',
  resting: '휴식',
  done: '완료',
};

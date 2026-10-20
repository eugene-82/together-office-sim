import type { AnyEvent, CompanyRunState, CriterionStatus, TaskStatus } from '../schema/events';
import type { AuthorStatus } from '../schema/events';
import type { CompanyConfig } from '../schema/packages';
import { ACTIVITY_LABEL, connectionText } from '../visual/director';

const KST = 9 * 3600 * 1000;

/** ISO(+09:00) → HH:MM:SS (KST 고정) */
export function hms(iso: string | null | undefined): string {
  if (!iso) return '--:--:--';
  return new Date(Date.parse(iso) + KST).toISOString().slice(11, 19);
}
export function hmsFromMs(ms: number): string {
  return new Date(ms + KST).toISOString().slice(11, 19);
}
export function hm(iso: string): string {
  return hms(iso).slice(0, 5);
}

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: '대기',
  in_progress: '작업 중',
  in_review: '검토 중',
  blocked: '차단됨',
  done: '완료',
  cancelled: '취소',
};

export const CRITERION_LABEL: Record<CriterionStatus, string> = {
  unverified: '미검증',
  verified: '검증됨',
  failed: '미충족',
  needs_boss: '사장 확인 필요',
};

export const RUN_STATE_LABEL: Record<CompanyRunState, string> = {
  setting_up: '설정 중',
  ready: '준비됨',
  running: '실행 중',
  paused: '일시정지',
  awaiting_approval: '결재 대기 정지',
  stopping: '중지 중',
  needs_recovery: '복구 확인 필요',
  goal_done: '목표 완료',
};

export const AUTHOR_LABEL: Record<AuthorStatus, string> = {
  confirmed: '확인됨',
  boss_marked: '사장 표시: 내가 수정함',
  unknown: '작성자 불명',
};

export function makeNamer(company: CompanyConfig) {
  const map = new Map(company.employees.map((e) => [e.id, e.display_name]));
  return (id: string | null | undefined): string => {
    if (!id) return '-';
    if (id === 'boss') return '사장';
    if (id === 'core') return 'Core';
    return map.get(id) ?? id;
  };
}

export function authorText(status: AuthorStatus, authorId: string | undefined, name: (id: string) => string): string {
  if (status === 'confirmed' && authorId) return `확인됨: ${name(authorId)}`;
  return AUTHOR_LABEL[status];
}

const MEETING_OUTCOME: Record<string, string> = { agreed: '합의', approval_requested: '결재 요청', timeout: '시간 초과', aborted: '중단' };
const PURPOSE: Record<string, string> = {
  'meeting.utterance': '회의 발언',
  'meeting.confirm': '초안 확인',
  'task.implement': '구현',
  'task.rework': '재작업',
  'task.review': '검토',
  'report.narrative': '보고 서술',
};

/** 활동 피드·이벤트 로그용 한 줄 요약 */
export function summarize(e: AnyEvent, name: (id: string) => string): string {
  switch (e.type) {
    case 'company.run_state_changed':
      return `회사 상태 → ${RUN_STATE_LABEL[e.payload.state]}${e.payload.reason ? ` (${e.payload.reason})` : ''}`;
    case 'employee.connection_changed':
      return `${name(e.payload.employee_id)} 연결: ${connectionText(e.payload.state)}`;
    case 'employee.activity_changed': {
      const p = e.payload;
      const sub = p.sub === 'speaking' ? '/발언' : p.sub === 'listening' ? '/청취' : '';
      return `${name(p.employee_id)} → ${ACTIVITY_LABEL[p.state]}${sub}${p.task_id ? ` ${p.task_id}` : ''}${p.detail ? ` · ${p.detail}` : ''}`;
    }
    case 'boss.goal_set':
      return `사장 목표 입력: “${e.payload.text}”`;
    case 'boss.instruction':
      return `사장 지시: “${e.payload.text}”`;
    case 'boss.criterion_confirmed':
      return `사장 확인: ${e.payload.task_id} ${e.payload.criterion_id} 충족`;
    case 'memory.recorded':
      return `회사 기억 ${e.payload.id}(${e.payload.kind}): ${e.payload.content}`;
    case 'checkpoint.created':
      return `체크포인트 ${e.payload.checkpoint_id}: ${e.payload.reason}`;
    case 'meeting.called':
      return `회의 ${e.payload.meeting_id} 소집: ${e.payload.topic}`;
    case 'meeting.started':
      return `회의 ${e.payload.meeting_id} 시작`;
    case 'meeting.utterance':
      return `${name(e.payload.speaker)} 발언 ${e.payload.utterance_id}: ${e.payload.body.position}`;
    case 'meeting.decision_drafted':
      return `${name(e.payload.drafter)} 결정 초안 ${e.payload.decisions.length}건`;
    case 'meeting.confirmation':
      return `${name(e.payload.speaker)} 초안 확인: ${e.payload.accurate ? '정확함' : '이견'}`;
    case 'meeting.decision_recorded':
      return `결정 ${e.payload.decision_id} 기록: ${e.payload.content}`;
    case 'meeting.ended':
      return `회의 ${e.payload.meeting_id} 종료(${MEETING_OUTCOME[e.payload.outcome]}, ${Math.round(e.payload.duration_s / 60)}분)`;
    case 'task.created':
      return `업무 ${e.payload.task.id} 생성: ${e.payload.task.title} (담당 ${name(e.payload.task.owner)}, 검토 ${name(e.payload.task.reviewer)})`;
    case 'task.status_changed':
      return `${e.payload.task_id} ${TASK_STATUS_LABEL[e.payload.from]} → ${TASK_STATUS_LABEL[e.payload.to]}: ${e.payload.reason}`;
    case 'task.criterion_updated':
      return `${e.payload.task_id} ${e.payload.criterion_id} → ${CRITERION_LABEL[e.payload.status]}${e.payload.evidence_id ? ` (${e.payload.evidence_id})` : ''}`;
    case 'task.note_added':
      return `${e.payload.task_id} 메모: ${e.payload.text}`;
    case 'lease.granted':
      return `파일 예약 ${e.payload.path} → ${name(e.payload.owner)} (${e.payload.mode === 'write' ? '쓰기' : '읽기'}, ${e.payload.ttl_min}분)`;
    case 'lease.released':
      return `예약 해제 ${e.payload.lease_id}: ${e.payload.reason}`;
    case 'dispatch.state_changed':
      return `지시 ${e.payload.dispatch_id} → ${name(e.payload.employee_id)} ${PURPOSE[e.payload.purpose] ?? e.payload.purpose}: ${e.payload.state}${e.payload.read_only ? ' (읽기 전용)' : ''}`;
    case 'tool.edit_reported':
      return `${name(e.payload.employee_id)} 도구 편집 보고 ${e.payload.path} (${e.payload.evidence_id})`;
    case 'file.changed':
      return `파일 변경 ${e.payload.path} · ${authorText(e.payload.author_status, e.payload.author_id, name)} (${e.payload.evidence_id})`;
    case 'file.author_marked':
      return `사장이 변경 ${e.payload.change_id}를 “내가 수정함”으로 표시`;
    case 'employee.claim':
      return `${name(e.payload.employee_id)} 자기 보고: “${e.payload.text}”`;
    case 'command.started':
      return `Core 실행: ${e.payload.command}`;
    case 'command.finished':
      return `Core 실행 결과: ${e.payload.command} → ${e.payload.summary} (${e.payload.evidence_id})`;
    case 'review.submitted':
      return `${name(e.payload.reviewer)} 검토 ${e.payload.task_id}: ${e.payload.verdict === 'approved' ? '승인' : `반려(재작업 ${e.payload.rework_count}/${e.payload.rework_limit})`}`;
    case 'report.published':
      return `정기 보고 ${e.payload.report_id} 게시`;
    case 'notification.raised':
      return `알림: ${e.payload.title} — ${e.payload.body}`;
    case 'preview.ready':
      return `미리보기 준비: ${e.payload.url}`;
  }
}

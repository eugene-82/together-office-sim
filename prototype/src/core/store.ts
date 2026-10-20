/**
 * 이벤트 저장소(추가 전용 로그 + 투영). 시제품에서 Core 역할을 대신한다.
 * GUI는 subscribe로 상태를 구독만 하며, 구독자가 느리거나 오류가 나도 처리는 계속된다.
 */
import type { AnyEvent, EmployeeId } from '../schema/events';
import type { ProjectionState, Rejection } from '../schema/state';
import { initialState, reduce } from './reducer';

export interface ProcessedRecord {
  seq: number;
  type: string;
  /** 시나리오상 예정 시각(시작 기준 ms) */
  dueMs: number;
  /** 실제 반영한 가상 시각(ms) */
  processedVirtualMs: number;
  /** 예정 시각이 지난 뒤 실제 반영까지 걸린 벽시계 지연(ms) */
  wallLagMs: number;
  rejected: boolean;
}

type Listener = (state: ProjectionState) => void;

export class EventStore {
  state: ProjectionState;
  log: AnyEvent[] = [];
  processed: ProcessedRecord[] = [];
  private listeners = new Set<Listener>();
  private nextSeq = 1;

  constructor(private employeeIds: EmployeeId[]) {
    this.state = initialState(employeeIds);
  }

  reset(): void {
    this.state = initialState(this.employeeIds);
    this.log = [];
    this.processed = [];
    this.nextSeq = 1;
    this.emit();
  }

  /** 이벤트를 로그에 추가하고 투영에 반영한다. 반환: 거부 사유(있으면) */
  append(e: AnyEvent, timing: Omit<ProcessedRecord, 'seq' | 'type' | 'rejected'>): Rejection | undefined {
    // 호출자가 재전송 페이로드를 고쳐도 과거 로그·투영 근거가 바뀌지 않는다.
    const ev = { ...structuredClone(e), seq: this.nextSeq++ } as AnyEvent;
    this.log.push(ev);
    const { state, rejection } = reduce(this.state, ev);
    this.state = state;
    this.processed.push({ seq: ev.seq!, type: ev.type, rejected: !!rejection, ...timing });
    this.emit();
    return rejection;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) {
      try {
        fn(this.state);
      } catch (err) {
        // 시각 계층의 오류가 작업 상태 처리를 멈추지 않게 한다(R-24)
        console.error('[store] 구독자 오류(무시하고 계속):', err);
      }
    }
  }
}

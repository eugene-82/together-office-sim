import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Replayer, ReplayClockInfo } from '../core/replayer';
import type { EventStore } from '../core/store';
import type { ProjectionState } from '../schema/state';

export function useProjection(store: EventStore): ProjectionState {
  return useSyncExternalStore(
    (cb) => {
      const off = store.subscribe(cb);
      return () => {
        off();
      };
    },
    () => store.state,
  );
}

/** 재생 시계(초당 수십 번 갱신)를 화면용으로 4Hz로 줄여 받는다 */
export function useReplayClock(replayer: Replayer | null): ReplayClockInfo | null {
  const [info, setInfo] = useState<ReplayClockInfo | null>(() => replayer?.info() ?? null);
  const latest = useRef<ReplayClockInfo | null>(info);
  useEffect(() => {
    if (!replayer) return;
    latest.current = replayer.info();
    setInfo(latest.current);
    const off = replayer.subscribe((c) => {
      const prev = latest.current;
      latest.current = c;
      // 상태·속도 변화는 즉시 반영
      if (!prev || prev.status !== c.status || prev.speed !== c.speed || prev.cursor === 0 || c.cursor === 0) setInfo(c);
    });
    const h = setInterval(() => setInfo(latest.current), 250);
    return () => {
      off();
      clearInterval(h);
    };
  }, [replayer]);
  return info;
}

export function usePersisted<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`together.proto.${key}`);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = (nv: T) => {
    setV(nv);
    try {
      localStorage.setItem(`together.proto.${key}`, JSON.stringify(nv));
    } catch {
      /* 저장 불가 환경 */
    }
  };
  return [v, set];
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

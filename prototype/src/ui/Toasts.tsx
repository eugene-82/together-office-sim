import { useEffect, useRef, useState } from 'react';
import type { NotificationWork } from '../schema/state';

/** 즉시 알림 토스트(7초 뒤 사라짐). 알림 기록은 사무실 화면·보고 화면에 남는다. */
export function Toasts({ notifications }: { notifications: NotificationWork[] }) {
  const [shown, setShown] = useState<NotificationWork[]>([]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    // 재시작으로 목록이 비면 다시 보여줄 수 있게 초기화
    if (notifications.length === 0) {
      seen.current.clear();
      setShown([]);
      return;
    }
    const fresh = notifications.filter((n) => !seen.current.has(n.id));
    if (!fresh.length) return;
    fresh.forEach((n) => seen.current.add(n.id));
    setShown((s) => [...s, ...fresh]);
    const ids = fresh.map((n) => n.id);
    setTimeout(() => setShown((s) => s.filter((n) => !ids.includes(n.id))), 7000);
  }, [notifications]);
  return (
    <div className="toasts" role="alert">
      {shown.map((n) => (
        <div key={n.id} className={`toast ${n.level}`}>
          <b>{n.title}</b>
          <div>{n.body}</div>
        </div>
      ))}
    </div>
  );
}

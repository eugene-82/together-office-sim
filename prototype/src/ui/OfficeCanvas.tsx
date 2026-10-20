import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { OfficeRenderer } from '../render/officeRenderer';
import type { CompanyConfig } from '../schema/packages';
import type { LoadedCharacter, LoadedOffice } from '../theme/loader';
import type { VisualTarget } from '../visual/director';

export interface OfficeCanvasHandle {
  renderer(): OfficeRenderer | null;
}

interface Props {
  office: LoadedOffice;
  company: CompanyConfig;
  characters: Record<string, LoadedCharacter>;
  targets: VisualTarget[];
  running: boolean;
  reducedMotion: boolean;
}

export const OfficeCanvas = forwardRef<OfficeCanvasHandle, Props>(function OfficeCanvas(p, ref) {
  const host = useRef<HTMLDivElement>(null);
  const [r, setR] = useState<OfficeRenderer | null>(null);
  useImperativeHandle(ref, () => ({ renderer: () => r }), [r]);

  useEffect(() => {
    const renderer = new OfficeRenderer(host.current!, p.office, p.company);
    setR(renderer);
    return () => renderer.destroy();
  }, [p.office, p.company]);

  useEffect(() => {
    if (!r) return;
    for (const [emp, c] of Object.entries(p.characters)) void r.setCharacter(emp, c);
  }, [r, p.characters]);

  useEffect(() => {
    r?.ready().then(() => r.setTargets(p.targets));
  }, [r, p.targets]);

  useEffect(() => {
    r?.setReducedMotion(p.reducedMotion);
  }, [r, p.reducedMotion]);

  useEffect(() => {
    r?.setRunning(p.running);
  }, [r, p.running]);

  return <div className="office-canvas" ref={host} role="img" aria-label="사무실 화면(직원 상태는 오른쪽 목록과 하단 표시줄에 텍스트로도 표시됨)" />;
});

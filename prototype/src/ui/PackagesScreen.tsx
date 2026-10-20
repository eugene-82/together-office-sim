import { useEffect, useMemo, useRef } from 'react';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { CharacterView } from '../render/characterView';
import type { CompanyConfig } from '../schema/packages';
import { characterFor, type LoadedCharacter, type LoadedPackages } from '../theme/loader';
import { MOTION_KEYS, resolveMotion } from '../visual/motion';

const SOURCE_LABEL: Record<string, string> = {
  package: '패키지',
  'package-fallback': '패키지 fallbacks',
  'engine-chain': '엔진 대체 체인',
  builtin: '내장 기본 캐릭터',
};

export function PackagesScreen(p: {
  pkgs: LoadedPackages;
  company: CompanyConfig;
  overrides: Record<string, string>;
  onOverride: (emp: string, ref: string) => void;
  onReset: () => void;
}) {
  const chars = useMemo(() => Object.values(p.pkgs.characters), [p.pkgs.characters]);
  const o = p.pkgs.office;
  return (
    <div className="packages">
      <section>
        <h2>직원 ↔ 캐릭터 패키지</h2>
        <p className="muted">
          직원과 캐릭터는 <code>character_ref</code>로만 연결됩니다(9.2). 여기서 바꾸면 GUI만 다시 그리며, 업무·회의·보고 기록과 재생 중인 이벤트는 그대로입니다. 기본 연결은{' '}
          <code>public/company/company.json</code>, 외형은 각 패키지의 <code>manifest.json</code>이 정합니다.
        </p>
        <table className="grid">
          <thead>
            <tr>
              <th>직원</th>
              <th>연결 도구</th>
              <th>기본 character_ref</th>
              <th>적용 중</th>
            </tr>
          </thead>
          <tbody>
            {p.company.employees.map((e) => (
              <tr key={e.id}>
                <td>
                  <b>{e.display_name}</b>
                </td>
                <td>{e.tool}</td>
                <td>
                  <code>{e.character_ref}</code>
                </td>
                <td>
                  <select value={characterFor(p.pkgs, p.overrides[e.id] ?? e.character_ref).id} onChange={(ev) => p.onOverride(e.id, ev.target.value)} aria-label={`${e.display_name} 캐릭터`}>
                    {chars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.manifest.name} ({c.id})
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button onClick={p.onReset}>회사 설정값으로 되돌리기</button>
      </section>

      <section>
        <h2>모션 미리보기 · 9.4 대체 규칙</h2>
        <p className="muted">각 칸은 요청 모션 키를 해당 패키지로 해석한 결과입니다. 없는 모션은 패키지 fallbacks → 엔진 체인 → 내장 기본 캐릭터 순으로 대체되고, 배지·반투명 표시가 붙습니다.</p>
        <MotionGallery chars={chars} font={o.manifest.fonts?.ui ?? 'sans-serif'} />
        <table className="grid small">
          <thead>
            <tr>
              <th>패키지</th>
              {MOTION_KEYS.map((k) => (
                <th key={k}>
                  <code>{k}</code>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chars.map((c) => (
              <tr key={c.id}>
                <td>
                  <b>{c.manifest.name}</b>
                  <div className="muted">{c.manifest.spritesheet ? '스프라이트 시트' : '임시 도형'}</div>
                </td>
                {MOTION_KEYS.map((k) => {
                  const r = resolveMotion(c.manifest, k);
                  return (
                    <td key={k} className={`src-${r.source}`} title={r.chain.join(' → ')}>
                      {r.source === 'package' ? '✓' : `→ ${r.key}`}
                      <div className="muted">{SOURCE_LABEL[r.source]}</div>
                      {(r.badge || r.alpha || r.teleport) && (
                        <div className="muted">
                          {r.badge ?? ''} {r.alpha ? '반투명' : ''} {r.teleport ? '순간 이동' : ''}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>설치된 패키지와 검증 결과</h2>
        <ul className="pkg-list">
          <li>
            <b>{o.manifest.name}</b> <code>{o.id}@{o.manifest.version}</code> 사무실 테마 · <span className={`chip ${o.safeMode ? 'danger' : 'ok'}`}>{o.safeMode ? '테마 실패 · 안전 모드' : '적용 중'}</span>
            <Issues v={o.validation} />
          </li>
          {chars.map((c) => (
            <li key={c.id}>
              <b>{c.manifest.name}</b> <code>{c.id}@{c.manifest.version}</code> · {c.path} <span className="chip ok">검증 통과</span>
              <Issues v={c.validation} />
            </li>
          ))}
          {p.pkgs.rejected.map((r) => (
            <li key={r.path} className="rejected">
              <b>{r.id}</b> · {r.path} <span className="chip danger">설치 거부·격리</span>
              <Issues v={r.validation} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Issues({ v }: { v: { errors: string[]; warnings: string[] } }) {
  if (!v.errors.length && !v.warnings.length) return null;
  return (
    <ul className="issues-list">
      {v.errors.map((e, i) => (
        <li key={`e${i}`} className="err">
          오류: {e}
        </li>
      ))}
      {v.warnings.map((w, i) => (
        <li key={`w${i}`} className="warn">
          경고: {w}
        </li>
      ))}
    </ul>
  );
}

const CELL_W = 84;
const CELL_H = 104;
const LABEL_W = 120;

function MotionGallery({ chars, font }: { chars: LoadedCharacter[]; font: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const app = new Application();
    let dead = false;
    const views: CharacterView[] = [];
    const init = app
      .init({ width: LABEL_W + CELL_W * MOTION_KEYS.length, height: 24 + CELL_H * chars.length, background: '#fbfaf6', antialias: true, resolution: Math.min(2, devicePixelRatio || 1), autoDensity: true })
      .then(async () => {
        if (dead) return;
        host.current?.appendChild(app.canvas);
        const style = (size: number, bold = false) => new TextStyle({ fontFamily: font, fontSize: size, fill: '#3b352c', fontWeight: bold ? 'bold' : 'normal' });
        MOTION_KEYS.forEach((k, i) => {
          const t = new Text({ text: k, style: style(11, true), resolution: 2 });
          t.anchor.set(0.5, 0);
          t.position.set(LABEL_W + i * CELL_W + CELL_W / 2, 4);
          app.stage.addChild(t);
        });
        for (let r = 0; r < chars.length; r++) {
          const c = chars[r];
          const label = new Text({ text: c.manifest.name.replace(/\(.*\)/, ''), style: style(11, true), resolution: 2 });
          label.position.set(6, 24 + r * CELL_H + CELL_H / 2 - 8);
          app.stage.addChild(label);
          const line = new Graphics().rect(0, 24 + r * CELL_H, LABEL_W + CELL_W * MOTION_KEYS.length, 1).fill('#e2dccf');
          app.stage.addChild(line);
          for (let i = 0; i < MOTION_KEYS.length; i++) {
            const cell = new Container();
            cell.position.set(LABEL_W + i * CELL_W + CELL_W / 2, 24 + r * CELL_H + CELL_H - 14);
            const v = new CharacterView();
            await v.setCharacter(c);
            if (dead) return;
            const res = v.setMotion(MOTION_KEYS[i]);
            cell.alpha = res?.alpha ?? 1;
            cell.addChild(v);
            if (res?.badge) {
              const b = new Text({ text: res.badge, style: style(14), resolution: 2 });
              b.position.set(10, -76);
              cell.addChild(b);
            }
            app.stage.addChild(cell);
            views.push(v);
          }
        }
        app.ticker.add((t) => views.forEach((v) => v.tick(t.deltaMS, false)));
      });
    return () => {
      dead = true;
      // true는 Pixi 전역 자원까지 해제하므로 함께 실행 중인 사무실을 깨뜨린다.
      init.then(() => app.destroy({ removeView: true }, { children: true }));
    };
  }, [chars, font]);
  return <div className="gallery" ref={host} role="img" aria-label="캐릭터별 모션 미리보기" />;
}

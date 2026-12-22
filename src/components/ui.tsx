import { useEffect, useRef, useState, type ReactNode } from 'react';
import { sound } from '../services/audio';

export function Btn(p: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'gold' | 'plain'; small?: boolean; disabled?: boolean; title?: string; className?: string; type?: 'button' | 'submit' }) {
  return (
    <button type={p.type ?? 'button'} title={p.title} disabled={p.disabled}
      className={`btn btn-${p.kind ?? 'plain'} ${p.small ? 'btn-sm' : ''} ${p.className ?? ''}`}
      onClick={() => { sound.unlock(); sound.click(); p.onClick?.(); }}>
      {p.children}
    </button>
  );
}

export function Modal(p: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [p.onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div className={`modal ${p.wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={p.title} tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <h2>{p.title}</h2>
          <button className="icon-btn" onClick={p.onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{p.children}</div>
        {p.footer && <div className="modal-foot">{p.footer}</div>}
      </div>
    </div>
  );
}

export function Toggle(p: { label: ReactNode; value: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  return (
    <label className={`row-field toggle ${p.disabled ? 'disabled' : ''}`}>
      <span className="field-label">{p.label}{p.hint && <small>{p.hint}</small>}</span>
      <button type="button" role="switch" aria-checked={p.value} disabled={p.disabled} className={`switch ${p.value ? 'on' : ''}`}
        onClick={() => { sound.click(); p.onChange(!p.value); }}>
        <span className="knob" /><span className="switch-text">{p.value ? 'On' : 'Off'}</span>
      </button>
    </label>
  );
}

export function Select<T extends string | number>(p: { label: ReactNode; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hint?: string; disabled?: boolean }) {
  return (
    <label className={`row-field ${p.disabled ? 'disabled' : ''}`}>
      <span className="field-label">{p.label}{p.hint && <small>{p.hint}</small>}</span>
      <select value={String(p.value)} disabled={p.disabled} onChange={(e) => {
        const o = p.options.find((x) => String(x.value) === e.target.value);
        if (o) p.onChange(o.value);
      }}>
        {p.options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function Num(p: { label: ReactNode; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; hint?: string; suffix?: string; disabled?: boolean }) {
  const [txt, setTxt] = useState(String(p.value));
  useEffect(() => setTxt(String(p.value)), [p.value]);
  const commit = (s: string) => {
    let v = Number(s);
    if (!Number.isFinite(v)) v = p.value;
    v = Math.min(p.max, Math.max(p.min, v));
    p.onChange(v); setTxt(String(v));
  };
  const step = p.step ?? 1;
  return (
    <label className={`row-field ${p.disabled ? 'disabled' : ''}`}>
      <span className="field-label">{p.label}{p.hint && <small>{p.hint}</small>}</span>
      <span className="num">
        <button type="button" disabled={p.disabled} aria-label="Less" onClick={() => commit(String(Math.round((p.value - step) * 100) / 100))}>−</button>
        <input inputMode="decimal" value={txt} disabled={p.disabled} onChange={(e) => setTxt(e.target.value)} onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); }} />
        <button type="button" disabled={p.disabled} aria-label="More" onClick={() => commit(String(Math.round((p.value + step) * 100) / 100))}>+</button>
        {p.suffix && <em>{p.suffix}</em>}
      </span>
    </label>
  );
}

export function Seg<T extends string | number>(p: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === p.value} title={o.title}
          className={o.value === p.value ? 'on' : ''} onClick={() => { sound.click(); p.onChange(o.value); }}>{o.label}</button>
      ))}
    </div>
  );
}

export function Section(p: { title: string; children: ReactNode; open?: boolean; desc?: string }) {
  const [open, setOpen] = useState(p.open ?? false);
  return (
    <section className={`fold ${open ? 'open' : ''}`}>
      <button type="button" className="fold-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{p.title}</span>{p.desc && <small>{p.desc}</small>}<span className="chev">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="fold-body">{p.children}</div>}
    </section>
  );
}

/** Simple windowed list: renders only the rows on screen, so thousands of words stay smooth. */
export function VirtualList<T>(p: { items: T[]; rowHeight: number; height: number; render: (item: T, i: number) => ReactNode; empty?: ReactNode; className?: string }) {
  const [top, setTop] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; setTop(0); }, [p.items]);
  if (!p.items.length) return <div className="vlist-empty">{p.empty ?? 'Nothing here yet.'}</div>;
  const start = Math.max(0, Math.floor(top / p.rowHeight) - 5);
  const end = Math.min(p.items.length, Math.ceil((top + p.height) / p.rowHeight) + 5);
  return (
    <div ref={ref} className={`vlist ${p.className ?? ''}`} style={{ height: p.height }} onScroll={(e) => setTop((e.target as HTMLDivElement).scrollTop)}>
      <div style={{ height: p.items.length * p.rowHeight, position: 'relative' }}>
        {p.items.slice(start, end).map((it, k) => (
          <div key={start + k} className="vrow" style={{ position: 'absolute', top: (start + k) * p.rowHeight, height: p.rowHeight, left: 0, right: 0 }}>
            {p.render(it, start + k)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Tabs<T extends string>(p: { value: T; tabs: { id: T; label: ReactNode }[]; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {p.tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === p.value} className={t.id === p.value ? 'on' : ''} onClick={() => { sound.click(); p.onChange(t.id); }}>{t.label}</button>
      ))}
    </div>
  );
}

export function fmtTime(ms: number) {
  if (!Number.isFinite(ms)) return '∞';
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function Screen(p: { title: string; onBack?: () => void; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={`screen ${p.className ?? ''}`}>
      <header className="screen-head">
        {p.onBack && <button className="back-btn" onClick={() => { sound.click(); p.onBack!(); }} aria-label="Back">← Back</button>}
        <h1>{p.title}</h1>
        <div className="head-actions">{p.actions}</div>
      </header>
      <div className="screen-body">{p.children}</div>
    </div>
  );
}

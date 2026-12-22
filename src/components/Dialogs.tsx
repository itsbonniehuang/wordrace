import { useEffect, useRef, useState } from 'react';
import { useUI } from '../state/ui';
import { Btn, Modal } from './ui';

/** In-page confirm / prompt / "copy this text" dialogs. Browser dialogs are blocked in sandboxed frames. */
export function Dialogs() {
  const d = useUI((s) => s.dialog);
  const close = useUI((s) => s.closeDialog);
  const toast = useUI((s) => s.toast);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setValue(d?.value ?? '');
    if (d?.kind === 'prompt') setTimeout(() => inputRef.current?.select(), 30);
  }, [d]);
  if (!d) return null;

  if (d.kind === 'confirm') {
    return (
      <Modal title={d.title} onClose={() => close(false)}
        footer={<><Btn onClick={() => close(false)}>Cancel</Btn><Btn kind={d.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{d.danger ? 'Delete' : 'OK'}</Btn></>}>
        {d.text && <p>{d.text}</p>}
      </Modal>
    );
  }
  if (d.kind === 'prompt') {
    return (
      <Modal title={d.title} onClose={() => close(null)}
        footer={<><Btn onClick={() => close(null)}>Cancel</Btn><Btn kind="primary" onClick={() => close(value.trim() || null)}>OK</Btn></>}>
        <form onSubmit={(e) => { e.preventDefault(); close(value.trim() || null); }}>
          <input ref={inputRef} className="text-input" value={value} onChange={(e) => setValue(e.target.value)} aria-label={d.title} style={{ width: '100%' }} />
        </form>
      </Modal>
    );
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(d.value ?? ''); toast('Copied!', 'ok'); }
    catch { toast('Select the text and copy it.', 'info'); }
  };
  return (
    <Modal title={d.title} wide onClose={() => close(null)}
      footer={<><Btn onClick={() => close(null)}>Close</Btn><Btn kind="primary" onClick={copy}>Copy</Btn></>}>
      {d.filename && <p className="muted small">Copy this and paste it into a file named {d.filename}.</p>}
      <textarea readOnly value={d.value} rows={12} style={{ width: '100%', fontFamily: 'monospace', fontSize: 13 }}
        onFocus={(e) => e.currentTarget.select()} aria-label={d.title} />
    </Modal>
  );
}

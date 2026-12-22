/** Custom word lists: type, paste or import (TXT / CSV / JSON). Used as Bonus Words, extra words, only words, or practice boards. */
import { useState } from 'react';
import { Btn, Modal, Screen } from '../components/ui';
import { useApp, uid } from '../state/app';
import { useUI } from '../state/ui';
import { engine } from '../services/engine';
import { downloadText, pickFile } from '../services/storage';
import type { CustomWordList } from '../game/dictionary';

const STARTERS: Record<string, string> = {
  'Shopping & Money': 'money cash coin price shop store sale buy sell pay paid cost cheap bill bank card change market order receipt spend save gift bag cart deal',
  'School Life': 'school class teacher student lesson book note test exam pen pencil desk paper read write learn study homework friend lunch break subject art music sport',
  Animals: 'cat dog bird fish horse cow pig sheep goat duck hen lion tiger bear wolf fox deer mouse rat rabbit frog snake whale shark eagle owl bee ant',
  Food: 'bread rice meat fish egg milk cheese apple orange banana grape pear cake tea coffee soup salad pasta pizza sugar salt honey butter bean corn nut',
  Travel: 'trip travel plane train bus car ship hotel ticket map road city town beach sea river lake island tour guide pass bag visit airport station',
  Sports: 'ball game team goal win lose play run swim ride race match score coach golf tennis soccer track field kick throw catch jump sport medal',
  'Unit 1 Words': '', 'Unit 2 Words': '', 'My Vocabulary': '',
};

export function parseWords(text: string, kind: 'txt' | 'csv' | 'json' = 'txt'): string[] {
  let raw: string[] = [];
  if (kind === 'json') {
    const d = JSON.parse(text);
    raw = Array.isArray(d) ? d.map(String) : Array.isArray(d?.words) ? d.words.map(String) : [];
  } else if (kind === 'csv') {
    raw = text.split(/\r?\n/).map((l) => l.split(',')[0].replace(/^"|"$/g, ''));
  } else raw = text.split(/[\s,;]+/);
  return [...new Set(raw.map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{2,}$/.test(w)))].sort();
}

export function ListsScreen() {
  const ui = useUI();
  const app = useApp();
  const [edit, setEdit] = useState<CustomWordList | null>(null);
  const [text, setText] = useState('');
  const open = (l: CustomWordList) => { setEdit(l); setText(l.words.join('\n')); };
  const words = edit ? parseWords(text) : [];
  const unknown = words.filter((w) => !engine.dict?.entries.has(w));
  const bad = edit ? text.split(/[\s,;]+/).filter((w) => w && !/^[a-zA-Z]{2,}$/.test(w)) : [];
  const importInto = async () => {
    const txt = await pickFile('.txt,.csv,.json');
    if (txt === null) return;
    try {
      const kind = txt.trim().startsWith('[') || txt.trim().startsWith('{') ? 'json' : txt.includes(',') && txt.includes('\n') ? 'csv' : 'txt';
      const w = parseWords(txt, kind);
      setText((t) => [...new Set([...parseWords(t), ...w])].join('\n'));
      ui.toast(`${w.length} words added.`, 'ok');
    } catch { ui.toast("We couldn't open this file.", 'bad'); }
  };
  return (
    <Screen title="Word Lists" onBack={ui.back} actions={<Btn small kind="primary" onClick={() => open({ id: uid(), name: 'My Vocabulary', words: [] })}>+ New List</Btn>}>
      <p className="muted">Use your lists in the game setup: Words → Custom Words. Bonus Words is best for class: all words still count, and your words give extra points.</p>
      <div className="list-cards">
        {app.lists.map((l) => (
          <div className="panel list-card" key={l.id}>
            <b>{l.name}</b><small>{l.words.length} words</small>
            <p className="muted small">{l.words.slice(0, 12).join(', ')}{l.words.length > 12 ? '…' : ''}</p>
            <div className="row gap wrap">
              <Btn small onClick={() => open(l)}>Edit</Btn>
              <Btn small onClick={() => downloadText(`${l.name.replace(/[^\w-]+/g, '_')}.txt`, l.words.join('\n'))}>Export TXT</Btn>
              <Btn small onClick={() => downloadText(`${l.name.replace(/[^\w-]+/g, '_')}.json`, JSON.stringify({ name: l.name, words: l.words }, null, 1), 'application/json')}>Export JSON</Btn>
              <Btn small kind="danger" onClick={async () => { if (await useUI.getState().ask(`Delete "${l.name}"?`, { danger: true })) app.deleteList(l.id); }}>Delete</Btn>
            </div>
          </div>
        ))}
      </div>
      <h3>Start from a Topic</h3>
      <div className="row gap wrap">
        {Object.entries(STARTERS).map(([name, w]) => <Btn key={name} small onClick={() => open({ id: uid(), name, words: parseWords(w) })}>{name}</Btn>)}
      </div>
      {edit && (
        <Modal title="Edit Word List" wide onClose={() => setEdit(null)} footer={<>
          <Btn onClick={importInto}>Import TXT / CSV / JSON</Btn>
          <Btn kind="primary" onClick={() => { app.saveList({ ...edit, words }); setEdit(null); ui.toast('Word list saved.', 'ok'); }} disabled={!words.length}>Save</Btn>
        </>}>
          <label className="row-field"><span className="field-label">List Name</span><input value={edit.name} maxLength={30} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
          <p className="muted small">Type or paste words. One word on each line, or with spaces or commas.</p>
          <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} aria-label="Words" />
          <p><b>{words.length}</b> words.</p>
          {words.length > 0 && words.length < 30 && <p className="note">This word list is small. Try adding more words.</p>}
          {bad.length > 0 && <p className="note">We can't use: {bad.slice(0, 10).join(', ')}. Use only letters A–Z.</p>}
          {unknown.length > 0 && <p className="note">Not in our word list: {unknown.slice(0, 15).join(', ')}{unknown.length > 15 ? '…' : ''}. These words count only with "Add to All Words" or "Only My Words".</p>}
        </Modal>
      )}
    </Screen>
  );
}

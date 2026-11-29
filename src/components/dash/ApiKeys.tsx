import { Eye, EyeOff, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { INTEGRATIONS, keySource, keyTail, setKey, type Integration } from '../../lib/integrations';
import { toast } from '../../store/workspace';
import { Badge, Btn } from './kit';

function KeyRow({ item }: { item: Integration }) {
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [, bump] = useState(0);
  const source = keySource(item.id);
  const save = () => { setKey(item.id, value); setValue(''); setShow(false); bump((n) => n + 1); toast('ok', `${item.label} key saved in this browser`); };
  const clear = () => { setKey(item.id, ''); setValue(''); bump((n) => n + 1); toast('ok', `${item.label} key removed`); };
  const inputId = `key-${item.id}`;
  return (
    <div className="border-b border-white/[0.06] py-4 last:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <label htmlFor={inputId} className="text-sm font-medium text-white">{item.label}</label>
          <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{item.purpose}</span>
        </div>
        {source === 'none' ? <Badge tone="slate">Not set</Badge> : <Badge tone="emerald">{source === 'env' ? 'From .env' : 'Saved in browser'} · …{keyTail(item.id)}</Badge>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <input id={inputId} type={show ? 'text' : 'password'} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && value.trim()) save(); }}
            placeholder={source === 'none' ? 'Paste API key' : 'Paste a new key to replace'} autoComplete="off" spellCheck={false} maxLength={300}
            className="w-full rounded-lg border border-white/10 bg-ink/60 py-2 pl-3 pr-10 font-mono text-xs text-slate-100 shadow-inner transition placeholder:font-sans placeholder:text-slate-500 hover:border-white/20 focus:border-cyan-echo/60 focus:outline-none focus:ring-2 focus:ring-cyan-echo/25" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? `Hide ${item.label} key` : `Show ${item.label} key`} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:text-slate-200">
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        <Btn variant="primary" size="sm" disabled={!value.trim()} onClick={save}>Save</Btn>
        <Btn size="sm" disabled={keySource(item.id) !== 'browser'} onClick={clear}>Remove</Btn>
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500">
        <a href={item.getKeyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-cyan-echo hover:underline">Get a key<ExternalLink size={11} aria-hidden /><span className="sr-only"> for {item.label}, opens in a new tab</span></a>
        <span className="font-mono">{item.envVar}</span>
        {item.note && <span className="text-amber-300/90">{item.note}</span>}
      </p>
    </div>
  );
}

export function ApiKeys() {
  return (
    <div>
      {INTEGRATIONS.map((i) => <KeyRow key={i.id} item={i} />)}
      <p className="mt-3 text-xs leading-relaxed text-slate-500">Keys are stored only in this browser and are never included in workspace exports. Anyone using this browser profile can read them, so do not use shared computers. A key saved here takes priority over one in <span className="font-mono">.env</span>.</p>
    </div>
  );
}

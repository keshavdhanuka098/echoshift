import { Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { ApiKeys } from '../components/dash/ApiKeys';
import { Btn, Input, Modal, PageHeader, Panel, Select } from '../components/dash/kit';
import { download } from '../lib/forensics/format';
import type { WRoute } from '../hooks/useWorkspaceRoute';
import { exportWorkspace, importWorkspace, resetWorkspace, toast, updateSettings, useWS } from '../store/workspace';

export default function Settings({ route }: { route: WRoute }) {
  void route;
  const { settings: st, investigations, evidence } = useWS();
  const [confirm, setConfirm] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(st.analystName), [role, setRole] = useState(st.analystRole);
  const row = 'flex items-center justify-between gap-4 border-b border-white/5 py-3 last:border-0';
  const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? 'bg-cyan-echo' : 'bg-white/15'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} /></button>
  );
  return (
    <>
      <PageHeader title="Settings" sub="Preferences and workspace data. Everything is stored in this browser; there is no server account." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Analyst profile" eyebrow="Identity">
          <div className="space-y-4"><Input label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /><Input label="Role" value={role} onChange={(e) => setRole(e.target.value)} maxLength={60} />
            <Btn variant="primary" disabled={!name.trim() || (name === st.analystName && role === st.analystRole)} onClick={() => { updateSettings({ analystName: name.trim(), analystRole: role.trim() }); toast('ok', 'Profile saved'); }}>Save profile</Btn>
            <p className="text-xs text-slate-500">Used as the owner of new investigations and as the author of confirmed findings.</p></div>
        </Panel>
        <Panel title="Display" eyebrow="Preferences">
          <div className={row}><div><p className="text-sm text-white">Time display</p><p className="text-xs text-slate-500">Applies to all timestamps in the workspace</p></div>
            <div className="w-36"><Select aria-label="Time display" value={st.tz} onChange={(e) => updateSettings({ tz: e.target.value as 'utc' | 'local' })}><option value="utc">UTC</option><option value="local">Local time</option></Select></div></div>
          <div className={row}><div><p className="text-sm text-white">Simulated live activity feed</p><p className="text-xs text-slate-500">Demo stream on the Overview page</p></div><Toggle on={st.liveFeed} onChange={(v) => updateSettings({ liveFeed: v })} label="Live feed" /></div>
          <div className={row}><div><p className="text-sm text-white">Compact tables</p><p className="text-xs text-slate-500">Tighter row spacing</p></div><Toggle on={st.compact} onChange={(v) => updateSettings({ compact: v })} label="Compact tables" /></div>
        </Panel>
        <Panel title="Integrations and API keys" eyebrow="Connections" className="lg:col-span-2"><ApiKeys /></Panel>
        <Panel title="Workspace data" eyebrow="Backup & reset" className="lg:col-span-2">
          <p className="mb-4 text-sm text-slate-400">{investigations.length} investigations · {evidence.length} evidence files ({evidence.filter((e) => !e.isDemo).length} uploaded by you). Demo cases are regenerated on every load and are labelled as demo data.</p>
          <div className="flex flex-wrap gap-3">
            <Btn onClick={() => { download(`echoshift-workspace-${new Date().toISOString().slice(0, 10)}.json`, exportWorkspace(), 'application/json'); toast('ok', 'Workspace exported'); }}><Download size={15} />Export workspace</Btn>
            <Btn onClick={() => file.current?.click()}><Upload size={15} />Import workspace</Btn>
            <input ref={file} type="file" accept="application/json,.json" hidden aria-label="Import workspace file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const err = await importWorkspace(await f.text()); toast(err ? 'error' : 'ok', err ?? 'Workspace imported'); }} />
            <Btn onClick={() => void resetWorkspace('demo')}><RotateCcw size={15} />Restore demo cases</Btn>
            <Btn variant="danger" onClick={() => setConfirm(true)}><Trash2 size={15} />Clear all my data</Btn>
          </div>
        </Panel>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Clear all workspace data?">
        <p className="text-sm text-slate-300">This deletes your investigations, uploaded evidence, findings, notes and settings from this browser, and restores the demo cases. Export first if you need a backup.</p>
        <div className="mt-6 flex justify-end gap-2"><Btn onClick={() => setConfirm(false)}>Cancel</Btn><Btn variant="danger" onClick={() => { setConfirm(false); void resetWorkspace('all'); }}>Clear everything</Btn></div>
      </Modal>
    </>
  );
}

import { useState } from 'react';
import { Btn, Input, Modal, Select, Textarea } from '../components/dash/kit';
import { SEVERITY_ORDER, STATUS_LABEL, STATUSES } from '../lib/forensics/sources';
import type { InvStatus, Severity } from '../lib/forensics/types';
import { go } from '../hooks/useWorkspaceRoute';
import { createInvestigation } from '../store/workspace';

export function NewInvestigationModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState(''), [desc, setDesc] = useState(''), [sev, setSev] = useState<Severity>('medium'), [status, setStatus] = useState<InvStatus>('open'), [tags, setTags] = useState('');
  const [touched, setTouched] = useState(false);
  const err = title.trim().length < 4 ? 'Enter a title of at least 4 characters.' : title.length > 120 ? 'Title must be 120 characters or fewer.' : '';
  const reset = () => { setTitle(''); setDesc(''); setSev('medium'); setStatus('open'); setTags(''); setTouched(false); };
  const close = () => { reset(); onClose(); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setTouched(true);
    if (err) return;
    const id = createInvestigation({ title: title.trim(), description: desc.trim(), severity: sev, status, tags: tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8) });
    reset(); onClose(); go('investigations', id);
  };
  return (
    <Modal open={open} onClose={close} title="New investigation">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <Input label="Title *" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Unexpected admin login on payroll DB" aria-invalid={touched && !!err} aria-describedby="title-err" maxLength={140} />
          {touched && err && <p id="title-err" role="alert" className="mt-1 text-xs text-rose-300">{err}</p>}
        </div>
        <Textarea label="Description" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What was reported, and by whom?" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Severity" value={sev} onChange={(e) => setSev(e.target.value as Severity)}>{SEVERITY_ORDER.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</Select>
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as InvStatus)}>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>
        </div>
        <Input label="Tags (comma separated)" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="auth, finance" />
        <div className="flex justify-end gap-2 pt-2"><Btn onClick={close}>Cancel</Btn><Btn type="submit" variant="primary">Create investigation</Btn></div>
      </form>
    </Modal>
  );
}

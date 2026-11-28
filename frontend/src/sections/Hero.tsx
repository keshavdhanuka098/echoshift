import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Button } from '../components/ui';
import { navigate, scrollToId } from '../hooks/useRoute';
import { sha256Hex } from '../lib/engine';
import { FAKE_REF, FILES } from '../lib/forensics/demo';
import { SOURCE_LABEL } from '../lib/forensics/sources';
import type { SourceKind } from '../lib/forensics/types';

/** The hero preview is the bundled demo case INV-2026-1152. Hashes are computed in the browser from the same log text the workspace ingests. */
const CASE_ID = 'INV-2026-1152';
const KIND: Record<string, SourceKind> = { ACC: 'access_control', VPN: 'vpn', DB: 'database', AUD: 'audit' };
const kindOf = (id: string): SourceKind => KIND[id.split('-')[2]] ?? 'unknown';

interface Row { id: string; file: string; source: string; hash: string; ok: boolean }

function useCaseHashes() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all((FILES[CASE_ID] ?? []).map(async (f) => {
      const hash = await sha256Hex(f.text);
      const ref = f.ref === 'mismatch' ? FAKE_REF : hash;
      return { id: f.id, file: f.name, source: SOURCE_LABEL[kindOf(f.id)], hash, ok: hash === ref } satisfies Row;
    })).then((r) => { if (live) setRows(r); }).catch(() => { if (live) setErr(true); });
    return () => { live = false; };
  }, []);
  return { rows, err };
}

const FINDINGS = [
  { tag: 'AUDIT GAP', tone: 'text-rose-300 border-rose-500/40', ev: 'EV-1152-AUD · EV-1152-DB', text: 'Audit sequence jumps 1180 → 1203 across UPDATE #4471 (seq 5521, 02:15:30.115Z). No audit entry exists for the change.' },
  { tag: 'ACCESS ≠ REMOTE', tone: 'text-amber-300 border-amber-400/40', ev: 'EV-1152-ACC · EV-1152-VPN', text: 'Badge #2291 (e.lindqvist) accepted at Door 3B 02:14:07Z while a VPN session from 203.0.113.58 has been open since 02:09:41Z.' },
  { tag: 'LOG INTEGRITY', tone: 'text-rose-300 border-rose-500/40', ev: 'EV-1152-VPN', text: 'vpn-gw-1.log does not match its reference hash and was rotated early at 02:41:02Z (scheduled 03:00).' },
];

export function Hero() {
  const { rows, err } = useCaseHashes();
  const bad = rows?.filter((r) => !r.ok).length ?? 0;
  return (
    <section className="relative overflow-hidden border-b border-white/[0.09] pt-24">
      <div className="grid-bg absolute inset-0" aria-hidden />
      <div className="relative mx-auto grid w-full max-w-7xl gap-12 px-5 pb-16 pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:pb-24 lg:pt-16">
        <div>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-cyan-echo">
            <span aria-hidden className="h-px w-8 bg-steel/70" />Digital forensic intelligence
          </motion.p>
          <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.05 }}
            className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight text-slate-100 md:text-[52px]">
            Every system has a version of events.<br /><span className="text-cyan-echo">Find where they disagree.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-400">
            ECHOSHIFT ingests logs from authentication, application, network, database, audit and access-control systems, cross-examines their claims,
            verifies each file&apos;s SHA-256 integrity and reconstructs what actually happened, with every conclusion traced back to a source record.
          </motion.p>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-8 flex flex-wrap gap-3">
            <Button onClick={() => navigate('investigate')}>Launch Investigation →</Button>
            <Button variant="ghost" onClick={() => scrollToId('engine')}>How it works</Button>
          </motion.div>
          <dl className="mt-12 grid max-w-xl grid-cols-1 gap-px overflow-hidden rounded border border-white/[0.09] bg-white/[0.09] sm:grid-cols-3">
            {[['Input formats', 'JSONL · CSV · key=value · plain text'], ['Integrity', 'SHA-256 per file, checked against a reference'], ['Storage', 'Local to this browser workspace']].map(([k, v]) => (
              <div key={k} className="bg-ink p-3"><dt className="ev-label">{k}</dt><dd className="mt-1.5 text-xs leading-snug text-slate-300">{v}</dd></div>
            ))}
          </dl>
        </div>

        <motion.figure initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15 }} className="brackets m-0 self-start border border-white/[0.12] bg-surface"
          aria-label={`Evidence analysis preview of demo case ${CASE_ID}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.09] px-4 py-2.5">
            <span className="font-mono text-[11px] text-slate-200">{CASE_ID}</span>
            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
              <span className="border border-amber-400/40 px-1.5 py-0.5 text-amber-300">Demo case</span>
              <span className="border border-rose-500/40 px-1.5 py-0.5 text-rose-300">Critical</span>
              <span className="border border-white/15 px-1.5 py-0.5 text-slate-400">Escalated</span>
            </span>
          </div>
          <p className="border-b border-white/[0.09] px-4 py-2.5 text-[13px] text-slate-200">Early log rotation: Finance DB record #4471</p>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left">
              <thead><tr className="border-b border-white/[0.09]"><th className="ev-label px-4 py-2 font-normal">Evidence</th><th className="ev-label px-2 py-2 font-normal">Source</th><th className="ev-label px-2 py-2 font-normal">SHA-256</th><th className="ev-label px-4 py-2 text-right font-normal">Integrity</th></tr></thead>
              <tbody>
                {(rows ?? []).map((r) => (
                  <tr key={r.id} className="border-b border-white/[0.06] last:border-0">
                    <td className="px-4 py-2"><span className="ev-id block">{r.id}</span><span className="block font-mono text-[10px] text-slate-500">{r.file}</span></td>
                    <td className="px-2 py-2 text-xs text-slate-300">{r.source}</td>
                    <td className="px-2 py-2 font-mono text-[11px] text-slate-400" title={r.hash}>{r.hash.slice(0, 8)}…{r.hash.slice(-6)}</td>
                    <td className="px-4 py-2 text-right"><span className={`font-mono text-[10px] uppercase tracking-wider ${r.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{r.ok ? '✓ Verified' : '✕ Mismatch'}</span></td>
                  </tr>
                ))}
                {!rows && (
                  <tr><td colSpan={4} className="px-4 py-6 font-mono text-[11px] text-slate-500" role="status">
                    {err ? 'Hashing requires a secure (HTTPS or localhost) context.' : 'Computing SHA-256 fingerprints…'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="border-t border-white/[0.09] px-4 py-2.5"><p className="ev-label">Cross-source findings</p></div>
          <ul className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {FINDINGS.map((f) => (
              <li key={f.tag} className="grid gap-1 px-4 py-3 sm:grid-cols-[116px_1fr] sm:gap-4">
                <span className={`self-start border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${f.tone}`}>{f.tag}</span>
                <span><span className="block text-[13px] leading-snug text-slate-300">{f.text}</span><span className="mt-1 block font-mono text-[10px] text-slate-500">{f.ev}</span></span>
              </li>
            ))}
          </ul>
          <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.09] bg-ink/60 px-4 py-2 font-mono text-[10px] text-slate-500">
            <span>{rows ? `${rows.length - bad} verified · ${bad} mismatch` : 'Awaiting hashes'}</span>
            <span>Bundled demo data · hashes computed in your browser</span>
          </figcaption>
        </motion.figure>
      </div>
    </section>
  );
}

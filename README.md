# ECHOSHIFT — Part 1 + Part 2

```
npm install
npm run typecheck
npm test          # parser + consistency-engine unit tests (vitest)
npm run dev       # http://localhost:5173
npm run build
```

## Routes (hash-based)
`#/` landing (Part 1, unchanged) → **Launch Investigation** → `#/investigate/<view>/<param>`

Views: `overview` · `investigations[/<id>]` · `evidence[/<evidenceId>[/<eventId>]]` · `consistency` · `timeline` · `graph` · `lab` · `assistant` · `reports` · `settings`

## There is no backend
Part 1 shipped no server, so Part 2 is fully client-side:
- **Real**: log parsing (JSONL / CSV / key=value / syslog / plain), source identification, SHA-256 of raw bytes, reference-hash comparison (`file.log.sha256` sidecars supported), contradiction engine, graph + timeline derivation, persistence (localStorage), JSON/Markdown export.
- **Demo data** (labelled in the UI): 4 seeded cases (INV-2026-1147 is the login scenario), the "live activity" feed on Overview, and the pre-seeded analyst confirmation on INV-2026-1152.
- **PDF export**: no server-side PDF service exists, so it uses the browser's print-to-PDF on a print-styled report sheet.
- **AI Forensic Assistant**: rules-based, answers only from engine output. No LLM is connected.

## Engine guarantees
`src/lib/forensics/consistency.ts` can emit `consistent`, `inconsistent` or `suspicious` (needs ≥2 independent manipulation indicators). It never emits "confirmed attack". Confirmation is a separate analyst action requiring a rationale and ≥2 evidence files. Scores are heuristic, not calibrated probabilities, and the UI says so.

## Part 1 changes
Only two behaviour-neutral TypeScript fixes (`Logo.tsx`, `Sections.tsx`: framer-motion `pathLength` typing) so `npm run build` passes, plus `Workspace.tsx` replaced (it was the Part 2 placeholder) and CSS appended to `index.css`.

## Part 3 — rare features

| View | Route | What it does |
|---|---|---|
| What-If Lab | `#/investigate/lab` | Four competing hypotheses (legit + delayed logging, record manipulation, data-layer modification, incomplete collection) tested against the case. Each lists supporting / contradicting / missing evidence, expected observations, alternatives and next tests. Switching hypotheses re-colours the evidence graph and timeline; analyst findings re-score live. |
| Evidence DNA | `#/investigate/dna` | Hash-derived visual identity, real SHA-256 (file, per-line, case manifest), re-verification, check-another-copy, provenance, correlations, lineage (collection → normalisation → correlation → investigation), metadata history. |
| Attack Reversal | `#/investigate/reversal` | Pick a suspicious event, walk back through records sharing a user/session/device/record/address. Direct vs inferred links, first suspicious event, entry-point candidate, related users/devices/services, subsequent activity, "distrust this file" dependency analysis. |
| AI Forensic Assistant | `#/investigate/assistant` | Every statement cites evidence records. Simulated rules by default (labelled). Optional HTTP backend. |
| Reports | `#/investigate/reports` | Nine-section report rendered as sheet, Markdown, JSON and a real client-side PDF (jsPDF, lazy-loaded). |
| Command palette | `Ctrl/⌘+K` | Navigate, act, switch case, search evidence and events. `?` lists shortcuts. |

**Scores are simulated.** Hypothesis scores are hand-weighted heuristics normalised across four explanations with a uniform prior. They are not calibrated probabilities and the UI says so wherever they appear (`src/lib/forensics/hypotheses.ts`, `SCORE_DISCLOSURE`).

**Hashes do not prove authenticity.** See `HASH_LIMITS` in `evidenceDna.ts`.

### AI backend contract (optional)
No backend ships with this project. In the Assistant, "AI backend" accepts an https (or localhost) URL. The page POSTs `{ question, context }` (context = evidence names/hashes, flagged lines, contradictions, hypothesis summaries) and expects `{ answer, claims?: [{ text, cites: [evidenceId | eventId] }], missing?: string[], next?: string[] }`. Claims whose citations don't resolve to real records are shown as **unverified**. Default URL can be set with `VITE_ECHOSHIFT_AI_URL`. `e2e/mock-ai-backend.cjs` is a test double.

### Tests
`npm test` (26 unit tests), `npx tsc --noEmit`, `npm run build`. Browser walkthrough: `node e2e/mock-ai-backend.cjs &`, `npm run build && npx vite preview --port 4173 &`, then `node e2e/part3.cjs` (needs Playwright installed globally).

## Visual system (forensic redesign)

- **Palette** (`tailwind.config.ts`): background `#080C12`, surface `#101720`, panel `#141E29`, text `#E5EAF0` / `#8794A3`, forensic amber `#E6A23C` (investigation highlights, primary actions), threat red `#E05252` (genuine threats only), verification green `#42B883` (verified states), steel blue `#526B85`. Legacy token names (`cyan-echo`, `violet-echo`) are retained and now resolve to amber and steel so existing components inherit the system.
- **Type**: Inter for interface text; JetBrains Mono for evidence IDs, hashes, IPs and timestamps (`.ev-id`, `.ev-hash`, `.ev-label` in `src/index.css`).
- **Surfaces**: flat 1px-bordered panels (`.glass` is now a flat panel, no blur), tighter radii, hairline grid backdrops, corner brackets on evidence frames.
- **Landing**: the hero preview and sections use the bundled demo case `INV-2026-1152`. Hashes are computed in the browser from the same log text the workspace ingests.
- **Motion**: short, once-only reveals; all motion respects `prefers-reduced-motion`. The decorative network canvas was removed.
- **Simulated activity feed** on the Overview is now off by default (it is labelled as demo data and can be enabled in Settings).

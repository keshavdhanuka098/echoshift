import { AlertTriangle } from 'lucide-react';
import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react';
import { Sidebar, Topbar, NAV } from '../components/dash/Shell';
import { ErrorBoundary, ErrorState, PageSkeleton, Toaster } from '../components/dash/kit';
import { useWorkspaceRoute, type View, type WRoute } from '../hooks/useWorkspaceRoute';
import { init, retryInit, useWS } from '../store/workspace';

const VIEW: Record<View, React.LazyExoticComponent<ComponentType<{ route: WRoute }>>> = {
  overview: lazy(() => import('../views/Overview')),
  investigations: lazy(() => import('../views/Investigations')),
  truth: lazy(() => import('../views/TruthEngine')),
  evidence: lazy(() => import('../views/EvidenceExplorer')),
  consistency: lazy(() => import('../views/ConsistencyEngine')),
  timeline: lazy(() => import('../views/IncidentTimeline')),
  graph: lazy(() => import('../views/EvidenceGraph')),
  lab: lazy(() => import('../views/ReconstructionLab')),
  dna: lazy(() => import('../views/EvidenceDNA')),
  reversal: lazy(() => import('../views/AttackReversal')),
  assistant: lazy(() => import('../views/Assistant')),
  reports: lazy(() => import('../views/Reports')),
  settings: lazy(() => import('../views/Settings')),
};

/** ECHOSHIFT investigation dashboard (Part 2). Hash route: #/investigate/<view>/<param>. */
export default function Workspace() {
  const route = useWorkspaceRoute();
  const s = useWS();
  const [menu, setMenu] = useState(false);
  useEffect(() => { void init(); }, []);
  useEffect(() => { document.title = `${NAV.find((n) => n.view === route.view)?.label ?? 'Workspace'} · ECHOSHIFT`; }, [route.view]);
  useEffect(() => { document.getElementById('main')?.scrollTo(0, 0); }, [route.view, route.p1]);
  const View = VIEW[route.view];

  return (
    <div className="flex h-[100dvh] bg-ink text-slate-300">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }} className="sr-only z-[80] rounded bg-cyan-echo px-3 py-2 text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <Sidebar view={route.view} mobileOpen={menu} closeMobile={() => setMenu(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar openMenu={() => setMenu(true)} />
        {s.persistError && (
          <div role="alert" className="no-print flex items-center gap-2 border-b border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs text-amber-200"><AlertTriangle size={14} />{s.persistError}</div>
        )}
        <main id="main" tabIndex={-1} className="print-main flex-1 overflow-y-auto focus:outline-none">
          <div className={`mx-auto max-w-[1500px] p-4 md:p-6 ${s.settings.compact ? 'compact' : ''}`}>
            <ErrorBoundary resetKey={route.view + (route.p1 ?? '')}>
              {s.loadError ? <ErrorState title="Could not load the workspace" detail={s.loadError} onRetry={() => void retryInit()} />
                : !s.ready ? <PageSkeleton />
                  : <Suspense fallback={<PageSkeleton />}><div key={route.view} className="page-in"><View route={route} /></div></Suspense>}
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

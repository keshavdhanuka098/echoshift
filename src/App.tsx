import { MotionConfig } from 'framer-motion';
import { Suspense, lazy, useState } from 'react';
import { Loader } from './components/loader/Loader';
import { useReduceMotion } from './lib/motionPref';
import { useBootstrap } from './hooks/useBootstrap';
import { navigate, useRoute } from './hooks/useRoute';
import Story from './pages/Story';

const Landing = lazy(() => import('./pages/Landing'));
const Workspace = lazy(() => import('./pages/Workspace'));

export default function App() {
  const boot = useBootstrap();
  const route = useRoute();
  const reduceMotion = useReduceMotion();
  const [seen, setSeen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);

  const showStory = route === 'story' || !seen;
  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'never'}>
      {revealed && (
        <Suspense fallback={<div className="min-h-screen bg-ink" />}>
          {showStory ? <Story onDone={(to) => { setSeen(true); if (to !== route) navigate(to); }} /> : route === 'home' ? <Landing /> : <Workspace />}
        </Suspense>
      )}
      {loading && <Loader boot={boot} onReveal={() => setRevealed(true)} onDone={() => setLoading(false)} />}
    </MotionConfig>
  );
}

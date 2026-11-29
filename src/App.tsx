import { AnimatePresence, MotionConfig } from 'framer-motion';
import { Suspense, lazy, useState } from 'react';
import { Loader } from './components/Loader';
import { useReduceMotion } from './lib/motionPref';
import { useBootstrap } from './hooks/useBootstrap';
import { navigate, useRoute } from './hooks/useRoute';
import Story from './pages/Story';

const Landing = lazy(() => import('./pages/Landing'));
const Workspace = lazy(() => import('./pages/Workspace'));

export default function App() {
  const { progress, stage, done, warnings } = useBootstrap();
  const route = useRoute();
  const reduceMotion = useReduceMotion();
  const [seen, setSeen] = useState(false);
  // The scroll story plays after every page load (and at #/story). It ends in the workspace.
  const showStory = route === 'story' || !seen;
  if (warnings.length) console.warn('[ECHOSHIFT] startup warnings:', warnings);
  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'never'}>
      <AnimatePresence>{!done && <Loader key="loader" progress={progress} stage={stage} />}</AnimatePresence>
      {done && (
        <Suspense fallback={<div className="min-h-screen bg-ink" />}>
          {showStory ? <Story onDone={(to) => { setSeen(true); if (to !== route) navigate(to); }} /> : route === 'home' ? <Landing /> : <Workspace />}
        </Suspense>
      )}
    </MotionConfig>
  );
}

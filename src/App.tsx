import { AnimatePresence, MotionConfig } from 'framer-motion';
import { Suspense, lazy, useState } from 'react';
import { Loader } from './components/Loader';
import { useBootstrap } from './hooks/useBootstrap';
import { navigate, useRoute } from './hooks/useRoute';
import Story, { storySeen } from './pages/Story';

const Landing = lazy(() => import('./pages/Landing'));
const Workspace = lazy(() => import('./pages/Workspace'));

export default function App() {
  const { progress, stage, done, warnings } = useBootstrap();
  const route = useRoute();
  const [seen, setSeen] = useState(storySeen);
  // First visit to the home page, or an explicit #/story, plays the scroll story. It ends in the workspace.
  const showStory = route === 'story' || (route === 'home' && !seen);
  if (warnings.length) console.warn('[ECHOSHIFT] startup warnings:', warnings);
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>{!done && <Loader key="loader" progress={progress} stage={stage} />}</AnimatePresence>
      {done && (
        <Suspense fallback={<div className="min-h-screen bg-ink" />}>
          {showStory ? <Story onDone={(to) => { setSeen(true); navigate(to); }} /> : route === 'home' ? <Landing /> : <Workspace />}
        </Suspense>
      )}
    </MotionConfig>
  );
}

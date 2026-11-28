import { Hero } from '../sections/Hero';
import { Nav } from '../sections/Nav';
import { Architecture, Assistant, Engine, Footer, GraphPreview, Integrity, Problem, Reconstruction } from '../sections/Sections';

import { useEffect } from 'react';
import { startSmoothScroll } from '../lib/smoothScroll';

export default function Landing() {
  useEffect(() => startSmoothScroll(), []);
  return (
    <>
      <Nav />
      <main>
        <Hero /><Problem /><Engine /><GraphPreview /><Reconstruction /><Assistant /><Integrity /><Architecture />
      </main>
      <Footer />
    </>
  );
}

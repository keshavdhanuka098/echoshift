import { LogoMark } from '../Logo';

function Orbit({ cls }: { cls: string }) {
  return (
    <div className={`ldr-orbit ${cls}`} aria-hidden>
      <div className="ldr-orbit-spin"><i className="sat" /></div>
    </div>
  );
}

export function LogoStage({ reduce }: { reduce: boolean }) {
  return (
    <div className="ldr-logo" aria-hidden>
      <i className="ldr-halo" />
      <Orbit cls="o1 back" /><Orbit cls="o2 back" />
      <div className="ldr-logo-3d">
        <div className="ldr-logo-float">
          <div className="ldr-layer l3"><LogoMark size={176} /></div>
          <div className="ldr-layer l2"><LogoMark size={176} /></div>
          <div className="ldr-layer l1"><LogoMark size={176} draw={!reduce} /></div>
          <i className="ldr-glint" />
        </div>
      </div>
      <Orbit cls="o1 front" /><Orbit cls="o2 front" />
      <i className="ldr-flash" />
    </div>
  );
}

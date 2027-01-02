import type { ReactNode } from 'react';

export function Reveal({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="dq-reveal" data-open={open} inert={!open}>
      <div className="dq-reveal-content">{children}</div>
    </div>
  );
}

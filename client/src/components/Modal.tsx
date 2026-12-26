import type { ReactNode } from 'react';
export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <div className="row-between mb"><h2 style={{ margin: 0 }}>{title}</h2><button className="btn-icon" aria-label="Close" onClick={onClose}>{'\u2715'}</button></div>
        {children}
      </div>
    </div>
  );
}

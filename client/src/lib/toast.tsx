import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export interface Toast { id: number; text: string; kind?: 'info' | 'error' | 'success'; actions?: { label: string; onClick: () => void; primary?: boolean }[]; sticky?: boolean }
const Ctx = createContext<{ push: (t: Omit<Toast, 'id'>) => number; dismiss: (id: number) => void }>(null as any);
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = nextId++;
    setToasts((all) => [...all.slice(-4), { ...t, id }]);
    if (!t.sticky) setTimeout(() => dismiss(id), t.actions ? 20000 : 4500);
    return id;
  }, [dismiss]);
  return (
    <Ctx.Provider value={{ push, dismiss }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind || 'info'}`}>
            <span>{t.text}</span>
            <div className="toast-actions">
              {t.actions?.map((a) => (
                <button key={a.label} className={a.primary ? 'btn btn-primary btn-sm' : 'btn btn-sm'} onClick={() => { a.onClick(); dismiss(t.id); }}>{a.label}</button>
              ))}
              <button className="btn-icon" aria-label="Dismiss" onClick={() => dismiss(t.id)}>{'\u00D7'}</button>
            </div>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);

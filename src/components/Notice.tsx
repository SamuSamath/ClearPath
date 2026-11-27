import { X } from 'lucide-react';
import { setState, useStore } from '../state/store';

export function Notice() {
  const notice = useStore((s) => s.notice);
  if (!notice) return null;
  return (
    <div className="fixed left-1/2 top-[72px] z-[1200] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-950/90 px-3 py-2 text-xs text-amber-100 shadow-lg">
      {notice}
      <button onClick={() => setState({ notice: null })} className="text-amber-300 hover:text-white">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

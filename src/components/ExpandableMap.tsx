import { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { CorridorMap } from './CorridorMap';
import type { LatLng } from '../lib/geo';

/**
 * FILE: src/components/ExpandableMap.tsx
 * PURPOSE: Mobile map card with an Enlarge button that opens the same map full-screen.
 * CONNECTS TO: src/components/CorridorMap.tsx (map), src/pages/LiveMobile.tsx and src/components/JunctionMap.tsx (callers)
 */

interface Props {
  /** Corner points of the area to frame, as [[south, west], [north, east]]. */
  focus?: LatLng[];
}

/**
 * Compact map that can be opened full-screen. The enlarged view is a second CorridorMap
 * instance, because Leaflet only fits its bounds when the map mounts at its final size.
 * @param {Props} props
 * @returns {JSX.Element} The inline card, plus the overlay when open.
 */
export function ExpandableMap({ focus }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <div className="relative h-64 overflow-hidden rounded-2xl">
        <CorridorMap focus={focus} compact className="rounded-2xl" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Enlarge map"
          className="absolute right-2 top-2 z-[600] inline-flex items-center gap-1.5 rounded-lg bg-slate-950/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-700"
        >
          <Maximize2 className="h-4 w-4" /> Enlarge
        </button>
      </div>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Enlarged map" className="fixed inset-0 z-[1000] flex flex-col bg-slate-950 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Map</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close map"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 ring-1 ring-slate-700"
            >
              <X className="h-4 w-4" /> Close
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <CorridorMap focus={focus} />
          </div>
        </div>
      )}
    </>
  );
}

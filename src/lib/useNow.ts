import { useEffect, useState } from 'react';

/** Re-renders every `ms` so time-based visuals (4 s CLEARED hold) expire on their own. */
export function useNow(ms = 500): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

import { useEffect, useState } from 'react';

/** True once something was so for a moment, so that nothing jumps when it is over at once. */
export function useLate(on: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setLate(true), 1500);
    return () => { clearTimeout(timer); setLate(false); };
  }, [on]);
  return late;
}

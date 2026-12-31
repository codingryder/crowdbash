import { useEffect, useRef, useState } from 'react';

/** Returns `value` as it was `seconds` ago, so live data (the score) doesn't
 *  give away a goal to someone whose stream runs behind. */
export function useDelayed<T>(value: T, seconds: number): T {
  const [shown, setShown] = useState(value);
  const first = useRef(true);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    // Show the first real value straight away rather than a blank scoreboard.
    if (seconds === 0 || first.current) {
      if (value != null) first.current = false;
      setShown(value);
      return;
    }
    const t = setTimeout(() => { timers.current.delete(t); setShown(value); }, seconds * 1000);
    timers.current.add(t);
    // Not cleared when value changes: each update lands in turn.
  }, [value, seconds]);

  useEffect(() => {
    const all = timers.current;
    return () => { all.forEach(clearTimeout); all.clear(); };
  }, [seconds]);

  return shown;
}

/** Re-renders every second while active. */
export function useTick(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
}

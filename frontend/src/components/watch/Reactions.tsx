import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../../lib/features';
import { useRoomStore } from '../../store/roomStore';

interface Floating { id: number; emoji: string; left: number }

export function Reactions({ onReact, delay }: { onReact: (emoji: string) => void; delay: number }) {
  const incoming = useRoomStore((s) => s.reactions);
  const [floating, setFloating] = useState<Floating[]>([]);
  const seen = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    for (const r of incoming) {
      if (r.id <= seen.current) continue;
      seen.current = r.id;
      const later = (fn: () => void, ms: number) => {
        const t = setTimeout(() => { timers.current.delete(t); fn(); }, ms);
        timers.current.add(t);
      };
      later(() => {
        setFloating((f) => [...f.slice(-20), { ...r, left: 8 + Math.random() * 80 }]);
        later(() => setFloating((f) => f.filter((x) => x.id !== r.id)), 2200);
      }, delay * 1000);
    }
  }, [incoming, delay]);

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  return (
    <div className="relative shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: '100%', height: 180, overflow: 'hidden', pointerEvents: 'none' }}>
        {floating.map((f) => (
          <span key={f.id} className="animate-reaction" style={{ position: 'absolute', bottom: 0, left: `${f.left}%`, fontSize: 28 }}>{f.emoji}</span>
        ))}
      </div>
      <div className="flex justify-between" style={{ padding: '4px 12px' }}>
        {REACTIONS.map((e) => (
          <button
            key={e}
            onClick={() => onReact(e)}
            aria-label={`React with ${e}`}
            style={{ background: 'none', border: 'none', fontSize: 22, width: 44, height: 44, lineHeight: 1 }}
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}

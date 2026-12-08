"use client";
// The myth, played. Kairos flies past; catch him by the forelock.
// Hot words steer him: Chronos freezes time, Kairos hypes him, "approaches"
// brings him close, "gone" sends him off, "forelock" makes the curl wiggle.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { KAI_EYES, type KaiMood } from "@/components/kai";

type Hot = "chronos" | "kairos" | "forelock" | "approaches" | "gone" | null;

const LINES: (string | [Hot, string])[][] = [
  ["The", "Greeks", "had", "two", "words", "for", "time."],
  [["chronos", "Chronos"], "is", "the", "clock.", ["kairos", "Kairos"], "is", "the", "right", "moment."],
  ["He", "had", "a", "single", ["forelock", "forelock."], "Grab", "it", "as", "he", ["approaches", "approaches,"], "or", "he’s", ["gone", "gone."]],
];

const STORAGE = "kairos:moments-caught";
// The catch count persists in localStorage; read it as an external store.
const countStore = {
  subscribe(cb: () => void) {
    window.addEventListener("storage", cb);
    window.addEventListener("kairos:caught", cb);
    return () => {
      window.removeEventListener("storage", cb);
      window.removeEventListener("kairos:caught", cb);
    };
  },
  get: () => Number(localStorage.getItem(STORAGE) ?? 0),
  server: () => 0,
  bump() {
    localStorage.setItem(STORAGE, String(countStore.get() + 1));
    window.dispatchEvent(new Event("kairos:caught"));
  },
};

export function Myth() {
  const [hot, setHot] = useState<Hot>(null);
  const [caught, setCaught] = useState(false);
  const count = useSyncExternalStore(countStore.subscribe, countStore.get, countStore.server);
  const [bursts, setBursts] = useState<number[]>([]);
  const [eye, setEye] = useState<{ x: number; y: number } | null>(null);
  const [clock, setClock] = useState<string>("");
  const kaiRef = useRef<HTMLDivElement>(null);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
    };
  }, []);

  // Chronos: the clock ticks while you hover it.
  useEffect(() => {
    if (hot !== "chronos") return;
    const tick = () => setClock(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [hot]);

  // Eyes follow the cursor.
  const onMove = useCallback((e: React.PointerEvent) => {
    const el = kaiRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(d / 160, 1) * 4.5;
    setEye({ x: (dx / d) * k, y: (dy / d) * k * 0.8 });
  }, []);

  const catchKai = () => {
    if (caught) return;
    setCaught(true);
    countStore.bump();
    const id = Date.now();
    setBursts((b) => [...b, id]);
    setTimeout(() => setBursts((b) => b.filter((x) => x !== id)), 1200);
    releaseTimer.current = setTimeout(() => setCaught(false), 1700);
  };

  const mood: KaiMood = caught || hot === "kairos" ? "hyped" : hot === "chronos" ? "sleep" : "neutral";
  const frozen = caught || hot === "chronos";
  // Without a cursor nearby he looks ahead (right), like the logo.
  const look = mood === "neutral" ? (eye ?? { x: 6.5, y: 0 }) : { x: 0, y: 0 };

  return (
    <div onPointerMove={onMove} onPointerLeave={() => setEye(null)} className="relative">
      {/* Chronos clock watermark */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-mono text-[18vw] leading-none font-medium tracking-[-0.06em] text-ink/[0.05] transition-opacity duration-500 ${
          hot === "chronos" ? "opacity-100" : "opacity-0"
        }`}
      >
        {clock}
      </div>

      <div className="relative mx-auto max-w-6xl px-6">
        <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.16em] text-ink/45">
          <span>05 / The myth</span>
          <span className="num">
            Moments caught · <span key={count} className={count ? "count-bump inline-block text-ink" : ""}>{count}</span>
          </span>
        </div>

        <div className="mt-8 space-y-2 font-display text-[clamp(2.1rem,4.3vw,4.15rem)] leading-[1.04] tracking-[-0.015em]">
          {LINES.map((line, li) => (
            <p key={li} className={`reveal ${li === 1 ? "text-ink/55" : ""}`}>
              {line.map((tok, ti) => {
                if (typeof tok === "string") {
                  return (
                    <span key={ti}>
                      <span className="myth-word">{tok}</span>{" "}
                    </span>
                  );
                }
                const [key, text] = tok;
                const active = hot === key;
                return (
                  <span key={ti}>
                    <span
                      onPointerEnter={() => setHot(key)}
                      onPointerLeave={() => setHot(null)}
                      onClick={() => setHot(active ? null : key)}
                      className={`myth-hot ${active ? "is-active" : ""} ${key === "kairos" || key === "chronos" ? "italic" : ""} ${
                        key === "kairos" && active ? "text-pink" : ""
                      } ${key === "kairos" && !active ? "text-ink" : ""} ${key === "gone" && active ? "gone-out" : ""}`}
                    >
                      {key === "gone"
                        ? text.split("").map((c, i) => (
                            <span key={i} className="inline-block transition-[opacity,transform] duration-300" style={{ transitionDelay: `${i * 50}ms` }}>
                              {c}
                            </span>
                          ))
                        : text}
                    </span>{" "}
                  </span>
                );
              })}
            </p>
          ))}
        </div>

      </div>

      {/* Kai's flight lane */}
      <div className="relative mt-2 h-72 overflow-x-clip">
        <div className="absolute inset-x-0 top-1/2 h-px border-t border-dashed border-ink/12" />
        <div className={`kai-fly absolute top-1/2 left-0 -mt-[70px] ${frozen ? "is-paused" : ""}`}>
          <div className={`kai-swoop ${frozen ? "is-paused" : ""}`}>
            <div
              ref={kaiRef}
              onPointerDown={catchKai}
              role="button"
              tabIndex={0}
              aria-label="Catch Kai by the forelock"
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && catchKai()}
              className={`relative cursor-grab transition-[transform,opacity] duration-500 ease-[cubic-bezier(.2,.9,.3,1.3)] active:cursor-grabbing ${
                hot === "gone" ? "translate-x-[70vw] scale-75 opacity-0 duration-300!" : hot === "approaches" ? "scale-[1.7]" : caught ? "scale-125" : "scale-100"
              } ${caught ? "kai-caught" : ""}`}
            >
              {bursts.map((b) => (
                <span key={b} className="catch-burst absolute top-[58%] left-1/2 size-28 rounded-full border-2 border-pink" />
              ))}
              {bursts.map((b) => (
                <span key={`t${b}`} className="float-up num absolute -top-4 left-1/2 text-sm font-medium whitespace-nowrap text-ink">
                  +1 moment
                </span>
              ))}
              <svg viewBox="0 0 64 64" width="140" height="140" fill="none" aria-hidden className="drop-shadow-[0_18px_22px_rgba(255,79,163,.25)]">
                <circle cx="32" cy="38" r="20" fill="#FF4FA3" />
                <path
                  className={`kai-forelock ${hot === "forelock" ? "forelock-wiggle" : ""}`}
                  d="M37 19 C 33 11, 39 4, 47 5.5 C 53 7, 53 14, 47.5 14.5"
                  stroke="#FF4FA3"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
                <g style={{ transform: `translate(${look.x}px, ${look.y}px)`, transition: "transform 120ms ease-out" }}>
                  <g className={mood === "neutral" ? "kai-eyes" : ""}>{KAI_EYES[mood]}</g>
                </g>
              </svg>
              {hot === "forelock" && (
                <span className="pop-in absolute -top-2 left-[85%] font-mono text-[11px] whitespace-nowrap text-ink/60">← grab here</span>
              )}
            </div>
          </div>
        </div>
        <p
          aria-live="polite"
          className={`absolute bottom-3 left-1/2 -translate-x-1/2 font-mono text-[11px] uppercase tracking-[0.16em] transition-colors ${
            caught ? "text-ink" : "text-ink/40"
          }`}
        >
          {caught ? "You caught the moment." : hot === "chronos" ? "Clock time. Nothing happens." : hot === "gone" ? "…and he’s gone." : "Play with the words · catch Kai as he passes"}
        </p>
      </div>
    </div>
  );
}

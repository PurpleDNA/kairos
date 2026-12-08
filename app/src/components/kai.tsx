// Kai — the forelock of Kairos. Geometry and eye paths come from
// public/brand/kai-mark.svg and public/brand/sheet.html; don't redraw them.
import type { SVGProps } from "react";

export type KaiMood = "neutral" | "ahead" | "hyped" | "rekt" | "sleep";

const INK = "#1A0A12";
const PINK = "#FF4FA3";

export const KAI_EYES: Record<KaiMood, React.ReactNode> = {
  neutral: (
    <>
      <ellipse cx="27" cy="37" rx="2.4" ry="3.6" fill={INK} />
      <ellipse cx="37" cy="37" rx="2.4" ry="3.6" fill={INK} />
    </>
  ),
  ahead: (
    <>
      <ellipse cx="33.5" cy="37" rx="2.4" ry="3.6" fill={INK} />
      <ellipse cx="43" cy="37" rx="2.4" ry="3.6" fill={INK} />
    </>
  ),
  hyped: (
    <>
      <circle cx="31" cy="36" r="4" fill={INK} />
      <circle cx="43" cy="36" r="4" fill={INK} />
      <circle cx="32.3" cy="34.6" r="1.3" fill="#fff" />
      <circle cx="44.3" cy="34.6" r="1.3" fill="#fff" />
    </>
  ),
  rekt: (
    <path
      d="M24 34l6 6M30 34l-6 6M36 34l6 6M42 34l-6 6"
      stroke={INK}
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  ),
  sleep: (
    <path
      d="M24 38q3 3 6 0M35 38q3 3 6 0"
      stroke={INK}
      strokeWidth="2.4"
      strokeLinecap="round"
      fill="none"
    />
  ),
};

const LABEL: Record<KaiMood, string> = {
  neutral: "Kai",
  ahead: "Kai, looking ahead",
  hyped: "Kai, hyped",
  rekt: "Kai, rekt",
  sleep: "Kai, asleep",
};

/** Moods with open eyes blink every ~6s. */
const BLINKS: Record<KaiMood, boolean> = {
  neutral: true,
  ahead: true,
  hyped: true,
  rekt: false,
  sleep: false,
};

type Props = Omit<SVGProps<SVGSVGElement>, "children"> & {
  mood?: KaiMood;
  /** Rendered width/height in px. Below 24px the eyeless glyph is used. */
  size?: number;
  /** Decorative Kais are hidden from assistive tech. */
  decorative?: boolean;
  /** Swap to hyped eyes + bounce while anything marked [data-kai-excite] is hovered (CSS only). */
  excitable?: boolean;
};

export function Kai({ mood = "ahead", size = 32, decorative = false, excitable = false, className, ...rest }: Props) {
  const glyph = size < 24;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : LABEL[mood]}
      className={`${excitable ? "kai-excitable " : ""}${className ?? ""}`}
      data-kai-mood={mood}
      {...rest}
    >
      <circle cx="32" cy="38" r="20" fill={PINK} />
      <path
        className="kai-forelock"
        d="M37 19 C 33 11, 39 4, 47 5.5 C 53 7, 53 14, 47.5 14.5"
        stroke={PINK}
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      {!glyph && (
        <g className={`kai-eyes-base ${BLINKS[mood] ? "kai-eyes" : ""}`}>{KAI_EYES[mood]}</g>
      )}
      {!glyph && excitable && mood !== "hyped" && <g className="kai-eyes-alt">{KAI_EYES.hyped}</g>}
    </svg>
  );
}

/** Lowercase `kairos`, Geist 600, -0.04em, mark on the left. */
export function Wordmark({
  size = 28,
  mood = "ahead",
  className = "",
}: {
  size?: number;
  mood?: KaiMood;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center font-semibold tracking-[-0.04em] ${className}`}
      style={{ fontSize: size * 0.72, gap: size * 0.22 }}
    >
      <Kai mood={mood} size={size} decorative />
      kairos
    </span>
  );
}

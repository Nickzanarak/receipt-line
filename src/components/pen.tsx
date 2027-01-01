import type { CSSProperties } from "react";
import { Clip } from "@/components/clip";
import { Seen } from "@/components/seen";

// What the pen draws. pathLength={1} makes every line as long as the keyframes think it is.

export interface Box {
  /** The middle of it, and how large it is. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Around something, a little further than once. */
function loop({ x, y, w, h }: Box): string {
  const at = (across: number, down: number) => `${(x + across * w).toFixed(1)} ${(y + down * h).toFixed(1)}`;
  return `M${at(0.3, -0.5)}C${at(-0.1, -0.68)} ${at(-0.58, -0.5)} ${at(-0.56, 0.02)}C${at(-0.54, 0.6)} ${at(0.2, 0.66)} ${at(0.46, 0.34)}C${at(0.68, 0.02)} ${at(0.44, -0.6)} ${at(-0.12, -0.56)}`;
}

export const Loop = ({ around, after = 0, width = 4 }: { around: Box; after?: number; width?: number }) => (
  <path
    d={loop(around)}
    pathLength={1}
    strokeDasharray={1}
    strokeWidth={width}
    style={{ "--after": `${after}ms` }}
    className="animate-draw fill-none stroke-check [stroke-linecap:round]"
  />
);

/** A line through something that is no longer true. */
export const StruckOut = ({ children, after = 0 }: { children: string; after?: number }) => (
  <s className="relative inline-block no-underline">
    {children}
    <svg
      viewBox="0 0 100 20"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ "--after": `${after}ms` }}
      className="absolute inset-0 size-full animate-write overflow-visible fill-none stroke-check stroke-[2.5]"
    >
      <path d="M-6 13C20 8 40 13 62 9S92 9 107 5" vectorEffect="non-scaling-stroke" />
    </svg>
  </s>
);

/** A heading that the red pen goes under when somebody gets there. */
export const Heading = ({ children, className = "" }: { children: string; className?: string }) => (
  <Seen className={className}>
    <h2 className="text-[clamp(1.9rem,3.4vw,2.6rem)] leading-snug font-bold text-balance">{children}</h2>
    <svg viewBox="0 0 220 14" aria-hidden="true" style={{ "--after": "250ms" }} className="mt-1 h-3.5 w-44 animate-write overflow-visible fill-none stroke-check stroke-[3.5] [stroke-linecap:round]">
      <path d="M3 8C34 2 62 12 96 6S160 3 217 7M150 12C172 9 190 10 206 12" />
    </svg>
  </Seen>
);

/** Something is on its way. */
export const Loading = ({ children = "กำลังโหลด…", className = "" }: { children?: string; className?: string }) => (
  <p role="status" className={`flex items-center gap-3 ${className}`}>
    <Clip pose="read" className="h-20" />
    <Scribble className="h-7 w-14 text-check" />
    {children}
  </p>
);

export const Scribble = ({ className }: { className: string }) => (
  <svg viewBox="0 0 60 28" aria-hidden="true" className={`shrink-0 fill-none stroke-current stroke-[2.5] [stroke-linecap:round] ${className}`}>
    <path
      d="M3 17C8 4 14 4 13 14S19 24 23 13 31 4 30 14 36 24 40 13 47 5 47 14 51 21 57 13"
      pathLength={1}
      strokeDasharray="1 1"
      className="animate-scribble"
    />
  </svg>
);

/** Pressed on something that is done. */
export const Stamp = ({ children, style }: { children: string; style?: CSSProperties }) => (
  <span
    style={style}
    className="inline-block -rotate-6 animate-stamp rounded-control border-[2.5px] border-brand px-2 font-pen text-lg leading-snug text-brand"
  >
    {children}
  </span>
);

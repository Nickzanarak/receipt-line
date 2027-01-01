"use client";

import { type ComponentProps, type CSSProperties, useEffect, useRef, useState } from "react";
import { Clip } from "@/components/clip";

/** The character, which also looks at the pointer, and jumps when it is poked. */
export function LiveClip({ className = "", style, ...clip }: ComponentProps<typeof Clip> & { style?: CSSProperties }) {
  const box = useRef<HTMLSpanElement>(null);
  const [pokes, setPokes] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const look = ({ clientX, clientY }: PointerEvent) => {
      const element = box.current;
      if (!element) return;
      const { left, top, width, height } = element.getBoundingClientRect();
      const [x, y] = [clientX - left - width / 2, clientY - top - height * 0.35];
      const far = Math.max(Math.hypot(x, y), 60);
      // Written past React: this happens with every move.
      element.style.setProperty("--look-x", `${((x / far) * 6).toFixed(1)}px`);
      element.style.setProperty("--look-y", `${((y / far) * 7).toFixed(1)}px`);
    };
    addEventListener("pointermove", look, { passive: true });
    return () => removeEventListener("pointermove", look);
  }, []);
  return (
    <span ref={box} aria-hidden="true" style={style} onPointerDown={() => setPokes(pokes + 1)} className={`block ${className}`}>
      <span key={pokes} className={`block size-full ${pokes > 0 ? "animate-hop" : ""}`}>
        <Clip {...clip} looksAhead className="size-full" />
      </span>
    </span>
  );
}

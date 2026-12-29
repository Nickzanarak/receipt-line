"use client";

import { type ComponentProps, type PointerEvent, useRef } from "react";

/** Lets a mouse pick up whatever has data-paper inside it. Let go, and it slides back to its place. */
export function Grab(props: ComponentProps<"div">) {
  const held = useRef<{ paper: HTMLElement; x: number; y: number } | null>(null);

  const pickUp = (event: PointerEvent) => {
    const paper = (event.target as Element).closest<HTMLElement>("[data-paper]");
    // A finger scrolls the page.
    if (!paper || event.pointerType !== "mouse" || event.button !== 0) return;
    held.current = { paper, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    Object.assign(paper.style, { transition: "none", zIndex: "10", animation: "none" });
  };
  const move = (event: PointerEvent) => {
    if (!held.current) return;
    const { paper, x, y } = held.current;
    const [across, down] = [event.clientX - x, event.clientY - y];
    Object.assign(paper.style, { translate: `${across}px ${down}px`, rotate: `${Math.max(-12, Math.min(12, across / 14))}deg`, scale: "1.06" });
  };
  const letGo = () => {
    if (!held.current) return;
    const { paper } = held.current;
    held.current = null;
    Object.assign(paper.style, { transition: "", translate: "", rotate: "", scale: "", zIndex: "" });
  };

  return <div onPointerDown={pickUp} onPointerMove={move} onPointerUp={letGo} onPointerCancel={letGo} {...props} />;
}

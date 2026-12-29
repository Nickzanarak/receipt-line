"use client";

import { type ComponentProps, useLayoutEffect, useRef } from "react";

/** Holds the motion inside it until somebody has scrolled there. Without JavaScript it plays at once. */
export function Seen(props: ComponentProps<"div">) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Written past React: nothing else on the page depends on it.
    const element = box.current!;
    const line = () => window.innerHeight * 0.85;
    if (element.getBoundingClientRect().top < line()) return;
    // It has played already while the page was loading, so it starts anew.
    element.dataset.seen = "off";
    void element.offsetWidth;
    element.dataset.seen = "no";
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        element.dataset.seen = "yes";
        watcher.disconnect();
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  return <div ref={box} {...props} />;
}

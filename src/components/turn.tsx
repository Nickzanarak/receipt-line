import { type ReactNode, ViewTransition } from "react";

/** What a <Link> says about where it leads, in `transitionTypes`. Without it the page just comes. */
export const DEEPER = ["deeper"];
export const BACK = ["back"];

const WAYS = { deeper: "deeper", back: "back" };

/** Around everything on a page: makes it move on, or back, from the page before. */
export const Turn = ({ children }: { children: ReactNode }) => (
  // "update" is for a page that stays, such as the month after this one.
  <ViewTransition default="none" enter={{ ...WAYS, default: "turn" }} exit={{ ...WAYS, default: "turn" }} update={{ ...WAYS, default: "none" }}>
    <div>{children}</div>
  </ViewTransition>
);

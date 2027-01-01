import type { ReactNode } from "react";
import type { PoseName } from "@/components/clip";
import { LiveClip } from "@/components/live-clip";
import { Paper } from "@/components/paper";

/** A page with one thing on it, such as the login. Our character is there, on a computer among bills. */
export function Sheet({ children, pose = "hello" }: { children: ReactNode; pose?: PoseName }) {
  return (
    <div className="mx-auto grid min-h-dvh max-w-5xl items-center gap-16 overflow-x-clip px-5 py-8 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <div className="min-w-0">
        <LiveClip pose={pose} className="mb-3 h-28 w-[6.4rem] animate-pop lg:hidden" />
        <main className="animate-rise">{children}</main>
      </div>
      <div aria-hidden="true" className="relative hidden h-[34rem] lg:block">
        <Paper of="supplies" alt="" style={{ "--i": 1, "--tilt": "7deg" }} className="absolute top-0 right-0 w-72 rotate-(--tilt) animate-drop" />
        <Paper of="stationery" alt="" style={{ "--i": 3, "--tilt": "-9deg", "--spin": "20deg" }} className="absolute bottom-0 left-4 w-52 rotate-(--tilt) animate-drop" />
        <Paper of="pajaew" alt="" style={{ "--i": 5, "--tilt": "3deg" }} className="absolute right-20 bottom-6 w-80 rotate-(--tilt) animate-drop" />
        <LiveClip pose={pose} style={{ "--after": "900ms" }} className="absolute bottom-16 left-44 h-64 w-58 animate-pop" />
      </div>
    </div>
  );
}

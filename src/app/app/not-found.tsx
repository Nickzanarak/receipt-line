import { LiveClip } from "@/components/live-clip";
import { NothingHere } from "@/components/nothing-here";

export default function NotFound() {
  return (
    <div className="slip max-w-md">
      <LiveClip pose="lost" className="mb-3 h-32 w-29 animate-pop" />
      <NothingHere />
    </div>
  );
}

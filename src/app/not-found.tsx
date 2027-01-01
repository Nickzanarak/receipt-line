import { Sheet } from "@/components/sheet";
import { NothingHere } from "@/components/nothing-here";

export const metadata = { title: "ไม่พบหน้านี้" };

export default function NotFound() {
  return (
    <Sheet pose="lost">
      <NothingHere />
    </Sheet>
  );
}

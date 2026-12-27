import type { ReactNode } from "react";
import { Sheet } from "@/components/sheet";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <Sheet>{children}</Sheet>;
}

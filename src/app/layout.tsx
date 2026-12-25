import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "อ่านบิล จดรายรับรายจ่าย",
  description: "ส่งรูปบิล แล้วระบบจดรายรับรายจ่ายให้",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}

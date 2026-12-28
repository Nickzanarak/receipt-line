import type { Metadata } from "next";
import { ABOUT, NAME, site, TEST_ADDRESS } from "@/site/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(site.address ?? TEST_ADDRESS),
  title: { default: `${NAME}: ส่งรูปบิลใน LINE เดี๋ยวจดให้`, template: `%s | ${NAME}` },
  description: ABOUT,
  openGraph: { siteName: NAME, locale: "th_TH", type: "website" },
  // Nobody should find the test site and take it for the service.
  robots: site.isLive ? undefined : { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}

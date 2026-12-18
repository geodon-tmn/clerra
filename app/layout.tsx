import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Clerra",
  description: "Snap the receipt. We'll get it into your books.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

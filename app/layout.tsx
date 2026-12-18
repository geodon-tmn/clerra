import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Clerra",
  description: "Snap the receipt. We'll get it into your books.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#086653" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Manrope:wght@700;800&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}

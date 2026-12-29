import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aria — Aura Skincare Voice Support",
  description: "Real-time AI voice support agent with manager control panel for Aura Skincare",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

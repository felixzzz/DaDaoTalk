import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "DaDaoTalk — Transkrip & Terjemahan Kontekstual ID ↔ 繁體中文",
  description:
    "Studio transkrip dan terjemahan kontekstual real-time Bahasa Indonesia ↔ 繁體中文 untuk mimbar ceramah, diskusi Dharma, dan rapat profesional.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#faf8f5] text-stone-900 antialiased selection:bg-amber-200/70 selection:text-stone-900">
        <Navbar />
        <div className="min-h-[calc(100vh-4rem)]">{children}</div>
      </body>
    </html>
  );
}

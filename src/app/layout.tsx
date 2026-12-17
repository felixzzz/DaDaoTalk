import type { Metadata } from "next";
import { Inter, Noto_Sans_TC } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoSansTc = Noto_Sans_TC({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sans-tc",
  display: "swap",
});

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
    <html lang="id" className={`${inter.variable} ${notoSansTc.variable}`}>
      <body className="min-h-screen bg-[#fafafa] text-zinc-900 antialiased selection:bg-amber-100 selection:text-zinc-900">
        <Navbar />
        <div className="min-h-[calc(100vh-3.5rem)]">{children}</div>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/flash";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Notes",
  description: "A small notes app, built by the software factory.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <header className="border-b border-border bg-background">
          <div className="mx-auto max-w-3xl px-6 py-3">
            <Link
              href="/"
              className="font-semibold tracking-tight text-foreground hover:no-underline"
            >
              Notes
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-3xl p-6">{children}</main>
        <Toaster position="bottom-center" />
        <Suspense fallback={null}>
          <Flash />
        </Suspense>
      </body>
    </html>
  );
}

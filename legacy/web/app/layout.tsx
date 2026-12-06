import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "SpeakMirror",
  description: "Local-only speech practice",
};

const links = [
  { href: "/", label: "Home" },
  { href: "/session/new", label: "New session" },
  { href: "/history", label: "History" },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen">
        <header className="border-b border-slate-800">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-4">
            <span className="text-lg font-semibold text-sky-400">SpeakMirror</span>
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="text-sm text-slate-300 hover:text-white">
                {link.label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}

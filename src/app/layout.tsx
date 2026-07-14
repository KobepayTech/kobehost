import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "KobeHost",
  description: "Self-hostable PaaS — deploy Git repos to Docker.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            🏗️ KobeHost
          </Link>
          <nav>
            <Link href="/applications/new" className="btn btn-primary">
              + New Application
            </Link>
          </nav>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}

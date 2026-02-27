import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "@/components/providers";
import type { Session } from "next-auth";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { PWARegistry } from "@/components/pwa-registry";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Synerzy Finance Portal - সিনার্জি ফিনান্স পোর্টাল",
  description: "Comprehensive financial management system for Synerzy Savings & Investment Cooperative",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Synergy",
  },
  keywords: ["Synerzy", "Finance", "Cooperative", "Savings", "Investment", "Bangladesh"],
  authors: [{ name: "Tofsir" }],
  icons: {
    icon: "/synerzy-logo.png",
    apple: "/synerzy-logo.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = (await getServerSession(authOptions as any)) as Session | null;

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <Providers session={session}>
          {children}
          <Toaster />
          <PWARegistry />
        </Providers>
      </body>
    </html>
  );
}

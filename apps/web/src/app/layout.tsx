import type { Metadata } from "next";

import { Onest, Geist_Mono } from "next/font/google";

import "@/index.css";
import Providers from "@/components/providers";
import { getToken } from "@/lib/auth-server";

const onest = Onest({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kumo Toban",
  description: "Project management where every issue shows who has it now.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const token = await getToken();
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${onest.variable} ${geistMono.variable} antialiased`}>
        <Providers initialToken={token}>
          {children}
        </Providers>
      </body>
    </html>
  );
}

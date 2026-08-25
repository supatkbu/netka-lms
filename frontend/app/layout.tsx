import "./globals.css";
import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, IBM_Plex_Sans, Prompt } from "next/font/google";
import { AuthProvider } from "@/components/AuthProvider";

const plexThai = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-thai",
});
const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-plex",
});
// Brand refresh: Prompt is now the primary UI typeface (loaded via
// next/font/google, not a CSS @import, so it's self-hosted + preloaded
// like the existing Plex fonts). Plex stays loaded as fallback variables
// for glyphs Prompt doesn't cover.
const prompt = Prompt({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-prompt",
});

export const metadata: Metadata = {
  title: "Netka Academy",
  description: "ระบบ Learning Management System ภายในองค์กร",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className={`${plexThai.variable} ${plex.variable} ${prompt.variable} bg-[#f4f5f7] text-[#14213D]`}>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

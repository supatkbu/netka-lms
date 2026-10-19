import "./globals.css";
import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, IBM_Plex_Sans, Prompt, Noto_Sans_Thai } from "next/font/google";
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

// Netka Work theme: Noto Sans Thai is the primary UI face. Prompt/Plex stay
// loaded as fallbacks for any glyph it lacks.
const notoThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-thai",
});

// Runs before first paint so a saved dark choice never flashes light.
const THEME_INIT = `try{if(localStorage.getItem("netka-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export const metadata: Metadata = {
  title: "Netka Academy",
  description: "ระบบ Learning Management System ภายในองค์กร",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className={`${notoThai.variable} ${plexThai.variable} ${plex.variable} ${prompt.variable} bg-page text-ink`}>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

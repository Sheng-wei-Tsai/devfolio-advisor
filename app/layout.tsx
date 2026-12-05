import type { Metadata } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "DevFolio Advisor — AI Portfolio Intelligence",
  description: "Get sharp, actionable feedback on your GitHub repos from AI advisors specialized in Frontend, Backend, and UX/UI.",
  keywords: ["portfolio", "github", "ai", "developer", "code review", "career"],
  authors: [{ name: "Sheng-wei Tsai" }],
  openGraph: {
    title: "DevFolio Advisor",
    description: "AI-powered portfolio intelligence for developers. Get expert feedback on your GitHub repos.",
    type: "website",
    url: process.env.NEXT_PUBLIC_APP_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "DevFolio Advisor",
    description: "AI-powered portfolio intelligence for developers.",
  },
  robots: { index: true, follow: true },
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${jetbrainsMono.variable} ${spaceGrotesk.variable}`}>
      <body className="scanlines">
        {children}
      </body>
    </html>
  );
}

import "./globals.css";
import type { Metadata } from "next";
import { Caveat, Inter, JetBrains_Mono, Kalam, Lora, Patrick_Hand } from "next/font/google";

const caveat = Caveat({ subsets: ["latin"], variable: "--font-caveat", display: "swap" });
const kalam = Kalam({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-kalam", display: "swap" });
const patrick = Patrick_Hand({ subsets: ["latin"], weight: "400", variable: "--font-patrick", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: "Notebook AI",
  description: "An AI-powered notebook for capturing and developing your ideas.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${caveat.variable} ${kalam.variable} ${patrick.variable} ${inter.variable} ${lora.variable} ${jetbrains.variable}`}
    >
      <body style={{ margin: 0, padding: 0 }}>
        {children}
      </body>
    </html>
  );
}

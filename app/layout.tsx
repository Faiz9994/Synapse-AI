import "./globals.css";
import type { Metadata } from "next";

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
    <html lang="en">
      <body style={{ margin: 0, padding: 0 }}>
        {children}
      </body>
    </html>
  );
}

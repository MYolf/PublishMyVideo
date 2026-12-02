import type { Metadata } from "next";
import "./globals.css";
import "./product.css";
import "./legal.css";

export const metadata: Metadata = {
  title: "Publish My Vidéo — Planifiez vos vidéos TikTok",
  description: "Préparez vos vidéos TikTok et organisez vos prochaines publications.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

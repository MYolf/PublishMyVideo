import type { Metadata } from "next";
import "./globals.css";
import "./product.css";
import "./legal.css";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: "Publish My Vidéo — Planifiez vos vidéos TikTok",
  description: "Préparez vos vidéos TikTok et organisez vos prochaines publications.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={cn("h-full antialiased", "font-sans", geist.variable)}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

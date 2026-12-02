import type { ReactNode } from "react";
import Link from "next/link";

export function LegalDocument({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal-shell">
      <Link className="legal-back" href="/">← Retour à Publish My Vidéo</Link>
      <article className="legal-card">
        <p className="legal-eyebrow">Publish My Vidéo · Lyviia TV</p>
        <h1>{title}</h1>
        <p className="legal-updated">Dernière mise à jour : 1 décembre 2026</p>
        {children}
        <footer className="legal-foot">
          <span>Éditeur : Théo, sous le nom Lyviia TV · France</span>
          <a href="mailto:myolfbasket@gmail.com">myolfbasket@gmail.com</a>
        </footer>
      </article>
    </main>
  );
}

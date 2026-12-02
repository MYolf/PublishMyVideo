import { AppHeader } from "@/components/app/AppHeader";
import { AppIntro } from "@/components/app/AppIntro";

export function LoadingScreen() {
  return (
    <main className="app-shell">
      <AppHeader mode="loading" />
      <AppIntro description="Préparez vos vidéos et organisez vos prochaines publications TikTok." />
      <div className="empty-state"><strong>Connexion sécurisée…</strong><span>Nous chargeons votre espace.</span></div>
    </main>
  );
}

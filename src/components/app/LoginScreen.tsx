import { AppFooter } from "@/components/app/AppFooter";
import { AppHeader } from "@/components/app/AppHeader";
import { AppIntro } from "@/components/app/AppIntro";
import { Icon } from "@/components/app/Icon";
import { GoogleLogo } from "../logos/google";
import TiktokLogo from "../logos/tiktok";

export function LoginScreen({ serverError }: { serverError: string }) {
  return (
    <main className="app-shell">
      <AppHeader mode="guest" />
      <AppIntro description="Connectez-vous pour préparer et organiser vos publications TikTok." />
      <section className="login-card card">
        <div className="login-icon"><Icon name="lock" /></div>
        <h2>Bienvenue sur Publish My Vidéo</h2>
        <p>Choisissez une méthode pour accéder à votre espace personnel.</p>
        {serverError && <div className="limit-note"><Icon name="info" />{serverError}</div>}
        <form method="get" action="/api/auth/start/google">
          <button type="submit" className="login-provider google-provider"><span className="google-g"> <GoogleLogo /> </span>Continuer avec Google<Icon name="arrow" /></button>
        </form>
        <form method="get" action="/api/auth/start/tiktok">
          <button type="submit" className="login-provider tiktok-provider"><span className="google-g"> <TiktokLogo /> </span>Continuer avec TikTok<Icon name="arrow" /></button>
        </form>
        <small>En continuant, vous acceptez notre <a href="/privacy">politique de confidentialité</a> et nos <a href="/terms">conditions d’utilisation</a>.</small>
      </section>
      <AppFooter />
    </main>
  );
}

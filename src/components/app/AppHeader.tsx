import { Icon } from "@/components/app/Icon";
import type { TikTokAccount, User } from "@/components/app/types";

type Props = {
  mode: "loading" | "guest" | "authenticated";
  user?: User | null;
  account?: TikTokAccount | null;
  onLogout?: () => void;
};

export function AppHeader({ mode, user, account, onLogout }: Props) {
  return (
    <header className="topbar">
      <a className="brand" href="#home" aria-label="Publish My Vidéo, accueil">
        <span className="brand-mark"><img src="/pmv-app-icon.png" alt="" width={38} height={38} /></span>
        <span>Publish My <span className="brand-light">Vidéo</span></span>
      </a>
      {mode === "guest" && <span className="private-chip"><Icon name="lock" />Espace sécurisé</span>}
      {mode === "authenticated" && user && (
        <div className="topbar-right">
          <form method="get" action="/api/auth/start/tiktok">
            <input type="hidden" name="intent" value="connect" />
            <button type="submit" className="connect-button">
              <span className={`status-dot ${account?.canPublish ? "connected" : ""}`} />
              {account?.canPublish ? (account.username ? `@${account.username}` : "TikTok connecté") : "Connecter TikTok"}
              <Icon name="arrow" />
            </button>
          </form>
          <div className="avatar" aria-label={user.display_name}>{user.display_name.slice(0, 1).toUpperCase()}</div>
          <button className="logout-button" onClick={onLogout} aria-label="Se déconnecter" title="Se déconnecter"><Icon name="logout" /></button>
        </div>
      )}
    </header>
  );
}

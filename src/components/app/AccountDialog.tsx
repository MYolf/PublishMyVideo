import { Icon } from "@/components/app/Icon";
import type { TikTokAccount } from "@/components/app/types";
import TiktokLogo from "../logos/tiktok";

type Props = {
  open: boolean;
  account: TikTokAccount | null;
  onClose: () => void;
  onDisconnect: () => void;
  onDeleteAccount: () => void;
};

export function AccountDialog({ open, account, onClose, onDisconnect, onDeleteAccount }: Props) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section className="connect-modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Fermer">×</button>
        <div className="modal-icon"><Icon name="music" /></div>
        <h2 id="dialog-title">{account ? "Compte TikTok connecté" : "Connectez votre compte TikTok"}</h2>
        <p>
          {account
            ? `${account.displayName}${account.canPublish ? " est prêt pour les publications." : " est connecté, mais n’a pas encore autorisé video.publish."}`
            : "Vous serez redirigé vers TikTok pour autoriser la connexion et les fonctions de publication."}
          {" "}Les tokens restent chiffrés sur le serveur.
        </p>
        <div className="modal-note"><Icon name="info" />Le client TikTok doit être audité pour retirer la limite de cinq créateurs par jour et la visibilité privée.</div>
        <form method="get" action="/api/auth/start/tiktok">
          <input type="hidden" name="intent" value="connect" />
          <button type="submit" className="primary-button modal-connect">
            <span className="p-2"><TiktokLogo mode="dark" title="" /></span>
            {account ? "Reconnecter avec les autorisations TikTok" : "Continuer avec TikTok"}<Icon name="arrow" />
          </button>
        </form>
        {account && <button className="secondary-button modal-secondary" onClick={onDisconnect}>Déconnecter TikTok et annuler les vidéos</button>}
        <button className="danger-button" onClick={onDeleteAccount}>Supprimer mon compte et mes données</button>
      </section>
    </div>
  );
}

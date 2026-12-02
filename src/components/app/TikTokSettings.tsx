import { Icon } from "@/components/app/Icon";
import type { Creator } from "@/components/app/types";

type Props = {
  creator: Creator;
  privacyLevel: string;
  onPrivacyLevelChange: (value: string) => void;
  allowComment: boolean;
  onAllowCommentChange: (value: boolean) => void;
  allowDuet: boolean;
  onAllowDuetChange: (value: boolean) => void;
  allowStitch: boolean;
  onAllowStitchChange: (value: boolean) => void;
  commercialContent: boolean;
  onCommercialContentChange: (value: boolean) => void;
  brandContent: boolean;
  onBrandContentChange: (value: boolean) => void;
  brandOrganic: boolean;
  onBrandOrganicChange: (value: boolean) => void;
  aigc: boolean;
  onAigcChange: (value: boolean) => void;
}

export function TikTokSettings({
  creator,
  privacyLevel,
  onPrivacyLevelChange,
  allowComment,
  onAllowCommentChange,
  allowDuet,
  onAllowDuetChange,
  allowStitch,
  onAllowStitchChange,
  commercialContent,
  onCommercialContentChange,
  brandContent,
  onBrandContentChange,
  brandOrganic,
  onBrandOrganicChange,
  aigc,
  onAigcChange,
}: Props) {
  const hasPublicDisclosureOption = creator.privacy_level_options.some(option => option === "PUBLIC_TO_EVERYONE" || option === "MUTUAL_FOLLOW_FRIENDS");

  return (
    <div className="tiktok-settings">
      <div className="schedule-label"><Icon name="music" /><span>Paramètres TikTok · {creator.creator_nickname}</span></div>
      <label className="field-label" htmlFor="privacy">Qui peut voir cette vidéo ?</label>
      <select id="privacy" className="text-input" value={privacyLevel} onChange={event => onPrivacyLevelChange(event.target.value)}>
        <option value="" disabled>Choisir une option</option>
        {creator.privacy_level_options.map(option => (
          <option key={option} value={option} disabled={brandContent && option !== "PUBLIC_TO_EVERYONE" && option !== "MUTUAL_FOLLOW_FRIENDS"}>
            {({ PUBLIC_TO_EVERYONE: "Tout le monde", MUTUAL_FOLLOW_FRIENDS: "Amis", FOLLOWER_OF_CREATOR: "Abonnés", SELF_ONLY: "Moi uniquement" } as Record<string, string>)[option] || option}
          </option>
        ))}
      </select>
      <div className="setting-checks">
        <label><input type="checkbox" checked={allowComment} disabled={creator.comment_disabled} onChange={event => onAllowCommentChange(event.target.checked)} />Autoriser les commentaires</label>
        <label><input type="checkbox" checked={allowDuet} disabled={creator.duet_disabled} onChange={event => onAllowDuetChange(event.target.checked)} />Autoriser les Duos</label>
        <label><input type="checkbox" checked={allowStitch} disabled={creator.stitch_disabled} onChange={event => onAllowStitchChange(event.target.checked)} />Autoriser les Collages</label>
      </div>
      <label className="commercial-toggle">
        <input type="checkbox" checked={commercialContent} onChange={event => onCommercialContentChange(event.target.checked)} />
        Cette publication fait la promotion d’une marque, d’un produit ou de mon entreprise
      </label>
      {commercialContent && (
        <div className="setting-checks disclosure-checks">
          <label><input type="checkbox" checked={brandOrganic} onChange={event => onBrandOrganicChange(event.target.checked)} />Mon entreprise</label>
          <label><input type="checkbox" checked={brandContent} disabled={!hasPublicDisclosureOption} onChange={event => onBrandContentChange(event.target.checked)} />Une marque ou un tiers</label>
          {brandOrganic && <small className="disclosure-prompt">Votre vidéo sera étiquetée « Contenu promotionnel ».</small>}
          {brandContent && <small className="disclosure-prompt">Votre vidéo sera étiquetée « Partenariat rémunéré ». La visibilité « Moi uniquement » n’est pas autorisée.</small>}
          {!hasPublicDisclosureOption && <small className="disclosure-error">TikTok autorise le contenu de marque uniquement avec une visibilité publique ou Amis.</small>}
          {!brandOrganic && !brandContent && <small className="disclosure-error">Indiquez si la vidéo promeut votre entreprise, une marque ou les deux.</small>}
        </div>
      )}
      <div className="setting-checks disclosure-checks">
        <label><input type="checkbox" checked={aigc} onChange={event => onAigcChange(event.target.checked)} />Contenu généré par IA</label>
      </div>
      <small>Durée maximale indiquée par TikTok : {creator.max_video_post_duration_sec} secondes.</small>
      {creator.creator_can_post === false && <small className="disclosure-error">TikTok indique que ce compte a atteint sa limite de publications pour aujourd’hui. Réessayez plus tard.</small>}
      {!creator.clientAudited && <small className="audit-note">En attente de l’audit TikTok : seules les publications « Moi uniquement » sont disponibles, et l’application est limitée à 5 créateurs actifs par période de 24 h.</small>}
      {!creator.clientDomainVerified && <small className="audit-note">Avant toute programmation, vérifiez le préfixe HTTPS de diffusion des vidéos dans TikTok Developer. Consultez PLAN.md.</small>}
    </div>
  );
}

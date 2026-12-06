import type { ChangeEventHandler, DragEventHandler, FormEventHandler, RefObject } from "react";
import { Icon } from "@/components/app/Icon";
import { TikTokSettings } from "@/components/app/TikTokSettings";
import { VideoUploader } from "@/components/app/VideoUploader";
import type { Creator } from "@/components/app/types";

type Props = {
  editing: string | null;
  saving: boolean;
  activeCount: number;
  canPublish: boolean;
  error: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  file: File | null;
  preview: string;
  durationSeconds: number;
  coverTimestampMs: number;
  uploadStage: "idle" | "uploading" | "preparing";
  uploadProgress: number;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileChange: ChangeEventHandler<HTMLInputElement>;
  onDrop: DragEventHandler<HTMLDivElement>;
  onRemoveFile: () => void;
  onDurationChange: (duration: number) => void;
  onCoverTimestampChange: (timestamp: number) => void;
  title: string;
  onTitleChange: (value: string) => void;
  caption: string;
  onCaptionChange: (value: string) => void;
  scheduledAt: string;
  onScheduledAtChange: (value: string) => void;
  creator: Creator | null;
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
  consent: boolean;
  onConsentChange: (value: boolean) => void;
};

export function ComposerForm(props: Props) {
  return (
    <form className="composer card" onSubmit={props.onSubmit}>
      <div className="section-heading">
        <div><span className="step-number">01</span><h2>{props.editing ? "Modifier la publication" : "Préparer une vidéo"}</h2></div>
        <span className="private-chip"><Icon name="lock" />Vos vidéos restent privées</span>
      </div>
      <div className="composer-grid">
        <VideoUploader
          fileInputRef={props.fileInputRef}
          file={props.file}
          preview={props.preview}
          durationSeconds={props.durationSeconds}
          coverTimestampMs={props.coverTimestampMs}
          uploadStage={props.uploadStage}
          uploadProgress={props.uploadProgress}
          onFileChange={props.onFileChange}
          onDrop={props.onDrop}
          onRemove={props.onRemoveFile}
          onDurationChange={props.onDurationChange}
          onCoverTimestampChange={props.onCoverTimestampChange}
        />
        <div className="details-column">
          <label className="field-label" htmlFor="title">Titre <span>Requis</span></label>
          <input id="title" className="text-input" maxLength={100} placeholder="Donnez un nom à votre vidéo" value={props.title} onChange={event => props.onTitleChange(event.target.value)} />
          <div className="label-row">
            <label className="field-label" htmlFor="caption">Légende <span>Optionnel</span></label>
            <span className="char-count">{props.caption.length}/2200</span>
          </div>
          <textarea id="caption" className="text-input caption-input" maxLength={2200} placeholder="Racontez votre histoire… Ajoutez des #hashtags" value={props.caption} onChange={event => props.onCaptionChange(event.target.value)} />
          <div className="schedule-label"><Icon name="calendar" /><span>Date de publication</span></div>
          <input className="text-input datetime-input" aria-label="Date et heure de publication" type="datetime-local" value={props.scheduledAt} onChange={event => props.onScheduledAtChange(event.target.value)} />
          <div className="timezone-note"><Icon name="globe" />Heure locale · {Intl.DateTimeFormat().resolvedOptions().timeZone}</div>
          <div className="timezone-note"><Icon name="info" />La vidéo part automatiquement dans les ~15 minutes qui suivent l’heure choisie.</div>
          {props.creator && (
            <TikTokSettings
              creator={props.creator}
              privacyLevel={props.privacyLevel}
              onPrivacyLevelChange={props.onPrivacyLevelChange}
              allowComment={props.allowComment}
              onAllowCommentChange={props.onAllowCommentChange}
              allowDuet={props.allowDuet}
              onAllowDuetChange={props.onAllowDuetChange}
              allowStitch={props.allowStitch}
              onAllowStitchChange={props.onAllowStitchChange}
              commercialContent={props.commercialContent}
              onCommercialContentChange={props.onCommercialContentChange}
              brandContent={props.brandContent}
              onBrandContentChange={props.onBrandContentChange}
              brandOrganic={props.brandOrganic}
              onBrandOrganicChange={props.onBrandOrganicChange}
              aigc={props.aigc}
              onAigcChange={props.onAigcChange}
            />
          )}
        </div>
      </div>
      <label className="consent-row">
        <input type="checkbox" checked={props.consent} onChange={event => props.onConsentChange(event.target.checked)} />
        <span>
          J’autorise Publish My Vidéo à envoyer cette vidéo à TikTok à la date prévue, avec la légende et les paramètres sélectionnés. TikTok peut prendre quelques minutes pour traiter la publication. <br />
          {props.brandContent ? (
            <>
              <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">By posting, you agree to TikTok&apos;s Branded Content Policy</a>
              {" "}and{" "}
              <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a>.
            </>
          ) : (
            <>By posting, you agree to TikTok&apos;s <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a>.</>
          )}
        </span>
      </label>
      {props.error && <p className="form-error" role="alert"><Icon name="alert" />{props.error}</p>}
      <div className="composer-footer">
        <span className="footer-hint"><Icon name="info" />Vous pourrez modifier ou annuler avant la publication.</span>
        <button
          className="primary-button"
          type="submit"
          disabled={props.saving || (props.activeCount >= 6 && !props.editing) || !props.canPublish || !props.creator?.clientDomainVerified || props.creator.creator_can_post === false || (props.commercialContent && !props.brandContent && !props.brandOrganic)}
        >
          {props.saving ? "Enregistrement…" : props.editing ? "Enregistrer" : "Programmer"}<Icon name="arrow" />
        </button>
      </div>
    </form>
  );
}

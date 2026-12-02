import { useRef, type ChangeEventHandler, type DragEventHandler, type RefObject } from "react";
import { Icon } from "@/components/app/Icon";

type Props = {
  fileInputRef: RefObject<HTMLInputElement | null>;
  file: File | null;
  preview: string;
  durationSeconds: number;
  coverTimestampMs: number;
  onFileChange: ChangeEventHandler<HTMLInputElement>;
  onDrop: DragEventHandler<HTMLDivElement>;
  onRemove: () => void;
  onDurationChange: (duration: number) => void;
  onCoverTimestampChange: (timestamp: number) => void;
};

export function VideoUploader({
  fileInputRef,
  file,
  preview,
  durationSeconds,
  coverTimestampMs,
  onFileChange,
  onDrop,
  onRemove,
  onDurationChange,
  onCoverTimestampChange,
}: Props) {
  const previewVideo = useRef<HTMLVideoElement>(null);
  const coverMaxMs = Math.max(0, Math.floor(durationSeconds * 1000) - 1);

  return (
    <div className="upload-column">
      <input ref={fileInputRef} className="visually-hidden" type="file" accept="video/*" onChange={onFileChange} />
      <div
        className={`upload-zone ${file ? "has-file" : ""}`}
        onDragOver={event => event.preventDefault()}
        onDrop={onDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={event => { if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click(); }}
      >
        {preview ? (
          <>
            <video
              ref={previewVideo}
              src={preview}
              className="video-preview"
              controls
              onLoadedMetadata={event => onDurationChange(event.currentTarget.duration)}
              onClick={event => event.stopPropagation()}
            />
            <div className="file-meta">
              <span>{file?.name}{durationSeconds > 0 ? ` · ${Math.round(durationSeconds)} s` : ""}</span>
              <button type="button" className="remove-file" onClick={event => { event.stopPropagation(); onRemove(); }}>Retirer</button>
            </div>
          </>
        ) : (
          <>
            <div className="upload-icon"><Icon name="upload" /></div>
            <strong>Glissez votre vidéo ici</strong>
            <span>ou <span className="text-accent">parcourez vos fichiers</span></span>
            <small>MP4, WebM ou MOV · 500 Mo maximum</small>
          </>
        )}
      </div>
      {file && durationSeconds > 0 && (
        <div className="cover-picker">
          <label className="field-label" htmlFor="cover-timestamp">
            Image de couverture <span>{(coverTimestampMs / 1000).toFixed(1)} s</span>
          </label>
          <input
            id="cover-timestamp"
            type="range"
            min="0"
            max={coverMaxMs}
            step="100"
            value={Math.min(coverTimestampMs, coverMaxMs)}
            aria-valuetext={`${(coverTimestampMs / 1000).toFixed(1)} secondes`}
            onClick={event => event.stopPropagation()}
            onKeyDown={event => event.stopPropagation()}
            onChange={event => {
              const timestamp = Number(event.target.value);
              onCoverTimestampChange(timestamp);
              if (previewVideo.current) previewVideo.current.currentTime = timestamp / 1000;
            }}
          />
          <small>Faites défiler la vidéo pour choisir l’image affichée sur TikTok.</small>
        </div>
      )}
      <div className="upload-footnote"><Icon name="shield" /><span>Formats vidéo pris en charge · stockage privé</span></div>
    </div>
  );
}

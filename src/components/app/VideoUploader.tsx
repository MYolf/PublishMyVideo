import { useRef, useState, type ChangeEventHandler, type DragEvent, type DragEventHandler, type RefObject } from "react";
import { Icon } from "@/components/app/Icon";

type Props = {
  fileInputRef: RefObject<HTMLInputElement | null>;
  file: File | null;
  preview: string;
  durationSeconds: number;
  coverTimestampMs: number;
  uploadStage: "idle" | "uploading" | "preparing";
  uploadProgress: number;
  onFileChange: ChangeEventHandler<HTMLInputElement>;
  onDrop: DragEventHandler<HTMLDivElement>;
  onRemove: () => void;
  onDurationChange: (duration: number) => void;
  onCoverTimestampChange: (timestamp: number) => void;
};

function formatSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

function formatDuration(seconds: number) {
  if (seconds >= 60) {
    const minutes = Math.floor(seconds / 60);
    const rest = Math.round(seconds % 60);
    return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  }
  return `${Math.round(seconds * 10) / 10} s`;
}

export function VideoUploader({
  fileInputRef,
  file,
  preview,
  durationSeconds,
  coverTimestampMs,
  uploadStage,
  uploadProgress,
  onFileChange,
  onDrop,
  onRemove,
  onDurationChange,
  onCoverTimestampChange,
}: Props) {
  const previewVideo = useRef<HTMLVideoElement>(null);
  // Nested dragleave events fire while crossing children; a counter keeps the
  // highlight stable until the pointer truly leaves the zone.
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const coverMaxMs = Math.max(0, Math.floor(durationSeconds * 1000) - 1);
  const busy = uploadStage !== "idle";

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    dragDepth.current = 0;
    setDragging(false);
    onDrop(event);
  }

  function openPicker() {
    if (!busy) fileInputRef.current?.click();
  }

  return (
    <div className="upload-column">
      <input ref={fileInputRef} className="visually-hidden" type="file" accept="video/*" onChange={onFileChange} />
      <div
        className={`upload-zone ${file ? "has-file" : ""} ${dragging ? "is-dragging" : ""} ${busy ? "is-busy" : ""}`}
        onDragOver={event => event.preventDefault()}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={openPicker}
        role="button"
        tabIndex={0}
        aria-disabled={busy}
        onKeyDown={event => { if (event.key === "Enter" || event.key === " ") openPicker(); }}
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
              <span className="file-name" title={file?.name}>{file?.name}</span>
              <div className="file-row">
                <span className="file-badge">{formatSize(file?.size ?? 0)}</span>
                {durationSeconds > 0 && <span className="file-badge">{formatDuration(durationSeconds)}</span>}
                <span className="file-actions">
                  <button type="button" className="file-action" onClick={event => { event.stopPropagation(); openPicker(); }}>Changer</button>
                  <button type="button" className="file-action file-action--danger" onClick={event => { event.stopPropagation(); onRemove(); }}>Retirer</button>
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="upload-icon"><Icon name="upload" /></div>
            <strong>{dragging ? "Déposez votre vidéo ici" : "Glissez votre vidéo ici"}</strong>
            <span>ou <span className="text-accent">parcourez vos fichiers</span></span>
            <small>MP4, WebM ou MOV · 500 Mo maximum · prêt pour TikTok</small>
          </>
        )}
      </div>
      {busy && (
        <div className="upload-progress" role="status" aria-live="polite">
          <div className="progress-head">
            <span>{uploadStage === "uploading" ? "Téléversement de votre vidéo…" : "Préparation pour TikTok · conversion H.264…"}</span>
            {uploadStage === "uploading" && <span className="progress-pct">{uploadProgress} %</span>}
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill${uploadStage === "preparing" ? " progress-fill--indeterminate" : ""}`}
              style={uploadStage === "uploading" ? { width: `${uploadProgress}%` } : undefined}
            />
          </div>
        </div>
      )}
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

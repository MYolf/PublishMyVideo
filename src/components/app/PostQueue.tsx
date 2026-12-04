import { useState } from "react";
import { Icon } from "@/components/app/Icon";
import type { Post } from "@/components/app/types";

const ACTIVE_STATUSES = ["scheduled", "publishing", "processing", "failed"];
// Keep the history section light: the most recent wins, older ones are counted only.
const PUBLISHED_SHOWN = 15;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

const STATUS_LABELS: Record<string, string> = {
  scheduled: "Programmée",
  publishing: "Envoi en cours",
  processing: "Traitement TikTok",
  published: "Publiée",
  failed: "Échec",
  cancelled: "Annulée",
};

type Props = {
  posts: Post[];
  activeCount: number;
  refreshing: boolean;
  onRefresh: () => void;
  onDeletePublished: (ids: string[]) => Promise<boolean>;
  onEdit: (post: Post) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
};

export function PostQueue({ posts, activeCount, refreshing, onRefresh, onDeletePublished, onEdit, onRemove, onRetry }: Props) {
  // "À venir" keeps only entries that still need attention; published ones move to the
  // history section below and cancelled ones stay hidden entirely.
  const queuePosts = posts.filter(post => ACTIVE_STATUSES.includes(post.status));
  const published = posts
    .filter(post => post.status === "published")
    .sort((a, b) => new Date(b.publishedAt ?? b.scheduledAt).getTime() - new Date(a.publishedAt ?? a.scheduledAt).getTime());
  const shownPublished = published.slice(0, PUBLISHED_SHOWN);
  const hiddenPublished = published.length - shownPublished.length;
  const [selected, setSelected] = useState<string[]>([]);
  const selectedIds = shownPublished.filter(post => selected.includes(post.id)).map(post => post.id);
  const allSelected = shownPublished.length > 0 && selectedIds.length === shownPublished.length;

  function toggleSelected(id: string) {
    setSelected(current => (current.includes(id) ? current.filter(value => value !== id) : [...current, id]));
  }

  function toggleAll() {
    setSelected(allSelected ? [] : shownPublished.map(post => post.id));
  }

  async function deleteSelection() {
    if (await onDeletePublished(selectedIds)) setSelected([]);
  }

  return (
    <>
      <section className="queue-section">
        <div className="queue-heading">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" />VOTRE FILE D’ATTENTE</div>
            <h2>À venir <span className="count-pill">{activeCount} / 6</span></h2>
          </div>
          <div className="queue-tools">
            <div className="queue-caption">Les prochaines, en premier <Icon name="sort" /></div>
            <button
              type="button"
              className={`refresh-button${refreshing ? " is-refreshing" : ""}`}
              onClick={onRefresh}
              aria-label="Actualiser la file d’attente"
              title="Actualiser"
            ><Icon name="retry" /></button>
          </div>
        </div>
        {queuePosts.length ? (
          <div className="post-list">
            {queuePosts.map((post, index) => (
              <article className="post-card" key={post.id}>
                <div className="post-thumb">
                  <div className="thumb-gradient" />
                  <span className="play-mark"><Icon name="play" /></span>
                  <span className="thumb-index">{String(index + 1).padStart(2, "0")}</span>
                </div>
                <div className="post-main">
                  <div className="post-title-row">
                    <h3>{post.title}</h3>
                    <span className={`scheduled-badge badge-${post.status}`}><i />{STATUS_LABELS[post.status] || post.status}</span>
                  </div>
                  <p>{post.caption || post.fileName}{post.error ? ` · ${post.error}` : ""}</p>
                  <div className="post-meta">
                    <span><Icon name="calendar" />{formatDate(post.scheduledAt)}</span>
                    <span className="meta-divider" />
                    <span><Icon name="film" />{post.size > 0 ? `${(post.size / 1024 / 1024).toFixed(1)} Mo` : post.fileName}</span>
                    {post.tiktokPostId && (<><span className="meta-divider" /><span><Icon name="check" />TikTok · {post.tiktokPostId}</span></>)}
                  </div>
                </div>
                <div className="post-actions">
                  {post.status === "scheduled" && (
                    <>
                      <button onClick={() => onEdit(post)} aria-label={`Modifier ${post.title}`} title="Modifier"><Icon name="edit" /></button>
                      <button onClick={() => onRemove(post.id)} aria-label={`Supprimer ${post.title}`} title="Supprimer"><Icon name="trash" /></button>
                    </>
                  )}
                  {post.status === "failed" && post.retryAllowed && <button onClick={() => onRetry(post.id)} aria-label={`Réessayer ${post.title}`} title="Réessayer"><Icon name="retry" /></button>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><Icon name="calendar" /></div>
            <strong>Votre prochaine vidéo commence ici</strong>
            <span>Importez une vidéo pour planifier votre première publication.</span>
          </div>
        )}
        {activeCount >= 6 && <div className="limit-note"><Icon name="info" />Vous avez atteint la limite de 6 vidéos programmées. Une fois qu’une vidéo sera publiée, vous pourrez en programmer une nouvelle.</div>}
      </section>
      {published.length > 0 && (
        <section className="queue-section published-section" aria-label="Vidéos publiées">
          <div className="queue-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" />HISTORIQUE</div>
              <h2>Publié <span className="count-pill count-pill--soft">{published.length}</span></h2>
            </div>
            <div className="queue-caption">Vos dernières vidéos en ligne</div>
          </div>
          <div className="published-note"><Icon name="info" />Supprimer ici n’efface pas les vidéos sur TikTok — seul l’historique de l’application est retiré.</div>
          <div className="bulk-bar">
            <label className="bulk-select">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Tout sélectionner" />
              Tout sélectionner
            </label>
            <button
              type="button"
              className="bulk-delete"
              disabled={selectedIds.length === 0}
              onClick={() => void deleteSelection()}
            >Supprimer ({selectedIds.length})</button>
          </div>
          <div className="post-list">
            {shownPublished.map(post => (
              <article className="post-card post-card--published" key={post.id}>
                <div className="post-thumb">
                  <div className="thumb-gradient" />
                  <span className="play-mark"><Icon name="play" /></span>
                </div>
                <div className="post-main">
                  <div className="post-title-row">
                    <h3>{post.title}</h3>
                    <span className="scheduled-badge badge-published"><i />Publiée</span>
                  </div>
                  <p>{post.caption || post.fileName}</p>
                  <div className="post-meta">
                    <span><Icon name="check" />Publié le {formatDate(post.publishedAt ?? post.scheduledAt)}</span>
                    {post.tiktokPostId && (<><span className="meta-divider" /><span><Icon name="film" />TikTok · {post.tiktokPostId}</span></>)}
                  </div>
                </div>
                <div className="post-actions">
                  <input
                    type="checkbox"
                    className="post-check"
                    checked={selected.includes(post.id)}
                    onChange={() => toggleSelected(post.id)}
                    aria-label={`Sélectionner ${post.title}`}
                    title="Sélectionner"
                  />
                  <button onClick={() => void onDeletePublished([post.id])} aria-label={`Supprimer ${post.title} de l’historique`} title="Supprimer de l’historique"><Icon name="trash" /></button>
                </div>
              </article>
            ))}
          </div>
          {hiddenPublished > 0 && (
            <div className="published-more">+ {hiddenPublished} publication{hiddenPublished > 1 ? "s" : ""} plus ancienne{hiddenPublished > 1 ? "s" : ""}</div>
          )}
        </section>
      )}
    </>
  );
}

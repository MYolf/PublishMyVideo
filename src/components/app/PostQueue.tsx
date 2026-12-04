import { Icon } from "@/components/app/Icon";
import type { Post } from "@/components/app/types";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function formatSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

type Props = {
  posts: Post[];
  activeCount: number;
  refreshing: boolean;
  onRefresh: () => void;
  onEdit: (post: Post) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
};

export function PostQueue({ posts, activeCount, refreshing, onRefresh, onEdit, onRemove, onRetry }: Props) {
  // Published and cancelled posts are finished: their media is already deleted server-side,
  // so only entries that still need attention stay in the "À venir" list.
  const queuePosts = posts.filter(post => post.status !== "published" && post.status !== "cancelled");
  return (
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
                  <span className={`scheduled-badge badge-${post.status}`}><i />{({ scheduled: "Programmée", publishing: "Envoi en cours", processing: "Traitement TikTok", published: "Publiée", failed: "Échec", cancelled: "Annulée" } as Record<string, string>)[post.status] || post.status}</span>
                </div>
                <p>{post.caption || post.fileName}{post.error ? ` · ${post.error}` : ""}</p>
                <div className="post-meta">
                  <span><Icon name="calendar" />{formatDate(post.scheduledAt)}</span>
                  <span className="meta-divider" />
                  <span><Icon name="film" />{formatSize(post.size)}</span>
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
  );
}

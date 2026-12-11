"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { AccountDialog } from "@/components/app/AccountDialog";
import { AppFooter } from "@/components/app/AppFooter";
import { AppHeader } from "@/components/app/AppHeader";
import { AppIntro } from "@/components/app/AppIntro";
import { ComposerForm } from "@/components/app/ComposerForm";
import { Icon } from "@/components/app/Icon";
import { LoadingScreen } from "@/components/app/LoadingScreen";
import { LoginScreen } from "@/components/app/LoginScreen";
import { PostQueue } from "@/components/app/PostQueue";
import type { Creator, Post, TikTokAccount, User } from "@/components/app/types";

// Follows an upload that TikTok would not accept as-is while the worker converts it
// to H.264. Polls the upload status until it is schedulable, failed, or timed out.
async function waitForUploadReady(id: string, maxAttempts: number, intervalMs: number): Promise<"ready" | "failed" | "timeout"> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch(`/api/uploads/${id}`, { cache: "no-store" });
    if (response.ok) {
      const data = await response.json() as { status?: string };
      if (data.status === "ready") return "ready";
      if (data.status === "deleted" || data.status === "attached" || data.status === "purged") return "failed";
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  return "timeout";
}

// XMLHttpRequest (not fetch) is required to report real upload progress to the user.
function putWithProgress(url: string, headers: Record<string, string>, body: File, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); };
    request.onload = () => { if (request.status >= 200 && request.status < 300) resolve(); else reject(new Error(`UPLOAD_HTTP_${request.status}`)); };
    request.onerror = () => reject(new Error("UPLOAD_NETWORK"));
    request.send(body);
  });
}

export default function App() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<TikTokAccount | null>(null);
  const [creator, setCreator] = useState<Creator | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [uploadStage, setUploadStage] = useState<"idle" | "uploading" | "preparing">("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [coverTimestampMs, setCoverTimestampMs] = useState(0);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [privacyLevel, setPrivacyLevel] = useState("");
  const [allowComment, setAllowComment] = useState(false);
  const [allowDuet, setAllowDuet] = useState(false);
  const [allowStitch, setAllowStitch] = useState(false);
  const [commercialContent, setCommercialContent] = useState(false);
  const [brandContent, setBrandContent] = useState(false);
  const [brandOrganic, setBrandOrganic] = useState(false);
  const [aigc, setAigc] = useState(false);
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(window.location.search);
    if (query.get("setup")) window.setTimeout(() => setServerError("Les services de l’application ne sont pas encore configurés. Consultez PLAN.md pour la liste de mise en route."), 0);
    if (query.get("auth") === "error") window.setTimeout(() => setServerError(query.get("reason") === "publish_scope_missing" ? "TikTok n’a pas accordé l’autorisation video.publish. Vérifiez les accès de l’application développeur." : "La connexion n’a pas abouti. Vérifiez les autorisations et réessayez."), 0);

    async function load() {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 503 ? "Le serveur n’est pas encore configuré. Consultez PLAN.md pour la mise en route." : "Impossible de vérifier la session.");
        const data = await response.json();
        if (!active) return;
        setUser(data.user);
        setAccount(data.tiktokAccount);
        if (data.user) {
          const postsResponse = await fetch("/api/posts", { cache: "no-store" });
          if (!postsResponse.ok) throw new Error("Impossible de charger vos programmations.");
          const postsData = await postsResponse.json();
          if (active) setPosts(postsData.posts);
          if (data.tiktokAccount?.canPublish) {
            const creatorResponse = await fetch("/api/tiktok/creator-info", { cache: "no-store" });
            if (creatorResponse.ok) {
              const profile = await creatorResponse.json();
              if (active) {
                setCreator(profile);
                setPrivacyLevel("");
              }
            }
          }
        }
      } catch (reason) {
        if (active) setServerError(reason instanceof Error ? reason.message : "Le service est indisponible.");
      } finally {
        if (active) setLoadingSession(false);
      }
    }

    void load();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    tomorrow.setMinutes(0, 0, 0);
    const local = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    window.setTimeout(() => setScheduledAt(local), 0);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);

  async function refreshPosts() {
    try {
      const response = await fetch("/api/posts", { cache: "no-store" });
      if (response.ok) setPosts((await response.json()).posts);
    } catch { /* transient network errors keep the current list */ }
  }

  async function refreshQueue() {
    setRefreshing(true);
    await refreshPosts();
    // Keep the spin visible long enough to register, even on a fast response.
    await new Promise(resolve => window.setTimeout(resolve, 450));
    setRefreshing(false);
  }

  // The worker advances publication states server-side while the page stays open, so the
  // queue is refreshed periodically and published entries disappear without a reload.
  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void refreshPosts();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [user]);

  function chooseFile(next: File | undefined) {
    if (!next) return;
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(next.type)) {
      setError("Choisissez une vidéo MP4, WebM ou QuickTime.");
      return;
    }
    if (next.size > 500 * 1024 * 1024) {
      setError("La vidéo doit faire moins de 500 Mo.");
      return;
    }
    setError("");
    setDurationSeconds(0);
    setCoverTimestampMs(0);
    setPreview(URL.createObjectURL(next));
    setFile(next);
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    chooseFile(event.dataTransfer.files[0]);
  }

  function removeFile() {
    setFile(null);
    setPreview("");
    setDurationSeconds(0);
    setCoverTimestampMs(0);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!file && !editing) { setError("Ajoutez une vidéo pour continuer."); return; }
    if (!title.trim()) { setError("Ajoutez un titre à votre publication."); return; }
    if (!user) { setError("Connectez-vous pour enregistrer une programmation."); return; }
    if (!account?.canPublish || !creator) { setError("Connectez votre compte TikTok avec l’autorisation de publication."); return; }
    if (creator.creator_can_post === false) { setError("TikTok indique que ce compte a atteint sa limite de publications pour aujourd’hui. Réessayez plus tard."); return; }
    if (!creator.clientDomainVerified) { setError("Le domaine HTTPS de diffusion des vidéos doit être vérifié dans TikTok Developer avant de programmer."); return; }
    if (!privacyLevel) { setError("Choisissez la visibilité de cette publication."); return; }
    if (commercialContent && !brandContent && !brandOrganic) { setError("Indiquez si la vidéo promeut votre entreprise, une marque ou les deux."); return; }
    if (brandContent && privacyLevel !== "PUBLIC_TO_EVERYONE" && privacyLevel !== "MUTUAL_FOLLOW_FRIENDS") { setError("Les partenariats rémunérés doivent être visibles par tout le monde ou par les amis."); return; }
    if (!consent) { setError("Confirmez votre accord pour envoyer cette vidéo à TikTok à la date prévue."); return; }
    if (!editing && durationSeconds <= 0) { setError("Attendez que la durée de la vidéo soit détectée."); return; }
    if (!editing && durationSeconds > creator.max_video_post_duration_sec) { setError(`Cette vidéo dépasse la durée maximale de ${creator.max_video_post_duration_sec} secondes autorisée par votre compte.`); return; }
    if (!scheduledAt || new Date(scheduledAt).getTime() <= Date.now() + 60_000) { setError("Choisissez une date et une heure au moins une minute dans le futur."); return; }
    if (!editing && posts.filter(post => ["scheduled", "publishing", "processing"].includes(post.status)).length >= 6) { setError("Vous avez atteint la limite de 6 vidéos programmées."); return; }

    setSaving(true);
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      let response: Response;
      if (editing) {
        response = await fetch(`/api/posts/${editing}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: title.trim(), caption: caption.trim(), scheduledAt: new Date(scheduledAt).toISOString(), timezone, consent: true }),
        });
      } else {
        const presign = await fetch("/api/uploads/presign", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ fileName: file!.name, mimeType: file!.type, size: file!.size, durationSeconds }),
        });
        const upload = await presign.json();
        if (!presign.ok) throw new Error(upload.message || (upload.error === "SERVICE_NOT_CONFIGURED" ? "Le stockage vidéo n’est pas encore configuré." : "Impossible de préparer le téléversement."));
        setUploadStage("uploading");
        setUploadProgress(0);
        try {
          await putWithProgress(upload.url, upload.headers as Record<string, string>, file!, percent => setUploadProgress(percent));
        } catch {
          throw new Error("Le téléversement vidéo a échoué. Vérifiez votre connexion et réessayez.");
        }
        setUploadStage("preparing");
        const complete = await fetch(`/api/uploads/${upload.uploadId}/complete`, { method: "POST" });
        if (!complete.ok) {
          const result = await complete.json().catch(() => null as { error?: string } | null);
          if (result?.error === "UPLOADED_FILE_MISMATCH") throw new Error("Le fichier téléversé ne correspond pas à la vidéo déclarée. Réessayez.");
          throw new Error("La vérification du fichier a échoué.");
        }
        const completeResult = await complete.json().catch(() => ({}) as { transcoding?: boolean });
        if (completeResult.transcoding) {
          // Every upload is normalized by the worker to TikTok's safest profile before it
          // can be scheduled; the progress bar below the dropzone tracks this stage.
          const outcome = await waitForUploadReady(upload.uploadId, 200, 3000);
          if (outcome === "timeout") throw new Error("La conversion de la vidéo prend trop de temps. Vérifiez que le worker de publication (npm run worker) est bien lancé, puis réessayez.");
          if (outcome !== "ready") throw new Error("La conversion automatique de votre vidéo a échoué. Essayez un fichier MP4 H.264 ou réessayez plus tard.");
        }
        response = await fetch("/api/posts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            uploadId: upload.uploadId,
            title: title.trim(),
            caption: caption.trim(),
            scheduledAt: new Date(scheduledAt).toISOString(),
            timezone,
            privacyLevel,
            disableComment: !allowComment,
            disableDuet: !allowDuet,
            disableStitch: !allowStitch,
            commercialContent,
            brandContent,
            brandOrganic,
            aigc,
            videoCoverTimestampMs: coverTimestampMs,
            consent: true,
          }),
        });
      }

      const result = await response.json();
      if (!response.ok) {
        const messages: Record<string, string> = {
          POST_LIMIT_REACHED: "Vous avez atteint la limite de 6 vidéos programmées.",
          CREATOR_POSTING_LIMIT_REACHED: "TikTok indique que ce compte a atteint sa limite de publications pour aujourd’hui. Réessayez plus tard.",
          PUBLISH_SCOPE_REQUIRED: "Autorisez la publication vidéo dans votre connexion TikTok.",
          VIDEO_DURATION_TOO_LONG: "Cette vidéo dépasse la durée maximale autorisée par TikTok.",
          PRIVACY_OPTION_UNAVAILABLE: "Cette option de confidentialité n’est plus disponible. Rechargez la page.",
          TIKTOK_DOMAIN_NOT_VERIFIED: "Le domaine de diffusion des vidéos doit d’abord être vérifié dans TikTok Developer.",
          SCHEDULE_MUST_BE_IN_FUTURE: "Choisissez une date et une heure au moins une minute dans le futur.",
          INVALID_TIMEZONE: "Impossible de confirmer votre fuseau horaire. Rechargez la page et réessayez.",
          AUDIT_REQUIRES_PRIVATE_POSTS: "En attente de l’audit TikTok : seules les publications « Moi uniquement » sont autorisées.",
          CREATOR_SETTING_UNAVAILABLE: "Les réglages d’interaction de votre compte TikTok ont changé. Rechargez la page.",
          DISCLOSURE_REQUIRED: "Indiquez si la vidéo promeut votre entreprise, une marque ou les deux.",
          DISCLOSURE_TOGGLE_REQUIRED: "La divulgation de contenu commercial doit rester cohérente. Rechargez la page.",
          BRANDED_CONTENT_REQUIRES_PUBLIC_OR_FRIENDS: "Les partenariats rémunérés doivent être visibles par tout le monde ou par les amis.",
          UPLOAD_NOT_READY: "Le fichier téléversé a expiré ou n’est plus valide. Retéléversez la vidéo et réessayez.",
          AUTHENTICATION_REQUIRED: "Votre session a expiré. Rechargez la page et reconnectez-vous.",
          INVALID_ORIGIN: "Requête refusée. Rechargez la page et réessayez.",
          INVALID_POST: "Certains champs du formulaire sont invalides.",
          INVALID_COVER_TIMESTAMP: "Choisissez une image à l’intérieur de la vidéo.",
        };
        const details = result.details ? ` (${JSON.stringify(result.details)})` : "";
        throw new Error((messages[result.error] || result.message || `La programmation n’a pas pu être enregistrée (code ${result.error || response.status}).`) + details);
      }

      const refresh = await fetch("/api/posts", { cache: "no-store" });
      if (refresh.ok) setPosts((await refresh.json()).posts);
      setNotice(editing ? "Votre programmation a été modifiée." : "Vidéo ajoutée à la file de programmation.");
      setFile(null);
      setPreview("");
      setDurationSeconds(0);
      setCoverTimestampMs(0);
      setTitle("");
      setCaption("");
      setEditing(null);
      setConsent(false);
      if (fileInput.current) fileInput.current.value = "";
      window.setTimeout(() => setNotice(""), 4500);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Une erreur est survenue. Réessayez.");
    } finally {
      setSaving(false);
      setUploadStage("idle");
      setUploadProgress(0);
    }
  }

  function editPost(post: Post) {
    setEditing(post.id);
    setTitle(post.title);
    setCaption(post.caption);
    setConsent(false);
    const date = new Date(post.scheduledAt);
    setScheduledAt(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function removePost(id: string) {
    if (!window.confirm("Supprimer cette programmation ?")) return;
    const response = await fetch(`/api/posts/${id}`, { method: "DELETE" });
    if (!response.ok) {
      setError("Cette vidéo ne peut plus être annulée car sa publication a commencé.");
      return;
    }
    setPosts(current => current.filter(post => post.id !== id));
    setNotice("Programmation supprimée.");
    window.setTimeout(() => setNotice(""), 3500);
  }

  async function retryPost(id: string) {
    const response = await fetch(`/api/posts/${id}/retry`, { method: "POST" });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error === "POST_LIMIT_REACHED" ? "Vous avez atteint la limite de 6 vidéos programmées." : "Cette publication ne peut pas être relancée.");
      return;
    }
    const refresh = await fetch("/api/posts", { cache: "no-store" });
    if (refresh.ok) setPosts((await refresh.json()).posts);
    setNotice("Nouvelle tentative programmée dans une minute.");
    window.setTimeout(() => setNotice(""), 4500);
  }

  // Removes published posts from the in-app history; the TikTok posts themselves stay online.
  async function deletePublished(ids: string[]): Promise<boolean> {
    if (!ids.length) return false;
    const message = ids.length === 1
      ? "Supprimer cette publication de l’historique ? Elle restera en ligne sur TikTok."
      : `Supprimer ${ids.length} publications de l’historique ? Elles resteront en ligne sur TikTok.`;
    if (!window.confirm(message)) return false;
    const response = await fetch("/api/posts/bulk-delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) {
      setError("Impossible de supprimer ces publications. Réessayez.");
      return false;
    }
    setPosts(current => current.filter(post => !ids.includes(post.id)));
    setNotice(ids.length === 1 ? "Publication supprimée de l’historique." : `${ids.length} publications supprimées de l’historique.`);
    window.setTimeout(() => setNotice(""), 4500);
    return true;
  }

  async function disconnectTikTok() {
    if (!window.confirm("Déconnecter TikTok ? Les publications en attente seront annulées.")) return;
    const response = await fetch("/api/tiktok/disconnect", { method: "POST" });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error === "POST_IN_PROGRESS" ? "Une publication est en cours. Réessayez une fois son traitement terminé." : "Impossible de déconnecter TikTok pour le moment.");
      setDialog(false);
      return;
    }
    setAccount(null);
    setCreator(null);
    setPrivacyLevel("");
    const refresh = await fetch("/api/posts", { cache: "no-store" });
    if (refresh.ok) setPosts((await refresh.json()).posts);
    setDialog(false);
    setNotice("Compte TikTok déconnecté et publications en attente annulées.");
  }

  async function deleteUserAccount() {
    if (!window.confirm("Supprimer définitivement votre compte et toutes ses données ? Cette action ne peut pas être annulée.")) return;
    const response = await fetch("/api/account", { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error === "POST_IN_PROGRESS" ? "Une publication est en cours. Réessayez une fois son traitement terminé." : "Impossible de supprimer le compte pour le moment.");
      setDialog(false);
      return;
    }
    if (result.cleanupPending) window.alert("Votre compte est supprimé. L’effacement des fichiers privés se terminera dès que le stockage sera joignable.");
    setUser(null);
    setAccount(null);
    setPosts([]);
    setCreator(null);
    setDialog(false);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setAccount(null);
    setPosts([]);
    setCreator(null);
  }

  if (loadingSession) return <LoadingScreen />;
  if (!user) return <LoginScreen serverError={serverError} />;

  const activeCount = posts.filter(post => ["scheduled", "publishing", "processing"].includes(post.status)).length;

  return (
    <main className="app-shell">
      <AppHeader
        mode="authenticated"
        user={user}
        account={account}
        onLogout={() => void logout()}
      />
      <AppIntro description="Préparez vos vidéos et organisez vos prochaines publications TikTok." />
      {notice && <div className="toast" role="status"><Icon name="check" />{notice}<button onClick={() => setNotice("")} aria-label="Fermer">×</button></div>}
      {serverError && <div className="limit-note"><Icon name="info" />{serverError}</div>}
      {account && !account.canPublish && <div className="limit-note"><Icon name="info" />TikTok est connecté pour la connexion au compte, mais l’autorisation `video.publish` n’est pas encore accordée. Reconnectez le compte pour demander l’accès à la publication.</div>}

      <ComposerForm
        editing={editing}
        saving={saving}
        activeCount={activeCount}
        canPublish={Boolean(account?.canPublish)}
        error={error}
        onSubmit={submit}
        file={file}
        preview={preview}
        durationSeconds={durationSeconds}
        coverTimestampMs={coverTimestampMs}
        uploadStage={uploadStage}
        uploadProgress={uploadProgress}
        fileInputRef={fileInput}
        onFileChange={onFileChange}
        onDrop={onDrop}
        onRemoveFile={removeFile}
        onDurationChange={setDurationSeconds}
        onCoverTimestampChange={setCoverTimestampMs}
        title={title}
        onTitleChange={setTitle}
        caption={caption}
        onCaptionChange={setCaption}
        scheduledAt={scheduledAt}
        onScheduledAtChange={setScheduledAt}
        creator={creator}
        privacyLevel={privacyLevel}
        onPrivacyLevelChange={setPrivacyLevel}
        allowComment={allowComment}
        onAllowCommentChange={setAllowComment}
        allowDuet={allowDuet}
        onAllowDuetChange={setAllowDuet}
        allowStitch={allowStitch}
        onAllowStitchChange={setAllowStitch}
        commercialContent={commercialContent}
        onCommercialContentChange={value => {
          setCommercialContent(value);
          if (!value) {
            setBrandContent(false);
            setBrandOrganic(false);
          }
        }}
        brandContent={brandContent}
        onBrandContentChange={setBrandContent}
        brandOrganic={brandOrganic}
        onBrandOrganicChange={setBrandOrganic}
        aigc={aigc}
        onAigcChange={setAigc}
        consent={consent}
        onConsentChange={setConsent}
      />
      <PostQueue
        posts={posts}
        activeCount={activeCount}
        refreshing={refreshing}
        onRefresh={() => void refreshQueue()}
        onDeletePublished={deletePublished}
        onEdit={editPost}
        onRemove={id => void removePost(id)}
        onRetry={id => void retryPost(id)}
      />
      <AppFooter />
      <AccountDialog
        open={dialog}
        account={account}
        onClose={() => setDialog(false)}
        onDisconnect={() => void disconnectTikTok()}
        onDeleteAccount={() => void deleteUserAccount()}
      />
    </main>
  );
}

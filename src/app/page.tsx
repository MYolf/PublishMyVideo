"use client";

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";

type Post = { id: string; title: string; caption: string; scheduledAt: string; fileName: string; size: number; status: string; timezone: string; error: string | null; retryAllowed: boolean };
type Creator = { creator_username: string; creator_nickname: string; creator_avatar_url: string; privacy_level_options: string[]; comment_disabled: boolean; duet_disabled: boolean; stitch_disabled: boolean; max_video_post_duration_sec: number; clientAudited: boolean; clientDomainVerified: boolean };

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function formatSize(bytes: number) { return `${(bytes / 1024 / 1024).toFixed(1)} Mo`; }

export default function Home() {
  const fileInput = useRef<HTMLInputElement>(null);
  const previewVideo = useRef<HTMLVideoElement>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [user, setUser] = useState<{ display_name: string; email: string | null; avatar_url: string | null } | null>(null);
  const [account, setAccount] = useState<{ displayName: string; username: string | null; canPublish: boolean } | null>(null);
  const [creator, setCreator] = useState<Creator | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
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
        setUser(data.user); setAccount(data.tiktokAccount);
        if (data.user) {
          const postsResponse = await fetch("/api/posts", { cache: "no-store" });
          if (!postsResponse.ok) throw new Error("Impossible de charger vos programmations.");
          const postsData = await postsResponse.json();
          if (active) setPosts(postsData.posts);
          if (data.tiktokAccount?.canPublish) {
            const creatorResponse = await fetch("/api/tiktok/creator-info", { cache: "no-store" });
            if (creatorResponse.ok) {
              const profile = await creatorResponse.json();
              if (active) { setCreator(profile); setPrivacyLevel(""); }
            }
          }
        }
      } catch (reason) { if (active) setServerError(reason instanceof Error ? reason.message : "Le service est indisponible."); }
      finally { if (active) setLoadingSession(false); }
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

  function chooseFile(next: File | undefined) {
    if (!next) return;
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(next.type)) { setError("Choisissez une vidéo MP4, WebM ou QuickTime."); return; }
    if (next.size > 500 * 1024 * 1024) { setError("La vidéo doit faire moins de 500 Mo."); return; }
    setError(""); setDurationSeconds(0); setCoverTimestampMs(0); setPreview(URL.createObjectURL(next)); setFile(next);
  }
  function onFileChange(event: ChangeEvent<HTMLInputElement>) { chooseFile(event.target.files?.[0]); }
  function onDrop(event: DragEvent<HTMLDivElement>) { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!file && !editing) { setError("Ajoutez une vidéo pour continuer."); return; }
    if (!title.trim()) { setError("Ajoutez un titre à votre publication."); return; }
    if (!user) { setError("Connectez-vous pour enregistrer une programmation."); return; }
    if (!account?.canPublish || !creator) { setError("Connectez votre compte TikTok avec l’autorisation de publication."); return; }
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
        response = await fetch(`/api/posts/${editing}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: title.trim(), caption: caption.trim(), scheduledAt: new Date(scheduledAt).toISOString(), timezone, consent: true }) });
      } else {
        const presign = await fetch("/api/uploads/presign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fileName: file!.name, mimeType: file!.type, size: file!.size, durationSeconds }) });
        const upload = await presign.json();
        if (!presign.ok) throw new Error(upload.message || (upload.error === "SERVICE_NOT_CONFIGURED" ? "Le stockage vidéo n’est pas encore configuré." : "Impossible de préparer le téléversement."));
        const transfer = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: file });
        if (!transfer.ok) throw new Error("Le téléversement vidéo a échoué. Réessayez.");
        const complete = await fetch(`/api/uploads/${upload.uploadId}/complete`, { method: "POST" });
        if (!complete.ok) throw new Error("La vérification du fichier a échoué.");
        response = await fetch("/api/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uploadId: upload.uploadId, title: title.trim(), caption: caption.trim(), scheduledAt: new Date(scheduledAt).toISOString(), timezone, privacyLevel, disableComment: !allowComment, disableDuet: !allowDuet, disableStitch: !allowStitch, commercialContent, brandContent, brandOrganic, aigc, videoCoverTimestampMs: coverTimestampMs, consent: true }) });
      }
      const result = await response.json();
      if (!response.ok) {
        const messages: Record<string, string> = {
          POST_LIMIT_REACHED: "Vous avez atteint la limite de 6 vidéos programmées.",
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
      setFile(null); setPreview(""); setDurationSeconds(0); setCoverTimestampMs(0); setTitle(""); setCaption(""); setEditing(null); setConsent(false); if (fileInput.current) fileInput.current.value = "";
      window.setTimeout(() => setNotice(""), 4500);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Une erreur est survenue. Réessayez."); }
    finally { setSaving(false); }
  }
  function editPost(post: Post) {
    setEditing(post.id); setTitle(post.title); setCaption(post.caption);
    setConsent(false);
    const date = new Date(post.scheduledAt); setScheduledAt(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function removePost(id: string) {
    if (!window.confirm("Supprimer cette programmation ?")) return;
    const response = await fetch(`/api/posts/${id}`, { method: "DELETE" });
    if (!response.ok) { setError("Cette vidéo ne peut plus être annulée car sa publication a commencé."); return; }
    setPosts(current => current.filter(post => post.id !== id)); setNotice("Programmation supprimée.");
    window.setTimeout(() => setNotice(""), 3500);
  }
  async function retryPost(id: string) {
    const response = await fetch(`/api/posts/${id}/retry`, { method: "POST" });
    const result = await response.json();
    if (!response.ok) { setError(result.error === "POST_LIMIT_REACHED" ? "Vous avez atteint la limite de 6 vidéos programmées." : "Cette publication ne peut pas être relancée."); return; }
    const refresh = await fetch("/api/posts", { cache: "no-store" });
    if (refresh.ok) setPosts((await refresh.json()).posts);
    setNotice("Nouvelle tentative programmée dans une minute.");
    window.setTimeout(() => setNotice(""), 4500);
  }
  async function disconnectTikTok() {
    if (!window.confirm("Déconnecter TikTok ? Les publications en attente seront annulées.")) return;
    const response = await fetch("/api/tiktok/disconnect", { method: "POST" });
    const result = await response.json();
    if (!response.ok) { setError(result.error === "POST_IN_PROGRESS" ? "Une publication est en cours. Réessayez une fois son traitement terminé." : "Impossible de déconnecter TikTok pour le moment."); setDialog(false); return; }
    setAccount(null); setCreator(null); setPrivacyLevel("");
    const refresh = await fetch("/api/posts", { cache: "no-store" });
    if (refresh.ok) setPosts((await refresh.json()).posts);
    setDialog(false); setNotice("Compte TikTok déconnecté et publications en attente annulées.");
  }
  async function deleteUserAccount() {
    if (!window.confirm("Supprimer définitivement votre compte et toutes ses données ? Cette action ne peut pas être annulée.")) return;
    const response = await fetch("/api/account", { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setError(result.error === "POST_IN_PROGRESS" ? "Une publication est en cours. Réessayez une fois son traitement terminé." : "Impossible de supprimer le compte pour le moment."); setDialog(false); return; }
    if (result.cleanupPending) window.alert("Votre compte est supprimé. L’effacement des fichiers privés se terminera dès que le stockage sera joignable.");
    setUser(null); setAccount(null); setPosts([]); setCreator(null); setDialog(false);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null); setAccount(null); setPosts([]); setCreator(null);
  }
  const activeCount = posts.filter(post => ["scheduled", "publishing", "processing"].includes(post.status)).length;
  const coverMaxMs = Math.max(0, Math.floor(durationSeconds * 1000) - 1);

  if (loadingSession) return <main className="app-shell"><header className="topbar"><a className="brand" href="#home"><span className="brand-mark"><Icon name="spark" /></span><span>plan<span className="brand-light">tok</span></span></a></header><section className="intro"><div className="eyebrow"><span className="eyebrow-line" />VOTRE STUDIO DE PUBLICATION</div><h1>Vos idées, au bon<br className="desktop-break" /> moment.</h1><p>Préparez vos vidéos et organisez vos prochaines publications TikTok.</p></section><div className="empty-state"><strong>Connexion sécurisée…</strong><span>Nous chargeons votre espace.</span></div></main>;

  if (!user) return <main className="app-shell">
    <header className="topbar"><a className="brand" href="#home"><span className="brand-mark"><Icon name="spark" /></span><span>plan<span className="brand-light">tok</span></span></a><span className="private-chip"><Icon name="lock" />Espace sécurisé</span></header>
    <section className="intro" id="home"><div className="eyebrow"><span className="eyebrow-line" />VOTRE STUDIO DE PUBLICATION</div><h1>Vos idées, au bon<br className="desktop-break" /> moment.</h1><p>Connectez-vous pour préparer et organiser vos publications TikTok.</p></section>
    <section className="login-card card"><div className="login-icon"><Icon name="lock" /></div><h2>Bienvenue sur plantok</h2><p>Choisissez une méthode pour accéder à votre espace personnel.</p>
      {serverError && <div className="limit-note"><Icon name="info" />{serverError}</div>}
      <form method="get" action="/api/auth/start/google"><button type="submit" className="login-provider google-provider"><span className="google-g">G</span>Continuer avec Google<Icon name="arrow" /></button></form>
      <form method="get" action="/api/auth/start/tiktok"><button type="submit" className="login-provider tiktok-provider"><Icon name="music" />Continuer avec TikTok<Icon name="arrow" /></button></form>
      <small>En continuant, vous acceptez notre <a href="/privacy">politique de confidentialité</a> et nos <a href="/terms">conditions d’utilisation</a>.</small>
    </section>
    <footer className="page-footer"><span>Fait pour publier avec intention. <span className="legal-links"><a href="/terms">Conditions</a><a href="/privacy">Confidentialité</a></span></span><span><Icon name="lock" />Vos contenus vous appartiennent</span></footer>
  </main>;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Plan TikTok, accueil"><span className="brand-mark"><Icon name="spark" /></span><span>plan<span className="brand-light">tok</span></span></a>
        <div className="topbar-right"><button className="connect-button" onClick={() => { window.location.href = account?.canPublish ? "/api/auth/start/tiktok?intent=connect" : "/api/auth/start/tiktok?intent=connect"; }}><span className={`status-dot ${account?.canPublish ? "connected" : ""}`} />{account?.canPublish ? (account.username ? `@${account.username}` : "TikTok connecté") : "Connecter TikTok"}<Icon name="arrow" /></button><div className="avatar" aria-label={user.display_name}>{user.display_name.slice(0, 1).toUpperCase()}</div><button className="logout-button" onClick={() => void logout()} aria-label="Se déconnecter" title="Se déconnecter"><Icon name="logout" /></button></div>
      </header>

      <section className="intro" id="home"><div className="eyebrow"><span className="eyebrow-line" />VOTRE STUDIO DE PUBLICATION</div><h1>Vos idées, au bon<br className="desktop-break" /> moment.</h1><p>Préparez vos vidéos et organisez vos prochaines publications TikTok.</p></section>

      {notice && <div className="toast" role="status"><Icon name="check" />{notice}<button onClick={() => setNotice("")} aria-label="Fermer">×</button></div>}
      {serverError && <div className="limit-note"><Icon name="info" />{serverError}</div>}
      {account && !account.canPublish && <div className="limit-note"><Icon name="info" />TikTok est connecté pour la connexion au compte, mais l’autorisation `video.publish` n’est pas encore accordée. Reconnectez le compte pour demander l’accès à la publication.</div>}

      <form className="composer card" onSubmit={submit}>
        <div className="section-heading"><div><span className="step-number">01</span><h2>{editing ? "Modifier la publication" : "Préparer une vidéo"}</h2></div><span className="private-chip"><Icon name="lock" />Vos vidéos restent privées</span></div>
        <div className="composer-grid">
          <div className="upload-column">
            <input ref={fileInput} className="visually-hidden" type="file" accept="video/*" onChange={onFileChange} />
            <div className={`upload-zone ${file ? "has-file" : ""}`} onDragOver={e => e.preventDefault()} onDrop={onDrop} onClick={() => fileInput.current?.click()} role="button" tabIndex={0} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") fileInput.current?.click(); }}>
              {preview ? <><video ref={previewVideo} src={preview} className="video-preview" controls onLoadedMetadata={e => { const maxTimestamp = Math.max(0, Math.floor(e.currentTarget.duration * 1000) - 1); setDurationSeconds(e.currentTarget.duration); setCoverTimestampMs(current => Math.min(current, maxTimestamp)); }} onClick={e => e.stopPropagation()} /><div className="file-meta"><span>{file?.name}{durationSeconds > 0 ? ` · ${Math.round(durationSeconds)} s` : ""}</span><button type="button" className="remove-file" onClick={e => { e.stopPropagation(); setFile(null); setPreview(""); setDurationSeconds(0); setCoverTimestampMs(0); if (fileInput.current) fileInput.current.value = ""; }}>Retirer</button></div></> : <><div className="upload-icon"><Icon name="upload" /></div><strong>Glissez votre vidéo ici</strong><span>ou <span className="text-accent">parcourez vos fichiers</span></span><small>MP4, WebM ou MOV · 500 Mo maximum</small></>}
            </div>
            {file && durationSeconds > 0 && <div className="cover-picker">
              <label className="field-label" htmlFor="cover-timestamp">Image de couverture <span>{(coverTimestampMs / 1000).toFixed(1)} s</span></label>
              <input id="cover-timestamp" type="range" min="0" max={coverMaxMs} step="100" value={Math.min(coverTimestampMs, coverMaxMs)} aria-valuetext={`${(coverTimestampMs / 1000).toFixed(1)} secondes`} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()} onChange={e => { const timestamp = Number(e.target.value); setCoverTimestampMs(timestamp); if (previewVideo.current) previewVideo.current.currentTime = timestamp / 1000; }} />
              <small>Faites défiler la vidéo pour choisir l’image affichée sur TikTok.</small>
            </div>}
            <div className="upload-footnote"><Icon name="shield" /><span>Formats vidéo pris en charge · stockage privé</span></div>
          </div>
          <div className="details-column">
            <label className="field-label" htmlFor="title">Titre <span>Requis</span></label>
            <input id="title" className="text-input" maxLength={100} placeholder="Donnez un nom à votre vidéo" value={title} onChange={e => setTitle(e.target.value)} />
            <div className="label-row"><label className="field-label" htmlFor="caption">Légende <span>Optionnel</span></label><span className="char-count">{caption.length}/2200</span></div>
            <textarea id="caption" className="text-input caption-input" maxLength={2200} placeholder="Racontez votre histoire… Ajoutez des #hashtags" value={caption} onChange={e => setCaption(e.target.value)} />
            <div className="schedule-label"><Icon name="calendar" /><span>Date de publication</span></div>
            <input className="text-input datetime-input" aria-label="Date et heure de publication" type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} />
            <div className="timezone-note"><Icon name="globe" />Heure locale · {Intl.DateTimeFormat().resolvedOptions().timeZone}</div>
            {creator && <div className="tiktok-settings">
              <div className="schedule-label"><Icon name="music" /><span>Paramètres TikTok · {creator.creator_nickname}</span></div>
              <label className="field-label" htmlFor="privacy">Qui peut voir cette vidéo ?</label>
              <select id="privacy" className="text-input" value={privacyLevel} onChange={e => setPrivacyLevel(e.target.value)}><option value="" disabled>Choisir une option</option>{creator.privacy_level_options.map(option => <option key={option} value={option} disabled={brandContent && option !== "PUBLIC_TO_EVERYONE" && option !== "MUTUAL_FOLLOW_FRIENDS"}>{({ PUBLIC_TO_EVERYONE: "Tout le monde", MUTUAL_FOLLOW_FRIENDS: "Amis", FOLLOWER_OF_CREATOR: "Abonnés", SELF_ONLY: "Moi uniquement" } as Record<string, string>)[option] || option}</option>)}</select>
              <div className="setting-checks">
                <label><input type="checkbox" checked={allowComment} disabled={creator.comment_disabled} onChange={e => setAllowComment(e.target.checked)} />Autoriser les commentaires</label>
                <label><input type="checkbox" checked={allowDuet} disabled={creator.duet_disabled} onChange={e => setAllowDuet(e.target.checked)} />Autoriser les Duos</label>
                <label><input type="checkbox" checked={allowStitch} disabled={creator.stitch_disabled} onChange={e => setAllowStitch(e.target.checked)} />Autoriser les Collages</label>
              </div>
              <label className="commercial-toggle"><input type="checkbox" checked={commercialContent} onChange={e => { setCommercialContent(e.target.checked); if (!e.target.checked) { setBrandContent(false); setBrandOrganic(false); } }} />Cette publication fait la promotion d’une marque, d’un produit ou de mon entreprise</label>
              {commercialContent && <div className="setting-checks disclosure-checks">
                <label><input type="checkbox" checked={brandOrganic} onChange={e => setBrandOrganic(e.target.checked)} />Mon entreprise</label>
                <label><input type="checkbox" checked={brandContent} disabled={!creator.privacy_level_options.some(option => option === "PUBLIC_TO_EVERYONE" || option === "MUTUAL_FOLLOW_FRIENDS")} onChange={e => setBrandContent(e.target.checked)} />Une marque ou un tiers</label>
                {brandOrganic && <small className="disclosure-prompt">Votre vidéo sera étiquetée « Contenu promotionnel ».</small>}
                {brandContent && <small className="disclosure-prompt">Votre vidéo sera étiquetée « Partenariat rémunéré ». La visibilité « Moi uniquement » n’est pas autorisée.</small>}
                {!creator.privacy_level_options.some(option => option === "PUBLIC_TO_EVERYONE" || option === "MUTUAL_FOLLOW_FRIENDS") && <small className="disclosure-error">TikTok autorise le contenu de marque uniquement avec une visibilité publique ou Amis.</small>}
                {commercialContent && !brandOrganic && !brandContent && <small className="disclosure-error">Indiquez si la vidéo promeut votre entreprise, une marque ou les deux.</small>}
              </div>}
              <div className="setting-checks disclosure-checks">
                <label><input type="checkbox" checked={aigc} onChange={e => setAigc(e.target.checked)} />Contenu généré par IA</label>
              </div>
              <small>Durée maximale indiquée par TikTok : {creator.max_video_post_duration_sec} secondes.</small>
              {!creator.clientAudited && <small className="audit-note">En attente de l’audit TikTok : seules les publications « Moi uniquement » sont disponibles, et l’application est limitée à 5 créateurs actifs par période de 24 h.</small>}
              {!creator.clientDomainVerified && <small className="audit-note">Avant toute programmation, vérifiez le préfixe HTTPS de diffusion des vidéos dans TikTok Developer. Consultez PLAN.md.</small>}
            </div>}
          </div>
        </div>
        <label className="consent-row"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>J’autorise plantok à envoyer cette vidéo à TikTok à la date prévue, avec la légende et les paramètres sélectionnés. TikTok peut prendre quelques minutes pour traiter la publication. <br />{brandContent ? <><a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">By posting, you agree to TikTok&apos;s Branded Content Policy</a> and <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a>.</> : <>By posting, you agree to TikTok&apos;s <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a>.</>}</span></label>
        {error && <p className="form-error" role="alert"><Icon name="alert" />{error}</p>}
        <div className="composer-footer"><span className="footer-hint"><Icon name="info" />Vous pourrez modifier ou annuler avant la publication.</span><button className="primary-button" type="submit" disabled={saving || (activeCount >= 6 && !editing) || !account?.canPublish || !creator?.clientDomainVerified || (commercialContent && !brandContent && !brandOrganic)}>{saving ? "Enregistrement…" : editing ? "Enregistrer" : "Programmer"}<Icon name="arrow" /></button></div>
      </form>

      <section className="queue-section">
        <div className="queue-heading"><div><div className="eyebrow"><span className="eyebrow-line" />VOTRE FILE D’ATTENTE</div><h2>À venir <span className="count-pill">{activeCount} / 6</span></h2></div><div className="queue-caption">Les prochaines, en premier <Icon name="sort" /></div></div>
        {posts.length ? <div className="post-list">{posts.map((post, index) => <article className="post-card" key={post.id}><div className="post-thumb"><div className="thumb-gradient"/><span className="play-mark"><Icon name="play" /></span><span className="thumb-index">{String(index + 1).padStart(2, "0")}</span></div><div className="post-main"><div className="post-title-row"><h3>{post.title}</h3><span className={`scheduled-badge badge-${post.status}`}><i />{({ scheduled: "Programmée", publishing: "Envoi en cours", processing: "Traitement TikTok", published: "Publiée", failed: "Échec", cancelled: "Annulée" } as Record<string, string>)[post.status] || post.status}</span></div><p>{post.caption || post.fileName}{post.error ? ` · ${post.error}` : ""}</p><div className="post-meta"><span><Icon name="calendar" />{formatDate(post.scheduledAt)}</span><span className="meta-divider"/><span><Icon name="film" />{formatSize(post.size)}</span></div></div><div className="post-actions">{post.status === "scheduled" && <><button onClick={() => editPost(post)} aria-label={`Modifier ${post.title}`} title="Modifier"><Icon name="edit" /></button><button onClick={() => void removePost(post.id)} aria-label={`Supprimer ${post.title}`} title="Supprimer"><Icon name="trash" /></button></>}{post.status === "failed" && post.retryAllowed && <button onClick={() => void retryPost(post.id)} aria-label={`Réessayer ${post.title}`} title="Réessayer"><Icon name="retry" /></button>}</div></article>)}</div> : <div className="empty-state"><div className="empty-icon"><Icon name="calendar" /></div><strong>Votre prochaine vidéo commence ici</strong><span>Importez une vidéo pour planifier votre première publication.</span></div>}
        {activeCount >= 6 && <div className="limit-note"><Icon name="info" />Vous avez atteint la limite de 6 vidéos programmées. Une fois qu’une vidéo sera publiée, vous pourrez en programmer une nouvelle.</div>}
      </section>

      <footer className="page-footer"><span>Fait pour publier avec intention. <span className="legal-links"><a href="/terms">Conditions</a><a href="/privacy">Confidentialité</a></span></span><span><Icon name="lock" />Vos contenus vous appartiennent</span></footer>
      {dialog && <div className="modal-backdrop" role="presentation" onClick={() => setDialog(false)}><section className="connect-modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setDialog(false)} aria-label="Fermer">×</button><div className="modal-icon"><Icon name="music" /></div><h2 id="dialog-title">{account ? "Compte TikTok connecté" : "Connectez votre compte TikTok"}</h2><p>{account ? `${account.displayName}${account.canPublish ? " est prêt pour les publications." : " est connecté, mais n’a pas encore autorisé video.publish."}` : "Vous serez redirigé vers TikTok pour autoriser la connexion et les fonctions de publication."} Les tokens restent chiffrés sur le serveur.</p><div className="modal-note"><Icon name="info" />Le client TikTok doit être audité pour retirer la limite de cinq créateurs par jour et la visibilité privée.</div><form method="get" action="/api/auth/start/tiktok"><input type="hidden" name="intent" value="connect"/><button type="submit" className="primary-button modal-connect">{account ? "Reconnecter avec les autorisations" : "Continuer vers TikTok"}<Icon name="arrow" /></button></form>{account && <button className="secondary-button modal-secondary" onClick={() => void disconnectTikTok()}>Déconnecter TikTok et annuler les vidéos</button>}<button className="danger-button" onClick={() => void deleteUserAccount()}>Supprimer mon compte et mes données</button></section></div>}
    </main>
  );
}

function Icon({ name }: { name: string }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, React.ReactNode> = {
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></>,
    arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>, upload: <><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></>, check: <><path d="m5 12 4 4L19 6"/></>, alert: <><path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v4M12 17h.01"/></>,
    sort: <><path d="M4 7h16M7 12h10m-7 5h4"/></>, play: <><path d="m9 6 10 6-10 6V6Z" fill="currentColor" stroke="none"/></>,
    film: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/></>,
    trash: <><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>, music: <><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></>, logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></>, retry: <><path d="M20 7v5h-5"/><path d="M20 12a8 8 0 0 0-14-5L4 9m0 8v-5h5m-5 0a8 8 0 0 0 14 5l2-2"/></>
  };
  return <svg {...common}>{paths[name]}</svg>;
}

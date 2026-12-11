-- Nouveau statut 'purged' : l'objet a été supprimé du stockage privé, la ligne reste
-- pour les références (scheduled_post.media_upload_id). Sans état final, le worker
-- re-sélectionnait les lignes 'deleted' à chaque itération (LIMIT 10 sans ORDER BY) et
-- re-supprimait des objets déjà absents, en boucle et indéfiniment.
ALTER TABLE media_upload DROP CONSTRAINT media_upload_status_check;
ALTER TABLE media_upload ADD CONSTRAINT media_upload_status_check
  CHECK (status IN ('uploading', 'transcoding', 'ready', 'attached', 'deleted', 'purged'));

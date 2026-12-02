-- New intermediate status: an upload whose codec is not supported by TikTok (e.g. AV1)
-- is queued for automatic conversion to H.264 by the worker before it becomes schedulable.
ALTER TABLE media_upload DROP CONSTRAINT media_upload_status_check;
ALTER TABLE media_upload ADD CONSTRAINT media_upload_status_check CHECK (status IN ('uploading', 'transcoding', 'ready', 'attached', 'deleted'));

export type Post = {
  id: string;
  title: string;
  caption: string;
  scheduledAt: string;
  publishedAt: string | null;
  fileName: string;
  size: number;
  status: string;
  timezone: string;
  error: string | null;
  retryAllowed: boolean;
  tiktokPostId: string | null;
};

export type Creator = {
  creator_username: string;
  creator_nickname: string;
  creator_avatar_url: string;
  privacy_level_options: string[];
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
  max_video_post_duration_sec: number;
  creator_can_post?: boolean;
  clientAudited: boolean;
  clientDomainVerified: boolean;
};

export type User = {
  display_name: string;
  email: string | null;
  avatar_url: string | null;
};

export type TikTokAccount = {
  displayName: string;
  username: string | null;
  canPublish: boolean;
};

import type { ScoreDims } from './scoring-spec';
import type { SiteThresholdOffsets, ThresholdSite } from './constants';
// Core types for Tolerance
import type { GroundingSettings } from './grounding-utils';

// ==========================================
// Narrative Awareness Types
// ==========================================

// Dynamic theme - can be seed (predefined) or user-discovered
export interface NarrativeTheme {
  id: string;              // 'doom', 'conspiracy', 'identity', or user-generated ID
  name: string;            // Display name
  description: string;     // Natural language description for LLM detection
  keywords?: string[];     // Optional - legacy keyword detection (deprecated)
  isSystemTheme: boolean;  // true for seed themes, false for discovered
  active: boolean;         // Whether to detect this theme
  discoveredAt?: number;   // When this theme was first detected
  exampleTitles?: string[]; // Example posts that match
}

// Detection result for a single post
export interface NarrativeDetection {
  themeId: string;         // References NarrativeTheme.id
  confidence: 'low' | 'medium' | 'high';
  matchedKeywords: string[];
  appliedModifier?: number; // Counter-strategy points already applied to apiScore
}

// Discovered but unconfirmed narrative cluster
export interface EmergingNarrative {
  id: string;
  suggestedName: string;      // LLM-generated name
  description: string;        // LLM-generated description
  sampleTitles: string[];     // 5-10 example titles
  firstSeen: number;
  postCount: number;          // How many posts match
  status: 'pending' | 'confirmed' | 'dismissed';
}

// Daily aggregated stats for narrative exposure
export interface DailyNarrativeStats {
  date: string;  // YYYY-MM-DD
  themeCounts: Record<string, number>;  // Theme ID → count
  totalPosts: number;
  exposure: Record<string, number>;     // Theme ID → percentage (0-100)
  baselineAvg?: Record<string, number>; // 7-day rolling average
}

// User-defined counter-strategy (dialectical approach)
export interface CounterStrategy {
  id: string;
  themeId: string;           // References NarrativeTheme.id
  thesis: string;            // The detected narrative (auto-filled from theme description)
  antithesis?: string;       // Optional: direct opposite perspective
  synthesis?: string;        // Optional: nuanced, balanced view
  scoreModifier: number;     // -50 to +50: points to add/subtract when narrative detected
  enabled: boolean;
  createdAt: number;
}

// ==========================================
// Core Social Media Types
// ==========================================

// Base interface for any social media post (Reddit, Twitter, YouTube, Instagram, etc.)
export interface SocialPost {
  id: string;
  platform: 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin';
  author: string;
  text: string;              // Post content (title for Reddit, tweet text for Twitter, caption for Instagram/Facebook)
  score: number | null;      // Likes/upvotes
  numComments: number;       // Comments/replies
  mediaType: 'text' | 'image' | 'video' | 'link' | 'gallery' | 'gif' | 'reel';
  permalink: string;
  createdUtc: number;
  thumbnailUrl?: string;
  imageUrl?: string;
  videoUrl?: string;
  element: HTMLElement;      // Reference to DOM element (not serialized)
}

// ==========================================
// Reddit Types
// ==========================================

export interface RedditPost extends SocialPost {
  platform: 'reddit';
  title: string;             // Reddit has separate title
  subreddit: string;
  upvoteRatio?: number;
  flair?: string;
  isNsfw: boolean;
  domain: string;
}

// ==========================================
// Twitter Types
// ==========================================

export interface Tweet extends SocialPost {
  platform: 'twitter';
  // Engagement metrics
  retweetCount: number;
  quoteCount: number;
  likeCount: number;         // Same as score, but explicit
  viewCount?: number;        // Twitter shows views
  bookmarkCount?: number;
  // Tweet metadata
  isRetweet: boolean;
  isQuoteTweet: boolean;
  isReply: boolean;
  isThread: boolean;         // Part of a thread
  retweetedBy?: string;      // If RT, who retweeted
  quotedTweet?: {            // If quote tweet, the quoted content
    author: string;
    text: string;
    imageUrl?: string;        // Image in quoted tweet (if any)
  };
  replyToAuthor?: string;    // If reply, who they're replying to
  anchor?: TweetAnchor;      // Post this tweet is responding to (quoted or replied-to), if visible
  // Content
  hashtags: string[];
  mentions: string[];
  urls: string[];            // Expanded URLs in tweet
  isVerified: boolean;       // Blue check / verified
  followerCount?: number;    // Author's followers (if available)
}

// The post a tweet is reacting to. A thoughtful reply to opinion-farming still
// pulls the reader into the bait, so the anchor's score counts against the reply.
export interface TweetAnchor {
  kind: 'quote' | 'reply';
  id?: string;               // Status ID when known (thread parents); quotes are keyed by content
  author: string;
  text: string;
  selfThread?: boolean;      // Reply to the author's own tweet (thread continuation)
}

// ==========================================
// YouTube Types
// ==========================================

export interface YouTubeVideo {
  id: string;                    // Video ID from URL (e.g., "dQw4w9WgXcQ")
  platform: 'youtube';
  title: string;                 // Video title
  channel: string;               // Channel name
  viewCount: number;             // Parsed from "1.2M views"
  uploadDate?: string;           // "2 days ago", "3 months ago"
  duration?: string;             // "12:34" format
  thumbnailUrl?: string;
  isShort?: boolean;             // YouTube Shorts
  isLive?: boolean;              // Live stream
  element: HTMLElement;          // Reference to DOM element
}

// ==========================================
// Instagram Types
// ==========================================

export interface InstagramPost extends SocialPost {
  platform: 'instagram';
  caption: string;               // Post caption (same as text, explicit for clarity)
  likeCount: number | null;      // Number of likes (may be hidden)
  commentCount: number;          // Number of comments
  isReel: boolean;               // Is this a Reel (video in feed)
  isCarousel: boolean;           // Multiple images/videos
  carouselCount?: number;        // Number of items in carousel
  authorUsername: string;        // @username
  authorProfilePic?: string;     // Profile picture URL
  isSponsored?: boolean;         // Paid partnership / ad
  hasAudio?: boolean;            // For reels - has audio
}

// ==========================================
// Facebook Types
// ==========================================

export interface FacebookPost extends SocialPost {
  platform: 'facebook';
  caption: string;               // Post text content
  likeCount: number | null;      // Total reactions (like + love + haha + wow + sad + angry)
  commentCount: number;          // Number of comments
  authorDisplayName: string;     // Display name (no @handles on Facebook)
  authorUserId?: string;         // Numeric ID from profile link
  isSponsored?: boolean;         // Ad / sponsored post
  groupName?: string;            // Group name if in a group feed
  groupId?: string;              // Group ID from URL
  feedType: 'news-feed' | 'group' | 'unknown';
}

// ==========================================
// LinkedIn Types
// ==========================================

// Same fields as a Facebook post, so the background scores both with one function
export interface LinkedInPost extends SocialPost {
  platform: 'linkedin';
  caption: string;               // Post text, plus the text of a reshared post
  likeCount: number | null;      // Reactions
  commentCount: number;
  authorDisplayName: string;     // Person, company or school
  isSponsored?: boolean;         // "Promoted"
}

export interface EngagementScore {
  postId: string;
  apiScore: number; // 0-100, from OpenRouter
  modelScore?: number; // The model's score before a topic setting changed it (set only when one did)
  apiReason?: string; // Reason from API for the score
  bucket: 'low' | 'medium' | 'high';
  factors: ScoreFactors;
  timestamp: number;
  whitelisted?: boolean; // Pre-filter: source is in user's trusted whitelist
  scoreFailed?: boolean; // If true, apiScore is default (50) and should be re-scored
  specVersion?: number;  // Scoring spec that produced apiScore (shared/scoring-spec.ts)
  rubricHash?: string;   // Set when an edited rubric produced apiScore (unset = default rubric)
  dims?: ScoreDims;      // Sub-ratings from that spec: hook, effort, pull, value
  imageSeen?: boolean;   // Image/video posts: whether the image reached the model
  imageDescription?: string; // What the model said the image shows
  imageHash?: string;    // Fingerprint of that image (shared/image-hash.ts)
  preFloorScore?: number; // Video/gif tweets raised to the video floor: the score before it
  // Set when the post's anchor (quoted / replied-to post) scored higher than the post itself
  anchor?: {
    kind: 'quote' | 'reply';
    author: string;
    score: number;
    reason?: string;
    ownScore: number;        // The post's own score before folding in the anchor
    ownReason?: string;      // The post's own reason before folding in the anchor
  };
}

export interface ScoreFactors {
  narrative?: NarrativeDetection;  // Detected narrative theme
}

export interface PostContent {
  postId: string;
  platform: 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin';
  text: string;           // Post content (title for Reddit, tweet text for Twitter, caption for Instagram)
  title?: string;         // Reddit-specific separate title
  author: string;
  subreddit?: string;     // Reddit sub or Twitter @handle
  imageUrl?: string;      // Primary image URL (for future vision model fine-tuning)
  thumbnailUrl?: string;  // Thumbnail URL (fallback if imageUrl expires)
  mediaType?: string;     // 'text' | 'image' | 'video' | 'gallery' | 'gif' | 'reel'
  quotedText?: string;    // Quote tweet: "[Quote from @author]: text"
  imageSeen?: boolean;    // Whether the model saw the post's image when scoring it
  imageDescription?: string; // What the model said the image shows (the image itself is not kept)
  imageHash?: string;     // Fingerprint of the image, to recognise the same picture elsewhere (shared/image-hash.ts)
  timestamp: number;      // When we stored it
}

export interface PostImpression {
  timestamp: number;
  postId: string;
  score: number | null;   // null: the post could not be scored (a placeholder 50 before 28 Nov 2026)
  bucket: 'low' | 'medium' | 'high';
  position: number;
  originalPosition: number;
  subreddit: string;
  wasReordered: boolean;
  narrativeThemeId?: string;  // Detected narrative theme ID (if any)
  // Logged since Nov 2026, so the history can be analysed without guessing
  platform?: 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin';   // the last two since 10 Nov 2026
  short?: boolean;            // YouTube: a Short. Shorts in a shelf name no channel, so their source is empty
  // YouTube, since 24 Nov 2026: the card sat beside a video being watched. It stays on
  // screen for as long as the video plays, so its time on screen is not attention.
  besideVideo?: boolean;
  // YouTube, since 24 Nov 2026: the card's video link was clicked. On YouTube the time
  // goes into watching, not into looking at cards, so this is the attention signal there.
  // Absent means not clicked, or logged before this existed.
  opened?: boolean;
  specVersion?: number;       // Scoring spec that produced the score
  dims?: ScoreDims;           // Sub-ratings: hook, effort, pull, value
  scoreFailed?: boolean;      // the post could not be scored; score is null (or the old 50 placeholder)
  modelScore?: number;        // The model's own score, when a topic setting changed `score`
  imageSeen?: boolean;        // Image posts: whether the model saw the image (false = scored on text alone)
  blurThreshold?: number;     // Blur threshold in force when the post was shown
  blurred?: boolean;          // Whether it was blurred (trust and other exemptions can differ from the threshold)
  // Attention metrics (accumulated after render by AttentionTracker)
  dwellMs?: number;               // Total time the post was ≥50% visible in a visible tab
  viewportEnters?: number;        // How many times it entered the viewport
  maxContinuousDwellMs?: number;  // Longest single continuous visible stretch
}

// Delta of attention accumulated for one post since the last flush
export interface DwellUpdate {
  postId: string;
  dwellMs: number;
  enters: number;
  maxContinuousMs: number;
  opened?: boolean;   // The post's link was clicked (YouTube)
}

// Per-minute scroll activity aggregate (minute = epoch ms / 60000, floored)
export interface ScrollBucket {
  minute: number;
  scrolledPx: number;      // Total absolute pixels scrolled this minute
  maxVelocityPxS: number;  // Peak instantaneous scroll velocity (px/second)
  scrollActiveMs: number;  // Approximate time spent actively scrolling
}

export interface SessionLog {
  sessionId: string;
  startTime: number;
  endTime?: number;
  posts: PostImpression[];
  engagementDistribution: {
    high: number;
    medium: number;
    low: number;
  };
  mode: 'baseline' | 'active';
  scroll?: ScrollBucket[];  // Per-minute scroll activity, merged across flushes
}

export interface AppState {
  mode: 'baseline' | 'active';
  baselineStartDate: number;
  baselineDurationDays: number;
  currentSessionId: string | null;
  sessionTabId: number | null; // Track which tab owns the session
}

export interface SchedulerConfig {
  highEngagementRatio: number; // e.g., 0.2 = 1 in 5 posts can be high
  cooldownPosts: number; // min posts between high-engagement
  enabled: boolean;
  // Progressive boredom (tracks ALL social media time)
  progressiveBoredomEnabled: boolean;
  phaseThresholds: {
    normal: number;      // minutes before reduction (default 30)
    reduced: number;     // minutes before wind-down (default 60)
    windDown: number;    // minutes before minimal (default 90)
  };
  phaseRatios: {
    normal: number;      // default 0.2
    reduced: number;     // default 0.1
    windDown: number;    // default 0.05
    minimal: number;     // default 0
  };
}

// Global session tracking across all social media platforms
export interface GlobalSession {
  startTimestamp: number;        // When this daily session started
  totalMinutes: number;          // Cumulative minutes across all platforms
  lastHeartbeat: number;         // Last activity timestamp
  resetDate: string;             // YYYY-MM-DD - resets when this changes
  maxPhaseReached: 'normal' | 'reduced' | 'wind-down' | 'minimal';  // Highest phase reached today
}

// ==========================================
// Adaptive Calibration Types
// ==========================================

// Daily feedback from user about their experience
export interface CalibrationFeedback {
  date: string;                  // YYYY-MM-DD
  sessionMinutes: number;        // How long they browsed that day
  maxPhase: 'normal' | 'reduced' | 'wind-down' | 'minimal';
  response: 'restricted' | 'balanced' | 'too_easy';
  timestamp: number;             // When feedback was given
}

// Adaptive settings that adjust based on user feedback
export interface AdaptiveSettings {
  // Blur threshold offset: negative = more aggressive (lower threshold), positive = gentler
  // Range: -20 to +20, applied to base thresholds
  blurThresholdOffset: number;

  // Phase speed multiplier: <1 = slower progression, >1 = faster
  // Range: 0.5 to 2.0
  phaseSpeedMultiplier: number;

  // Track calibration history
  feedbackHistory: CalibrationFeedback[];
  lastFeedbackDate: string | null;  // YYYY-MM-DD of last feedback

  // Running adjustment (smoothed over time)
  adjustmentVelocity: number;  // How fast we're currently adjusting (-1 to +1)
}

export const DEFAULT_ADAPTIVE_SETTINGS: AdaptiveSettings = {
  blurThresholdOffset: 0,
  phaseSpeedMultiplier: 1.0,
  feedbackHistory: [],
  lastFeedbackDate: null,
  adjustmentVelocity: 0,
};

// Log level for console output
export type LogLevel = 'off' | 'error' | 'warn' | 'info' | 'debug';

// Pre-filter whitelist entry - trusted sources that bypass blur transform
export interface WhitelistEntry {
  sourceId: string;           // @username, u/username, channel name, or display name
  platform: 'reddit' | 'twitter' | 'instagram' | 'youtube' | 'facebook' | 'linkedin';
  createdAt: number;
  reason?: string;            // User's note about why they trust this source
}

// Session phase escalates as time online accumulates during the day
export type SessionPhase = 'normal' | 'reduced' | 'wind-down' | 'minimal';

// Phase from which trusted sources (whitelist + subscriptions) stop being
// exempt and get blurred like anything else; 'never' keeps them exempt
export type TrustedBlurPhase = 'reduced' | 'wind-down' | 'minimal' | 'never';

const PHASE_ORDER: SessionPhase[] = ['normal', 'reduced', 'wind-down', 'minimal'];

// True if a trusted source is still exempt from blur in the current phase
export function isTrustedExempt(
  phase: SessionPhase,
  trustedBlurPhase: TrustedBlurPhase = 'minimal'
): boolean {
  if (trustedBlurPhase === 'never') return true;
  return PHASE_ORDER.indexOf(phase) < PHASE_ORDER.indexOf(trustedBlurPhase);
}

// Shorter than this and posts routinely reveal before their score arrives, which
// undoes the point of the blur (unpredictable glimpses are the hook)
export const DEFAULT_BLUR_UNTIL_SCORED_TIMEOUT = 15;

// How long a "Scoring..." blur stays up before giving up and revealing the post.
// Returns null when the blur should stay until scoring resolves (setting = 0).
export function pendingBlurTimeoutMs(seconds: number | undefined): number | null {
  const s = seconds ?? DEFAULT_BLUR_UNTIL_SCORED_TIMEOUT;
  return s <= 0 ? null : s * 1000;
}

// Check if a source is in the whitelist (case-insensitive)
export function isWhitelisted(
  sourceId: string,
  platform: 'reddit' | 'twitter' | 'instagram' | 'youtube' | 'facebook' | 'linkedin',
  whitelist: WhitelistEntry[] | undefined
): boolean {
  if (!whitelist || whitelist.length === 0) return false;
  const normalizedSource = normalizeSourceId(sourceId);
  return whitelist.some(entry =>
    entry.platform === platform &&
    normalizeSourceId(entry.sourceId) === normalizedSource
  );
}

// An account, channel or subreddit name as compared everywhere: lower case, without a
// leading "@" or "u/". (This used to be the pattern /^[@u/]+/, which strips any run of
// those characters, so "UndecidedMF" became "ndecidedmf" and never matched the
// subscription list, and "uber" and "ber" counted as the same trusted source.)
export function normalizeSourceId(sourceId: string): string {
  return sourceId.trim().toLowerCase().replace(/^\/?u\//, '').replace(/^@+/, '');
}

// Subscription list for subscriptions-only mode
export interface SubscriptionList {
  youtube: string[];    // @handles (lowercase, no @ prefix)
  twitter: string[];    // future
  instagram: string[];  // future
  reddit: string[];     // future (subreddits)
  lastSynced: Record<string, number>;  // platform → timestamp
}

export const DEFAULT_SUBSCRIPTION_LIST: SubscriptionList = {
  youtube: [],
  twitter: [],
  instagram: [],
  reddit: [],
  lastSynced: {},
};

// API Provider configuration for custom endpoints
export interface ApiProviderConfig {
  type: 'openrouter' | 'openai-compatible';
  endpoint?: string;           // Custom endpoint URL (for openai-compatible)
  // (the endpoint's API key is not here: keys live in shared/secrets.ts)
  openRouterModel?: string;    // OpenRouter: one model for text and images ('' = the default)
  textModel?: string;          // Override default text model
  imageModel?: string;         // Override default vision model
  visionMode?: 'auto' | 'enabled' | 'disabled';  // Vision capability
  trackCosts?: boolean;        // Track API costs (default true for OpenRouter)
}

export interface Settings {
  scheduler: SchedulerConfig;
  apiTier?: 'free' | 'own-key';    // API tier: free (built-in key) or own-key
  // No API keys in here. Content scripts on every site can read the settings, so keys
  // are kept in their own store (shared/secrets.ts).
  apiProvider?: ApiProviderConfig;  // Custom API endpoint configuration
  apiSampleRate: number; // e.g., 0.1 = 10% of posts validated via API
  // User-edited scoring rubric, replacing RUBRIC in shared/scoring-spec.ts (unset = default)
  scoringRubric?: string;
  // Quality Mode - blur everything above 40, in every phase (QUALITY_MODE_THRESHOLD)
  qualityMode?: boolean;
  // Subscriptions Only - blur everything except subscribed sources
  subscriptionsOnly?: boolean;
  // Phase at which trusted sources/subscriptions lose blur exemption (default: 'minimal')
  trustedBlurPhase?: TrustedBlurPhase;
  // Blur Until Scored - blur posts while waiting for AI scoring (default: true)
  blurUntilScored?: boolean;
  // Grounding breaks: invite a short exercise every N minutes of continuous scrolling
  grounding?: GroundingSettings;
  // Seconds before an unscored post's blur gives up and reveals it (default: 15, 0 = wait until scored)
  blurUntilScoredTimeout?: number;
  // Logging level for console output
  logLevel?: LogLevel;
  // Hide Facebook Reels (the Reels tray and reel posts in the feed). Default: true
  hideFacebookReels?: boolean;
  // Hide the Reels button in Instagram's menu. Default: true
  hideInstagramReels?: boolean;
  // Hide YouTube Shorts (shelves, menu entries, channel tab; /shorts links open in
  // the normal player). Default: true (false until 0.1.35)
  hideYouTubeShorts?: boolean;
  // Hide the "YouTube Playables" games shelf in the home feed. Default: true
  hideYouTubePlayables?: boolean;
  // Give ads the top score on every site. Default: true. Named from when it was
  // Facebook only; the name stays so saved choices carry over.
  penalizeFacebookAds?: boolean;
  // Give posts labeled AI-generated (by the site or their author) the top score, so they
  // get blurred. Nothing is guessed from how a post reads. Default: false (true until 0.1.35)
  blurAiLabeled?: boolean;
  // The line on a blurred post says what the post holds, where it otherwise says why
  // the post scored as it did (scoring-spec.ts, GIST_ASK). Default: false
  gistSummaries?: boolean;
  // Blur posts that could not be scored (no credit, key refused, request failed), where
  // they are otherwise left as they are (shared/failed-score.ts). Default: false
  blurUnscored?: boolean;
  // Developer: count what each site's scraper finds and check it once a day for signs
  // that the site changed its markup (shared/scrape-health.ts). Default: false
  scrapeHealthCheck?: boolean;
  // Platform toggles - enable/disable Tolerance on each platform
  platforms: {
    reddit: boolean;
    twitter: boolean;
    youtube: boolean;
    instagram: boolean;
    facebook: boolean;
  };
  // Productivity card settings
  productivityCardEnabled?: boolean;  // Show productivity card in Reddit feed (default: false)
  obsidianUrl?: string;        // Full obsidian:// URL to current article
  jobSearchLink?: string;      // Link to job search (default: LinkedIn)
  codingProjectLink?: string;  // Link to current project (optional)
  todoistUrl?: string;         // Link to Todoist (default: today view)
  // Narrative awareness settings
  narrativeDetection: {
    enabled: boolean;
    apiValidationRate: number;  // Sample rate for API validation of themes
    discoveryEnabled: boolean;  // Whether to run theme discovery
    discoveryThreshold: number; // Min unclassified posts before discovery runs
  };
  // Telemetry settings (opt-in only)
  telemetry?: {
    enabled: boolean;          // Default false - must be explicitly enabled
    endpoint?: string;         // Future: community-archive.org integration
    anonymizeSubreddits?: boolean; // Hash subreddit names for privacy
  };
  // Calibration data settings
  calibration?: {
    storeApiReason: boolean;   // Store API reason text (can get heavy)
    storePostContent: boolean; // Store post text for ML training data (increases storage)
    maxEntries?: number;       // Max calibration entries to keep (0 = unlimited)
  };
  // Twitter-specific settings (also applies to YouTube)
  twitter?: {
    reorderEnabled: boolean;       // Whether to reorder tweets (default: false)
    blurHighEngagement: boolean;   // Blur high-engagement content (default: true)
    blurIntensity: number;         // Blur amount in pixels (default: 40)
    hoverRevealDelay: number;      // Seconds to hover before revealing (default: 3)
    opaqueBlur?: boolean;          // Solid gray overlay instead of semi-transparent blur (default: true)
    hoverReveal?: boolean;         // Hovering a blurred post reveals it (default: true)
    hideBlurredBadges?: boolean;   // Hide the score badge and blur label while a post is blurred (default: false)
    hideBlurredYouTube?: boolean;  // YouTube: remove videos that would be blurred instead of blurring them (default: false)
  };
  // Claude de-validation filter - strip sycophancy from Claude responses
  claudeFilterEnabled?: boolean;
  // Hide Claude's responses while they stream, with or without rewriting (default: false)
  claudeFilterHideWhileStreaming?: boolean;
  // Claude filter time thresholds (minutes)
  claudeFilterThresholds?: {
    skipFilter: number;    // Don't filter at all before this (default: 30)
    gentleReminder: number; // Add gentle break suggestion (default: 30)
    mediumReminder: number; // Stronger suggestion (default: 60)
    strongReminder: number; // Direct wrap-up suggestion (default: 90)
  };
  // Pre-filter whitelist - trusted sources that bypass blur transform
  whitelist?: WhitelistEntry[];
  // Per-site adjustment to the blur threshold, in points; negative is stricter (see
  // siteOffset in constants.ts). A site left out uses the thresholds as they are.
  siteThresholdOffsets?: SiteThresholdOffsets;
  // Custom threshold overrides (user-adjustable, resets to calibrated defaults)
  customThresholds?: {
    // Blur thresholds per phase (score at which content gets blurred)
    // See DEFAULT_BLUR_THRESHOLDS in constants.ts for default values
    blurThresholds: {
      normal: number;
      reduced: number;
      windDown: number;
      minimal: number;
    };
    // Phase timing (minutes before transitioning)
    // See DEFAULT_PHASE_TIMING in constants.ts for default values
    phaseTiming: {
      normal: number;
      reduced: number;
      windDown: number;
    };
    // Whether custom values are active (vs using calibrated defaults)
    enabled: boolean;
  };
}

// Telemetry payload for future central server/decentralized network
export interface TelemetryPayload {
  postHash: string;          // SHA256 of title (not raw content)
  heuristicScore: number;
  apiScore?: number;
  delta?: number;            // Difference between heuristic and API
  narrativeThemes: string[]; // Theme IDs detected
  subreddit: string;         // Plain or hashed depending on settings
  timestamp: number;
  extensionVersion: string;
}

export interface ProductivityStats {
  writing: number;      // minutes today
  jobSearch: number;    // minutes today
  coding: number;       // minutes today
  lastUpdated: number;  // timestamp
}

// Onboarding state - tracks one-time tooltips and hints
export interface OnboardingState {
  hoverTooltipDismissed: boolean;  // One-time "hover to reveal" tooltip
  dismissedAt?: number;            // When tooltip was dismissed
}

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  hoverTooltipDismissed: false,
};

// Message types for content <-> background communication
export type MessageType =
  | { type: 'SCORE_POSTS'; posts: Omit<RedditPost, 'element'>[] }
  | { type: 'SCORE_TWEETS'; tweets: Omit<Tweet, 'element'>[] }
  | { type: 'SCORE_VIDEOS'; videos: Omit<YouTubeVideo, 'element'>[] }
  | { type: 'SCORE_INSTAGRAM_POSTS'; posts: Omit<InstagramPost, 'element'>[] }
  | { type: 'SCORE_FACEBOOK_POSTS'; posts: Omit<FacebookPost, 'element'>[] }
  | { type: 'SCORE_LINKEDIN_POSTS'; posts: Omit<LinkedInPost, 'element'>[] }
  | { type: 'SCORES_RESULT'; scores: EngagementScore[] }
  | { type: 'LOG_IMPRESSIONS'; impressions: PostImpression[] }
  | { type: 'LOG_ATTENTION'; dwellUpdates: DwellUpdate[]; scrollBuckets: ScrollBucket[] }
  | { type: 'GET_STATE' }
  | { type: 'STATE_RESULT'; state: AppState; settings: Settings }
  | { type: 'GET_SCHEDULER_ORDER'; postIds: string[]; scores: EngagementScore[] }
  | { type: 'SCHEDULER_ORDER_RESULT'; orderedIds: string[] }
  | { type: 'ENSURE_SESSION' }
  | { type: 'GET_API_USAGE' }
  | { type: 'RESET_API_USAGE' }
  | { type: 'GET_API_CALL_LOG' }
  | { type: 'GET_API_CALL_SUMMARY' }
  | { type: 'CLEAR_SCORE_CACHE' }
  | { type: 'TEST_RUBRIC'; rubric: string }
  | { type: 'GET_DASHBOARD_DATA' }
  | { type: 'GET_PRODUCTIVITY' }
  | { type: 'GET_CARD_DATA' } // Combined data for reminder card
  // Narrative awareness messages
  | { type: 'GET_NARRATIVE_TRENDS'; days: number }
  | { type: 'GET_NARRATIVE_THEMES' }
  | { type: 'UPDATE_NARRATIVE_THEME'; theme: NarrativeTheme }
  | { type: 'DELETE_NARRATIVE_THEME'; themeId: string }
  | { type: 'GET_EMERGING_NARRATIVES' }
  | { type: 'CONFIRM_EMERGING_NARRATIVE'; id: string; name?: string }
  | { type: 'DISMISS_EMERGING_NARRATIVE'; id: string }
  | { type: 'TRIGGER_NARRATIVE_DISCOVERY' }
  | { type: 'GET_COUNTER_STRATEGIES' }
  | { type: 'SAVE_COUNTER_STRATEGY'; strategy: CounterStrategy }
  | { type: 'DELETE_COUNTER_STRATEGY'; strategyId: string }
  // Calibration stats
  | { type: 'GET_CALIBRATION_STATS'; period?: '24h' | '7d' | 'all' }
  // Global session (cross-platform tracking)
  | { type: 'GET_GLOBAL_SESSION' }
  | { type: 'GET_USAGE_DAYS'; count: number }
  // Adaptive calibration
  | { type: 'GET_ADAPTIVE_SETTINGS' }
  | { type: 'RESET_THRESHOLD_ADJUSTMENT' }
  | { type: 'SUBMIT_CALIBRATION_FEEDBACK'; response: 'restricted' | 'balanced' | 'too_easy' }
  // Content scripts can't open extension pages themselves; section is the #anchor
  | { type: 'OPEN_DASHBOARD'; section?: 'thresholds' | 'api-setup' }
  // The account page on tolerance.lol. Opened by the background because a window.open
  // from a content script is a pop-up to the browser, and Brave blocks it.
  | { type: 'OPEN_ACCOUNT' }
  | { type: 'GET_FEEDBACK_PROMPT_STATUS' }  // Check if we should show feedback prompt
  // `site` is the feed asking; without it the answer leaves out any per-site adjustment
  | { type: 'GET_EFFECTIVE_BLUR_THRESHOLD'; phase: 'normal' | 'reduced' | 'wind-down' | 'minimal'; site?: ThresholdSite }
  // Onboarding messages
  | { type: 'GET_ONBOARDING_STATE' }
  | { type: 'DISMISS_ONBOARDING_TOOLTIP' }
  // Context menu whitelist
  | { type: 'GET_CLICKED_AUTHOR' }  // Background asks content script for author at click position
  | { type: 'ADD_TO_WHITELIST'; sourceId: string; platform: 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin' }
  // API error state
  | { type: 'GET_API_ERROR_STATE' }
  // Subscription sync
  | { type: 'SYNC_SUBSCRIPTIONS'; platform: 'youtube' }
  | { type: 'GET_SUBSCRIPTIONS' }
  // Scraper health check (developer setting)
  | { type: 'SCRAPE_HEALTH'; platform: 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin'; loads?: number; posts?: number; fields?: Record<string, { seen: number; found: number }> }
  // A home feed where no posts were found, sent with the person's say-so (shared/layout-report.ts)
  | { type: 'LAYOUT_REPORT'; platform: 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin'; layout: string; path: string; width: number; height: number; lang: string }
  | { type: 'GET_SCRAPE_HEALTH' }
  | { type: 'RUN_SCRAPE_HEALTH_CHECK' };

// What the background answers with, for the requests whose answers content scripts
// read. The background handler checks its return values against these.
export type ScoresResponse = { type: 'SCORES_RESULT'; scores: EngagementScore[] };
export interface MessageResponses {
  GET_STATE: { type: 'STATE_RESULT'; state: AppState; settings: Settings };
  SCORE_POSTS: ScoresResponse;
  SCORE_TWEETS: ScoresResponse;
  SCORE_VIDEOS: ScoresResponse;
  SCORE_INSTAGRAM_POSTS: ScoresResponse;
  SCORE_FACEBOOK_POSTS: ScoresResponse;
  SCORE_LINKEDIN_POSTS: ScoresResponse;
  GET_SCHEDULER_ORDER: { type: 'SCHEDULER_ORDER_RESULT'; orderedIds: string[]; hiddenIds: string[] };
  GET_GLOBAL_SESSION: {
    type: 'GLOBAL_SESSION_RESULT';
    globalSession: GlobalSession;
    phase: SessionPhase;
    settings: Pick<Settings['scheduler'], 'progressiveBoredomEnabled' | 'phaseThresholds' | 'phaseRatios'>;
  };
  GET_EFFECTIVE_BLUR_THRESHOLD: { type: 'BLUR_THRESHOLD_RESULT'; threshold: number; phase: SessionPhase };
}

// The answer to a given request; `unknown` for requests not listed above
export type ResponseFor<M extends { type: string }> =
  M['type'] extends keyof MessageResponses ? MessageResponses[M['type']] : unknown;

export const DEFAULT_SETTINGS: Settings = {
  scheduler: {
    highEngagementRatio: 0.33,  // Match Reddit's ~2:1 medium:high ratio
    cooldownPosts: 3,
    enabled: true,
    progressiveBoredomEnabled: true,
    phaseThresholds: {
      normal: 15,    // First 15 min: only the worst posts blurred (70 and up by default)
      reduced: 45,   // 15-45 min: reduced (high-engagement blurred)
      windDown: 75,  // 45-75 min: wind down, then minimal (score >= 40 blurred)
    },
    phaseRatios: {
      normal: 0.33,  // 1 in 3 posts (2:1 ratio, matches Reddit)
      reduced: 0.2,  // 1 in 5 posts (4:1 ratio)
      windDown: 0.1, // 1 in 10 posts (9:1 ratio)
      minimal: 0,    // No high-engagement posts
    },
  },
  apiSampleRate: 0.1,
  platforms: {
    reddit: true,
    twitter: true,
    youtube: true,
    instagram: true,
    facebook: true,
  },
  narrativeDetection: {
    enabled: true,
    apiValidationRate: 0.1,
    discoveryEnabled: true,
    discoveryThreshold: 50,  // Run discovery after 50 unclassified posts
  },
  telemetry: {
    enabled: false,  // Opt-in only - default off
    anonymizeSubreddits: true,  // Privacy by default
  },
  calibration: {
    storeApiReason: true,  // Store by default, user can disable
    storePostContent: false, // Off by default - increases storage significantly
    maxEntries: 500,       // Keep last 500 entries by default
  },
  twitter: {
    reorderEnabled: false,      // Disabled by default - Twitter's virtual scroll makes reordering janky
    blurHighEngagement: true,   // Blur high-engagement content instead
    blurIntensity: 40,          // 40px blur - heavy enough to hide faces/shapes
    hoverRevealDelay: 3,        // 3 seconds to hover before revealing
    opaqueBlur: true,           // Solid gray overlay; the translucent blur still shows motion and shapes
  },
};

export const DEFAULT_STATE: AppState = {
  mode: 'active',
  baselineStartDate: Date.now(),
  baselineDurationDays: 7,
  currentSessionId: null,
  sessionTabId: null,
};

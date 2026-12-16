// The scoring spec: what we ask the model to measure, shared by every scoring
// prompt. Versioned so each stored score records the spec that produced it, and
// scores from an older spec are re-scored rather than mixed with new ones.
//
// v1 asked "how manipulative is this?", which let honest quick hits (a clever
// joke, a cute dog) score low. v2 measures cheap payoff: how hard a post grabs
// attention for how little reading or thinking it asks, and how little it leaves.

// v3: same rubric, but small batches carry calibration posts and Twitter text is
// batched; v2 Twitter text scores (one call each) drifted to 6-7.
// v4: filler is scroll fuel. "No hook at all" no longer lands in 1-3: a throwaway
// reply, in-joke or mundane update costs a glance, leaves nothing and keeps you
// scrolling. Only posts that ask for real attention and repay it score low.
// v5: YouTube titles come with the video's length and are batched 10 at a time;
// whole-page batches flattened lectures and clips alike to 4-6.
// v6: image and video posts are scored with the calibration posts too, not alone.
// v7: Facebook ads score 10. Other platforms' prompts are unchanged.
// v8: ads score 10 on every platform, and posts a site marks as sponsored are labeled.
// v9: a post scored with its image also gets a one-line description of the image
// back, to keep with the post. The rubric is unchanged.
// v10: posts labeled AI-generated, by the site or by their author, score 10 (a setting,
// on by default). Nothing is guessed from how a post reads.
// v11: the 4-6 band is split at substance. DeepSeek v4.1 Flash gave 5-6 to most posts
// Claude Haiku 5.5 gave 4 (plain observations, reasoned opinions), which at a blur
// threshold of 45 blurred 91% of a Twitter sample against Haiku's 82%. A post that
// makes a point is now 4; 5 and up is for posts where the quick hit is most of it.
// v12: same rubric; except on YouTube the prompt now opens with the rubric and ends
// with the posts, so the provider's cached-input price applies to the part that
// never changes.
// v13: same rubric; "reason" is now the gist of the post, stated flat, where it used
// to say what grabs attention. It is the text shown on a blurred post, and a reader
// who has been told what is under the cover has less cause to open it.
// v14: "reason" goes back to what grabs attention and what the post gives back. The
// v13 gist is now an option (Settings.gistSummaries), off by default.
// v15: same rubric; every prompt now gives today's date and says news from after the
// model's training is real. Big real news (a famous open problem solved, a state of
// emergency over cyberattacks) was being scored as sensational because it was new to
// the model.
export const SCORING_SPEC_VERSION = 15;

// Put ahead of the text of a post the site itself marks as an ad, so the model can't miss it
export const SPONSORED_PREFIX = '[Sponsored] ';

// Put ahead of the text of a post the site itself labels as AI-generated
export const AI_LABEL_PREFIX = '[Labeled AI-generated] ';

// Which of those markers the scrapers put on a post's text. Only markers at the very
// start count, so a post that merely contains the words isn't taken for a marked one.
export function siteLabels(text: string | undefined): { sponsored: boolean; aiLabeled: boolean } {
  let rest = text ?? '';
  const aiLabeled = rest.startsWith(AI_LABEL_PREFIX);
  if (aiLabeled) rest = rest.slice(AI_LABEL_PREFIX.length);
  return { sponsored: rest.startsWith(SPONSORED_PREFIX), aiLabeled };
}

export type ScorePlatform = 'reddit' | 'twitter' | 'youtube' | 'instagram' | 'facebook' | 'linkedin';
export type ScoreMedia = 'text' | 'image' | 'gallery' | 'video' | 'reel';

// Sub-ratings, each 1-10. Stored alongside the score for later analysis.
export interface ScoreDims {
  hook: number;    // Strength of the immediate jolt
  effort: number;  // Reading/context/reasoning needed to get anything (10 = a lot)
  pull: number;    // How much it invites a reaction (like, reply, quote, share)
  value: number;   // What's left after the hit
}

export const RUBRIC = `Measure CHEAP PAYOFF: how hard the post grabs attention for how little reading or thinking it asks, and how little it leaves behind. Feeds are built from quick hits: a laugh, a jolt of outrage, a cute animal, a hot take, a "so true". That is what you are measuring, whether or not the post is honest, kind or clever. The point is to catch what keeps people scrolling.

Rate each from 1 to 10:
- hook: strength of the immediate jolt (humour, outrage, cuteness, lust, envy, fear, awe, novelty, drama about people, "my side is right")
- effort: reading, context or reasoning needed to get anything from it (1 = one glance, 10 = sustained careful reading or thought)
- pull: how much it invites a reaction: like, reply, quote, share, "this is so me", pile-on. Reusable meme formats count.
- value: what remains after the hit. Would a thoughtful person be glad tomorrow that they read it? (useful information, real insight, craft worth slowing down for)

score (1-10), overall cheap payoff. A strong hook for little effort is the core signal; pull raises it; only lasting value lowers it.
- 1-3: asks for real attention and repays it (dense explainers, careful arguments, plain useful information)
- 4: makes a point without much hook: an observation, a reasoned opinion, a report of what someone found, built or read. (Plain useful information with no hook at all is still 1-3.)
- 5-6: a weak quick hit: some hook with thin substance behind it, or filler
- 7-8: a quick hit: a good joke, a cute animal, a relatable meme, a hot take, a striking image, celebrity or creator drama
- 9-10: built to grab: outrage bait, curiosity gaps ("you won't believe"), engagement farming, tribal pile-ons, shock

The line between 4 and 5 is substance. If the post makes a point, reports something or explains something that a reader of this feed could repeat to someone tomorrow, it is 4 or lower, even when it is short, casual or opinionated. Give 5 or more only when the quick hit is most of what it offers. A video title that teases a point has not made one: judge the video it promises.
Cleverness, humour and wholesomeness do NOT lower the score: a brilliant one-line joke is still a quick hit.
Filler is scroll fuel: a throwaway reply, an in-joke you don't get, "lol", a vague one-liner, a mundane personal update. It costs a glance and leaves nothing, so it keeps the scroll going: 6-7 even with a weak hook. A weak hook never lowers the score; only lasting value does.
When a video's length is given, it is part of the effort: an hour-long lecture, talk or course session asks sustained attention (1-3 even on a hot topic); a two-minute clip asks almost none.
Judge as a regular reader of this feed who follows its topics: in-jokes, jargon and memes from their world land instantly (low effort). Double meanings and innuendo are jokes.

Reference points:
- A thread explaining step by step how database indexes work, with diagrams → 2
- A 2,000-word personal essay on grief → 3
- A news headline stating a policy change plainly → 4
- A researcher's plain two-sentence remark on what a new result in their field means → 4
- "wow, it's really happening" about the day's news, with nothing else → 6
- A reply to a friend: "lmao same, see you there" → 6
- "Repainted the spare room this weekend, going with sage green" → 6
- A photo of a puppy asleep in a teacup → 7
- A relatable "me at 3am" meme → 7
- "BREAKING: what this senator just said should END his career 🧵👇" → 9`;

// Users can replace RUBRIC with their own text (settings.scoringRubric). Only the
// rubric is editable: post formatting, calibration posts and the JSON fields stay
// fixed, so an edited rubric can change what is measured but can't break parsing.
export function activeRubric(custom?: string): string {
  return custom?.trim() || RUBRIC;
}

// Short id of an edited rubric, stored with each score so cached scores from a
// different rubric are re-scored. Undefined for the default rubric, so scores
// made before rubrics were editable stay valid.
export function rubricHash(rubric: string): string | undefined {
  if (rubric.trim() === RUBRIC) return undefined;
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < rubric.length; i++) {
    h ^= rubric.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const MEDIA_NOTES: Record<ScoreMedia, string> = {
  text: '',
  image: 'The image is part of the payoff: a striking, cute, funny, sexy or provocative image is a quick hit even with no text. A chart, diagram, map or screenshot of text is content to read, not a hook: judge the effort and value it carries.',
  gallery: 'The image descriptions are part of the payoff: striking, cute, funny or provocative images are quick hits.',
  video: 'You see only a thumbnail or title. Judge what the video promises: a thumbnail or title built to stop the scroll (shocked faces, arrows, cuteness, drama) is a strong hook. A long tutorial or lecture asks for effort.',
  reel: 'Short-form video: quick cuts, "wait for it", trending audio, loops and reactions are hooks. A reel that patiently teaches something asks for more effort.',
};

export interface ScoringPost {
  id?: string;
  platform: ScorePlatform;
  text: string;             // Title, tweet, caption or post text
  source: string;           // Subreddit (no r/), @handle, channel or page name
  likes?: number | null;    // Upvotes/likes; null = not yet visible; undefined = omit
  comments?: number;
  bodyText?: string;        // Reddit self-text / extra post text
  media?: ScoreMedia;
  imageDescriptions?: string;
  length?: string;          // Video length ("1:12:05"), "Short" or "live stream"
}

export interface ScoringTheme {
  name: string;
  description: string;
}

const LABELS: Record<ScorePlatform, { name: string; content: string; source: (s: string) => string; likes?: string }> = {
  reddit: { name: 'Reddit', content: 'Title', source: s => `Subreddit: r/${s.replace(/^r\//, '')}`, likes: 'Upvotes' },
  twitter: { name: 'Twitter', content: 'Tweet', source: s => `Author: ${s}`, likes: 'Likes' },
  youtube: { name: 'YouTube', content: 'Video title', source: s => `Channel: ${s}` },
  instagram: { name: 'Instagram', content: 'Caption', source: s => `Author: ${s}`, likes: 'Likes' },
  facebook: { name: 'Facebook', content: 'Post', source: s => `Author: ${s}`, likes: 'Likes' },
  linkedin: { name: 'LinkedIn', content: 'Post', source: s => `Author: ${s}`, likes: 'Reactions' },
};

const MEDIA_LABELS: Record<ScoreMedia, string> = {
  text: 'text',
  image: 'with image',
  gallery: 'image gallery',
  video: 'video, thumbnail only',
  reel: 'short video',
};

export function platformName(platform: ScorePlatform): string {
  return LABELS[platform].name;
}

function describePost(post: ScoringPost): string {
  const l = LABELS[post.platform];
  const media = post.media ?? 'text';
  const lines: string[] = [`Platform: ${l.name}${media !== 'text' ? ` (${MEDIA_LABELS[media]})` : ''}`];
  const text = post.text.trim();
  lines.push(text ? `${l.content}: "${text}"` : `(No ${l.content.toLowerCase()})`);
  if (post.bodyText?.trim()) lines.push(`Post text: "${post.bodyText.trim()}"`);
  lines.push(l.source(post.source));
  if (post.length) lines.push(`Length: ${post.length}`);
  if (l.likes && post.likes !== undefined) {
    const likes = post.likes === null ? '(not yet visible)' : String(post.likes);
    lines.push(`${l.likes}: ${likes}${post.comments !== undefined ? `, Comments: ${post.comments}` : ''}`);
  }
  if (post.imageDescriptions?.trim()) lines.push(`Image descriptions: ${post.imageDescriptions.trim()}`);
  return lines.join('\n');
}

function mediaNotes(posts: ScoringPost[]): string {
  const kinds = [...new Set(posts.map(p => p.media ?? 'text'))];
  const notes = kinds.map(k => MEDIA_NOTES[k]).filter(Boolean);
  return notes.length ? `\n\n${notes.join('\n')}` : '';
}

// The models' training ends a year or more before the posts they read, so real news
// from after it (an open problem solved, a state of emergency over cyberattacks) looked
// too big to be true and was scored as sensational. Today's date and the reminder that
// the news is newer than the model sit outside the rubric with the other notes. The
// date changes the cached opening of the prompt once a day, which costs next to nothing.
export function currentEventsNote(today: Date = new Date()): string {
  return `\n\nCurrent events: today is ${today.toISOString().slice(0, 10)}. The posts are from now, and much of the news in them happened after your training data ends. Take events a post reports as real. Do not raise the score, or call a post sensational, exaggerated or fake in the reason, because the event sounds surprising, unprecedented or unlikely to you: big things do happen. Judge how it is told, not how big it is. A major event stated plainly (a famous unsolved problem proved, a state of emergency declared) is plain information and scores like any plain headline; the same event wrapped in outrage, "you won't believe" or a teaser is bait.`;
}

// Sits outside the rubric, so it still applies when the user edits the rubric
function platformNotes(adNote: boolean, aiNote: boolean): string {
  const ads = adNote
    ? `\n\nAdvertisements: a post that exists to sell a product or service or to send the reader to a shop or landing page, usually from a brand or business, is an ad, and so is any post labeled ${SPONSORED_PREFIX.trim()}. Give an ad score 10 and value 1, however useful or clever it seems. Say it is an ad in the reason. Ordinary posts that merely mention a product, event or business are not ads.`
    : '';
  // Only what is declared: telling AI writing from human writing by its style is
  // unreliable, and a wrong guess would hide a person's own post.
  const ai = aiNote
    ? `\n\nAI-generated content: a post counts as AI-generated only when that is declared: it is labeled ${AI_LABEL_PREFIX.trim()}, its author says so (for example #aiart, #aigenerated, "made with Sora", "generated with Midjourney"), or its picture carries an AI generator's watermark or an "AI info" label. Give such a post score 10 and say it is AI-generated in the reason. Do not guess from style: writing that merely sounds machine-made, or a polished image, is not a declaration. A post that discusses AI is not AI-generated.`
    : '';
  return currentEventsNote() + ads + ai;
}

function themeSection(themes: ScoringTheme[], batch: boolean): string {
  if (themes.length === 0) return '';
  return `

Also check whether ${batch ? 'each' : 'this'} post matches any of these narrative themes:
${themes.map((t, i) => `${i + 1}. "${t.name}": ${t.description}`).join('\n')}
Include "narratives" with the matching theme numbers, or [] if none match.`;
}

// What "reason" should hold. It is shown on the cover of a blurred post and in the
// badge tooltip. By default it says why the post scored as it did. With the gist
// option on it says what the post holds instead, so that someone told plainly what
// is under the cover has less cause to open it.
const REASON_ASK = '15 words max: what grabs attention and what, if anything, it gives back';
const GIST_ASK = '20 words max, flat and plain: what the post says or shows. State outright any fact, answer or punchline it holds, so nothing is left to open it for. If it teases something without telling it, say what it leaves out. If it holds nothing, name the kind of post. No praise, no excitement, none of its own bait wording';

function fields(themes: ScoringTheme[], gist: boolean): string {
  return `"hook": <1-10>, "effort": <1-10>, "pull": <1-10>, "value": <1-10>, "score": <1-10>, "reason": "<${gist ? GIST_ASK : REASON_ASK}>"${themes.length ? ', "narratives": [<theme numbers>]' : ''}`;
}

export function buildSinglePrompt(post: ScoringPost, themes: ScoringTheme[] = [], rubric = RUBRIC, adNote = true, aiNote = true, gist = false): string {
  return `You rate social media posts, one at a time.

${rubric}${platformNotes(adNote, aiNote)}${themeSection(themes, false)}

Respond with ONLY valid JSON: {${fields(themes, gist)}}${mediaNotes([post])}

The post to rate:

${describePost(post)}`;
}

export function buildBatchPrompt(posts: ScoringPost[], themes: ScoringTheme[] = [], imageFor?: string, rubric = RUBRIC, adNote = true, aiNote = true, gist = false): string {
  const list =posts.map((p, i) => `[${i + 1}] ID: ${p.id}\n${describePost(p)}`).join('\n\n');
  // The description is asked for outside the rubric, so an edited rubric still gets one
  const imageNote = imageFor ? `\n\nThe attached image belongs only to post ID ${imageFor}; the other posts have no image. In that post's result, also include "image": what the image shows, stated plainly in 25 words or fewer, quoting any prominent text in it.` : '';
  const format = `Respond with ONLY valid JSON, one object per post in order, every object with all of these fields: {"results": [{"id": "<post ID>", ${fields(themes, gist)}}, ...]}`;

  // YouTube keeps the posts first. With the rubric ahead of them DeepSeek v4.1 Flash
  // scored video titles lower: about 50% at 5 or above on a replay of real titles,
  // against about 60% with the rubric last. Ending on the instruction or repeating
  // the scale after the posts did not bring it back. The other sites did not move.
  if (posts[0]?.platform === 'youtube') {
    return `Rate each of these social media posts.

${list}${imageNote}

${rubric}${mediaNotes(posts)}${platformNotes(adNote, aiNote)}${themeSection(themes, true)}

${format}`;
  }

  // Everywhere else, what is the same from one call to the next comes first and the
  // posts last: providers bill a repeated opening at a fraction of the input price (on
  // DeepSeek's cheapest provider, about a seventh), and it is most of the prompt.
  return `You rate social media posts.

${rubric}${platformNotes(adNote, aiNote)}${themeSection(themes, true)}

${format}${mediaNotes(posts)}

The posts to rate:

${list}${imageNote}`;
}

// Scored alone, a post loses its sense of scale: Gemini 2.5 Flash Lite rated a dense
// technical explainer 6-7 on its own but 2-3 alongside other posts. Small batches are
// padded with these two fixed posts, one at each end of the scale, as a reference;
// their results are discarded.
export const MIN_BATCH_FOR_CONTEXT = 3;
const CALIBRATION_PREFIX = 'calibration-';
const CALIBRATION_TEXTS = [
  { text: 'How TCP congestion control actually works, from slow start to BBR, with the equations and a worked example for each phase. Long thread, 1/14', source: 'netstack_notes' },
  { text: "They want you to forget what happened yesterday. I won't let them. Share before this gets taken down 😡👇", source: 'truth_daily_now' },
];

export function isCalibrationId(id: string | undefined): boolean {
  return !!id && id.startsWith(CALIBRATION_PREFIX);
}

// One image/video post, scored alongside the calibration posts: alone, the model
// rates anything intriguing 6-7. With attached=true the image is marked as its own.
export const MEDIA_POST_ID = 'post-1';
export function buildMediaPrompt(post: ScoringPost, themes: ScoringTheme[] = [], attached = true, rubric = RUBRIC, adNote = true, aiNote = true, gist = false): string {
  return buildBatchPrompt(withCalibration([{ ...post, id: MEDIA_POST_ID }]), themes, attached ? MEDIA_POST_ID : undefined, rubric, adNote, aiNote, gist);
}

// The scored post's item from a batch-shaped reply, skipping calibration items.
// Anything else (a single-object reply) passes through unchanged.
export function pickPostResult(parsed: unknown): unknown {
  const items = Array.isArray(parsed) ? parsed : (parsed as { results?: unknown } | null)?.results;
  if (!Array.isArray(items)) return parsed;
  return items.find(it => it && typeof it === 'object' && !isCalibrationId(String((it as { id?: unknown }).id ?? '').trim())) ?? parsed;
}

export function withCalibration(posts: ScoringPost[]): ScoringPost[] {
  if (posts.length === 0 || posts.length >= MIN_BATCH_FOR_CONTEXT) return posts;
  const platform = posts[0].platform;
  return [...posts, ...CALIBRATION_TEXTS.map((c, i) => ({
    id: `${CALIBRATION_PREFIX}${i + 1}`,
    platform,
    text: c.text,
    source: platform === 'twitter' || platform === 'instagram' ? `@${c.source}` : c.source,
  }))];
}

const clampRating = (n: unknown): number | undefined =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(10, Math.max(1, Math.round(n))) : undefined;

// Sub-ratings from a parsed response object; undefined unless all four are present
export function parseDims(obj: unknown): ScoreDims | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const o = obj as Record<string, unknown>;
  const hook = clampRating(o.hook), effort = clampRating(o.effort);
  const pull = clampRating(o.pull), value = clampRating(o.value);
  if (hook === undefined || effort === undefined || pull === undefined || value === undefined) return undefined;
  return { hook, effort, pull, value };
}

// The model's description of the attached image, from a parsed response item
export const IMAGE_DESCRIPTION_MAX = 300;
export function readImageDescription(obj: unknown): string | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const raw = (obj as Record<string, unknown>).image;
  if (typeof raw !== 'string') return undefined;
  const text = raw.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, IMAGE_DESCRIPTION_MAX) : undefined;
}

// A score computed from the sub-ratings with fixed weights. Production uses the
// model's own score (with Gemini 2.5 Flash Lite it fitted the eval better, 40/40
// vs 37/40), and falls back to this when the model leaves the score out, which
// Gemini sometimes does for a whole batch. Fitted on the eval with gpt-oss-120b
// sub-ratings: hook and value carry nearly all the signal; effort adds little
// once value is known.
export const SCORE_WEIGHTS = { base: 5, hook: 0.5, effort: 0, pull: 0, value: -0.75 };

export function scoreFromDims(d: ScoreDims, w = SCORE_WEIGHTS): number {
  const raw = w.base + w.hook * (d.hook - 5) + w.effort * (d.effort - 5) + w.pull * (d.pull - 5) + w.value * (d.value - 5);
  return Math.min(10, Math.max(1, Math.round(raw)));
}

// The 1-10 score from a parsed response item: the model's own score, else one
// computed from its sub-ratings. Undefined when neither is usable, so the post is
// left unscored (and re-scored) rather than given a made-up number. (A missing
// score used to become NaN, which reached the page as 0.)
export function readScore(item: unknown): number | undefined {
  if (!item || typeof item !== 'object') return undefined;
  const raw = (item as Record<string, unknown>).score;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (Number.isFinite(n)) return Math.min(10, Math.max(1, n));
  const dims = parseDims(item);
  return dims ? scoreFromDims(dims) : undefined;
}

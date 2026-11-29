import { MessageType, MessageResponses, ScoresResponse, EngagementScore, SessionLog, DailyNarrativeStats, WhitelistEntry, DEFAULT_BLUR_UNTIL_SCORED_TIMEOUT, isWhitelisted } from '../shared/types';
import { log, setLogLevel, PRE_0_1_41_BLUR_THRESHOLDS, DEFAULT_PHASE_TIMING } from '../shared/constants';
import { provisionFreeKey } from './provisioning';
import { getSecrets, withoutSecrets } from '../shared/secrets';
import { syncResearchConsent } from '../shared/research-consent';
import { SCORE_MESSAGE_PLATFORM, canScoreFrom } from '../shared/scoring-surfaces';
import { recordScrapeHealth, runDailyScrapeHealthCheck, runScrapeHealthCheckNow, getScrapeHealth } from './scrapeHealth';
import { sendLayoutReport } from './layoutReport';
import { takeBurstCard, recordBurstSignal, logBurstEvent, watchStrictnessChanges } from './burst';
import { takeWeekCard, recordWeekOutcome, buildWeekCard } from './weekReview';
import { takeStepUpCard, recordStepUpOutcome } from './stepUp';
import type { StepUpOutcome } from '../shared/step-up';
import type { WeekReviewOutcome } from '../shared/week-review';
import { syncOptionalScripts } from '../shared/optional-sites';
import { updateUninstallUrl, watchForUninstallUrlChanges } from './uninstall-url';

watchStrictnessChanges();

// Uninstall survey URL: set whenever the background starts, kept fresh on changes
updateUninstallUrl();
watchForUninstallUrlChanges();
import {
  getState,
  getSettings,
  setSettings,
  createSession,
  endSession,
  logImpressions,
  logAttention,
  isBaselineComplete,
  setState,
  cleanupOldScores,
  getAllSessions,
  getCalibrationStats,
  getNarrativeThemes,
  saveNarrativeTheme,
  deleteNarrativeTheme,
  getEmergingNarratives,
  getCounterStrategies,
  saveCounterStrategy,
  deleteCounterStrategy,
  recordHeartbeat,
  getGlobalSession,
  getSessionMinutes,
  getUsageDays,
  getCurrentPhase,
  clearScoreCache,
  getAdaptiveSettings,
  setAdaptiveSettings,
  shouldShowFeedbackPrompt,
  submitCalibrationFeedback,
  getEffectiveBlurThreshold,
  getEffectivePhaseThresholds,
  getScoreRecords,
} from './storage';
import { scorePosts, scoreTweets, scoreVideos, scoreInstagramPosts, scoreFacebookPosts, scoreLinkedInPosts } from './scorer';
import { getScheduledOrder } from './scheduler';
import { getApiUsage, resetApiUsage, getApiCallLog, getApiCallSummary, testRubric } from './openrouter';
import { rewriteResponse, recordClaudeHeartbeat, getClaudeFilterStatus } from './rewriter';
import { getProductivityStats } from './rescuetime';
import { ACCOUNT_URL } from '../shared/failed-score';
import { checkGrounding, logGroundingEvent } from './grounding';
import {
  discoverEmergingNarratives,
  confirmEmergingNarrative,
  dismissEmergingNarrative,
  getUnclassifiedCount,
} from './themeDiscovery';
import {
  syncYouTubeSubscriptions,
  getSubscriptionList,
  scheduleSubscriptionSync,
  handleSyncAlarm,
} from './subscriptions';

// Initialize extension state on install
chrome.runtime.onInstalled.addListener(async (details) => {
  log.debug(' installed, reason:', details.reason);

  // First run only: ask how strict to be
  if (details.reason === 'install') {
    // New installs reveal by holding only; hover-reveal is opt-in from the dashboard.
    // Written before the welcome tab opens so its strictness save can't race it.
    const fresh = await getSettings();
    await chrome.storage.local.set({
      installedAt: Date.now(),
      settings: { ...fresh, twitter: { ...fresh.twitter, hoverReveal: false } },
    });
    chrome.tabs.create({ url: chrome.runtime.getURL('welcome/welcome.html') });
  }

  // Set initial state with baseline start date
  const state = await getState();
  if (!state.baselineStartDate || state.baselineStartDate === 0) {
    await setState({ baselineStartDate: Date.now() });
  }

  // Schedule periodic cleanup
  chrome.alarms.create('cleanup', { periodInMinutes: 60 });

  // Schedule narrative theme discovery (daily)
  chrome.alarms.create('narrativeDiscovery', { periodInMinutes: 1440 }); // 24 hours

  // One-time: 5s was the old blur-until-scored default and was saved into settings
  // by any dashboard save, so treat a stored 5 as "default" and move it to 15
  const { migratedBlurTimeout15 } = await chrome.storage.local.get('migratedBlurTimeout15');
  if (!migratedBlurTimeout15) {
    const current = await getSettings();
    if (current.blurUntilScoredTimeout === 5) {
      await setSettings({ ...current, blurUntilScoredTimeout: DEFAULT_BLUR_UNTIL_SCORED_TIMEOUT });
    }
    await chrome.storage.local.set({ migratedBlurTimeout15: true });
  }

  // One-time: the Default preset's first phase went from 100 (no blur) to 70 in
  // 0.1.41. Installs from before that keep what they had: anyone still on the
  // built-in defaults gets the old values saved as their own.
  const { migratedNormal70 } = await chrome.storage.local.get('migratedNormal70');
  if (!migratedNormal70) {
    if (details.reason === 'update') {
      const current = await getSettings();
      if (!current.customThresholds?.enabled) {
        await setSettings({
          ...current,
          customThresholds: {
            blurThresholds: { ...PRE_0_1_41_BLUR_THRESHOLDS },
            phaseTiming: current.customThresholds?.phaseTiming ?? current.scheduler?.phaseThresholds ?? DEFAULT_PHASE_TIMING,
            enabled: true,
          },
        });
      }
    }
    await chrome.storage.local.set({ migratedNormal70: true });
  }

  // Schedule subscription sync if subscriptions-only mode is enabled
  const installedSettings = await getSettings();
  if (installedSettings.subscriptionsOnly) {
    scheduleSubscriptionSync();
  }

  // Create context menu for whitelisting authors
  // Guard for Firefox where contextMenus may not be available
  if (chrome.contextMenus) {
    chrome.contextMenus.create({
      id: 'tolerance-trust-author',
      title: 'Trust this author (never blur)',
      contexts: ['all'],
      documentUrlPatterns: [
        '*://old.reddit.com/*',
        '*://www.reddit.com/*',
        '*://reddit.com/*',
        '*://twitter.com/*',
        '*://x.com/*',
        '*://www.youtube.com/*',
        '*://www.instagram.com/*',
        '*://www.facebook.com/*',
        '*://www.linkedin.com/*',
      ],
    });
  }

  if (chrome.contextMenus) {
    chrome.contextMenus.create({
      id: 'tolerance-debug-post',
      title: 'Tolerance: debug this post',
      contexts: ['all'],
      documentUrlPatterns: ['*://twitter.com/*', '*://x.com/*'],
    });
  }

  // Pre-provision free tier API key (async, fire-and-forget)
  // This ensures the key is ready when the user first visits a social media site
  // Only logs on actual new provisioning (not when returning cached key)
  provisionFreeKey()
    .then(() => syncResearchConsent())
    .catch(err => {
      log.debug(` Free tier key pre-provisioning failed: ${err}`);
    });
});

// Retry a research opt-in/out that didn't reach the server
chrome.runtime.onStartup?.addListener(() => {
  syncResearchConsent();
  refreshOptionalScripts();
});

// claude.ai, TikTok and LinkedIn are optional sites: their content scripts exist only while access is granted
function refreshOptionalScripts(): void {
  syncOptionalScripts().catch(e => log.debug(' Could not sync optional site scripts', e));
}
chrome.runtime.onInstalled.addListener(refreshOptionalScripts);
chrome.permissions?.onAdded.addListener(refreshOptionalScripts);
chrome.permissions?.onRemoved.addListener(refreshOptionalScripts);

// Handle context menu clicks for author whitelisting
// Guard for Firefox where contextMenus may not be immediately available
if (chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'tolerance-debug-post' && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'DEBUG_CLICKED_POST' }).catch(() => {});
    return;
  }
  if (info.menuItemId !== 'tolerance-trust-author' || !tab?.id) return;

  try {
    // Ask content script for the clicked author
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_CLICKED_AUTHOR' });

    if (!response?.sourceId || !response?.platform) {
      log.debug('Context menu: No author found at click position');
      return;
    }

    const { sourceId, platform } = response;

    // Add to whitelist
    const settings = await getSettings();
    const whitelist: WhitelistEntry[] = settings.whitelist || [];

    // Check if already whitelisted
    const alreadyExists = isWhitelisted(sourceId, platform, whitelist);

    if (alreadyExists) {
      log.debug(`Context menu: ${sourceId} already whitelisted`);
      return;
    }

    // Add new entry
    const newEntry: WhitelistEntry = {
      sourceId,
      platform,
      createdAt: Date.now(),
      reason: 'Added via right-click menu',
    };

    whitelist.push(newEntry);
    await setSettings({ ...settings, whitelist });

    log.info(`Context menu: Added ${sourceId} (${platform}) to whitelist`);

    // Notify content script to refresh (optional visual feedback)
    chrome.tabs.sendMessage(tab.id, {
      type: 'AUTHOR_WHITELISTED',
      sourceId,
      platform,
    }).catch(() => {
      // Content script might not be ready, that's fine
    });
  } catch (err) {
    log.debug('Context menu error:', err);
  }
  });
}

// Handle alarms
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'cleanup') {
    await cleanupOldScores();
    await runDailyScrapeHealthCheck();
  } else if (alarm.name === 'narrativeDiscovery') {
    // Run theme discovery if enough unclassified posts accumulated
    const discovered = await discoverEmergingNarratives();
    if (discovered.length > 0) {
      log.debug(` Discovered ${discovered.length} emerging narratives`);
    }
  } else if (await handleSyncAlarm(alarm.name)) {
    // Subscription sync handled
  }
});

// Tab of the last content script that asked for scoring; those scripts can fetch images.
// Other tabs (claude.ai, tracker.js sites) message us too but have no image handler.
let activeContentScriptTabId: number | null = null;

// Fetch image as base64 via content script (needed for Reddit images that block API servers),
// falling back to fetching it here
export async function fetchImageViaContentScript(url: string): Promise<string | null> {
  if (activeContentScriptTabId) {
    try {
      const response = await chrome.tabs.sendMessage(activeContentScriptTabId, {
        type: 'FETCH_IMAGE_BASE64',
        url,
      });

      if (response?.success && response.base64) {
        return response.base64;
      }
      log.debug(` Image fetch failed: ${response?.error || 'unknown error'}`);
    } catch (err) {
      log.debug(` Image fetch error: ${err}`);
    }
  } else {
    log.debug(' No active content script tab for image fetch');
  }

  try {
    return await fetchImageInBackground(url);
  } catch (err) {
    log.debug(` Background image fetch failed: ${err}`);
    return null;
  }
}

// Same resize as the content scripts: max 512px JPEG, as a data URL
async function fetchImageInBackground(url: string): Promise<string> {
  const MAX_SIZE = 512;
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const img = await createImageBitmap(await response.blob());
  const scale = Math.min(1, MAX_SIZE / Math.max(img.width, img.height));
  const width = Math.round(img.width * scale);
  const height = Math.round(img.height * scale);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');
  ctx.drawImage(img, 0, 0, width, height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  log.debug(` Image fetched in background ${img.width}x${img.height} -> ${width}x${height}`);
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

// Move any API keys still in the settings object into their own store straight away,
// before a content script has a chance to read them (see shared/secrets.ts)
void getSecrets();

// Whether a message came from one of the extension's own pages (dashboard, popup)
// rather than from a content script running inside a website
function isOwnPage(sender: chrome.runtime.MessageSender): boolean {
  return !sender.tab || (sender.url ?? '').startsWith(chrome.runtime.getURL(''));
}

// Message handler for content script communication
// Also handles heartbeats from tracker.js on other social media sites
chrome.runtime.onMessage.addListener((message: MessageType | { type: string }, sender, sendResponse) => {
  if (typeof message?.type !== 'string') return false;
  // Track sender tab for potential image fetch requests
  if (sender.tab?.id && message.type.startsWith('SCORE_')) {
    activeContentScriptTabId = sender.tab.id;
  }
  // Handle SOCIAL_MEDIA_HEARTBEAT separately (comes from tracker.js, not typed in MessageType)
  if (message.type === 'SOCIAL_MEDIA_HEARTBEAT') {
    const canPrompt = (message as { canPrompt?: boolean }).canPrompt === true;
    (async () => {
      await recordHeartbeat();
      // The first-week card takes this heartbeat's prompt slot; grounding keeps counting
      const burst = await takeBurstCard(canPrompt);
      // The week-one card comes after the first week, so the two never compete
      const weekReview = burst ? null : await takeWeekCard(canPrompt);
      // Stepping strictness up waits until both of those are out of the way
      const stepUp = burst || weekReview ? null : await takeStepUpCard(canPrompt);
      const groundingMinutes = await checkGrounding(canPrompt && !burst && !weekReview && !stepUp);
      sendResponse({
        type: 'HEARTBEAT_ACK',
        ...(burst && { burst }),
        ...(weekReview && { weekReview }),
        ...(stepUp && { stepUp }),
        ...(groundingMinutes !== null && { grounding: { minutes: groundingMinutes } }),
      });
    })().catch(() => sendResponse({ type: 'HEARTBEAT_ACK' }));
    return true;
  }

  // First-week extinction-burst card: signals from feeds, and what the user did with it
  if (message.type === 'BURST_SIGNAL') {
    recordBurstSignal('reveals').then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === 'BURST_EVENT') {
    const { event, trigger } = message as unknown as { event: string; trigger?: string };
    logBurstEvent(event, trigger).then(() => sendResponse({ ok: true }));
    return true;
  }

  // Week-one card: what the person did with it, and the dashboard's preview of it
  if (message.type === 'WEEK_REVIEW_OUTCOME') {
    const { outcome } = message as unknown as { outcome: WeekReviewOutcome };
    recordWeekOutcome(outcome).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  // Step-up card: what the person did with it
  if (message.type === 'STEP_UP_OUTCOME') {
    const { outcome } = message as unknown as { outcome: StepUpOutcome };
    recordStepUpOutcome(outcome).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message.type === 'GET_WEEK_CARD_PREVIEW') {
    buildWeekCard().then(card => sendResponse({ card })).catch(() => sendResponse({ card: null }));
    return true;
  }

  // Grounding break overlay events (shown / declined / completed / ...)
  if (message.type === 'GROUNDING_EVENT') {
    const { event, exercise, host } = message as unknown as { event: string; exercise?: string; host?: string };
    logGroundingEvent({ event, exercise, host }).then(() => sendResponse({ ok: true }));
    return true;
  }

  // Twitter "debug this post" report: raw cache records for the post and its anchor
  if (message.type === 'DEBUG_SCORE_RECORDS') {
    const { ids } = message as unknown as { ids: string[] };
    getScoreRecords(ids).then(records => sendResponse({ records })).catch(() => sendResponse({ records: {} }));
    return true;
  }

  // "I'm done for now" at the end of a grounding break
  if (message.type === 'CLOSE_CURRENT_TAB') {
    if (sender.tab?.id !== undefined) {
      chrome.tabs.remove(sender.tab.id).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  // Handle CLAUDE_HEARTBEAT from claude.ai content script
  if (message.type === 'CLAUDE_HEARTBEAT') {
    recordClaudeHeartbeat().then(() => {
      sendResponse({ type: 'HEARTBEAT_ACK' });
    });
    return true;
  }

  // Handle CLAUDE_FILTER_STATUS from claude.ai content script
  if (message.type === 'CLAUDE_FILTER_STATUS') {
    getClaudeFilterStatus().then(sendResponse).catch(() => {
      sendResponse({ willRewrite: false, hideWhileStreaming: false });
    });
    return true;
  }

  // Handle REWRITE_RESPONSE from claude.ai content script
  if (message.type === 'REWRITE_RESPONSE') {
    const { text } = message as { type: string; text: string };
    rewriteResponse(text).then((result) => {
      sendResponse(result);
    }).catch((error) => {
      log.error('Rewrite error:', error);
      sendResponse({ rewritten: text, changed: false, skippedReason: 'handler-error' });
    });
    return true;
  }

  // Handle TEST_ENDPOINT for dashboard connection testing
  if (message.type === 'TEST_ENDPOINT') {
    // Dashboard only: this makes the background send a request to whatever address it
    // is given, which no page on a social site has any business asking for
    if (!isOwnPage(sender)) return false;
    const { endpoint, model, apiKey } = message as { type: string; endpoint: string; model?: string; apiKey?: string };
    testEndpointConnection(endpoint, model, apiKey).then(sendResponse);
    return true;
  }

  // Always answer. A handler that throws (database won't open, storage full) used to
  // leave the sender waiting with no reply at all.
  handleMessage(message as MessageType, sender).then(sendResponse).catch(error => {
    log.warn(` ${message.type} failed:`, error);
    sendResponse({ error: error instanceof Error ? error.message : String(error) });
  });
  return true; // Indicates async response
});

async function handleMessage(
  message: MessageType,
  sender: chrome.runtime.MessageSender
): Promise<unknown> {
  // Private messages must never be scored: refuse anything not sent from a feed page
  if (message.type in SCORE_MESSAGE_PLATFORM && !canScoreFrom(message.type, [sender.url, sender.tab?.url])) {
    log.warn(`Refused ${message.type}: not a scorable page`);
    return { type: 'SCORES_RESULT', scores: [] } satisfies ScoresResponse;
  }

  switch (message.type) {
    case 'GET_STATE': {
      const state = await getState();
      const settings = await getSettings();

      // Initialize log level from settings
      if (settings.logLevel) {
        setLogLevel(settings.logLevel);
      }

      // Check if baseline period is complete
      if (state.mode === 'baseline' && await isBaselineComplete()) {
        await setState({ mode: 'active' });
        state.mode = 'active';
        log.info('Baseline period complete, switching to active mode');
      }

      return { type: 'STATE_RESULT', state, settings: withoutSecrets(settings) } satisfies MessageResponses['GET_STATE'];
    }

    case 'SCORE_POSTS': {
      const scores = await scorePosts(message.posts);
      return { type: 'SCORES_RESULT', scores } satisfies ScoresResponse;
    }

    case 'SCORE_TWEETS': {
      const scores = await scoreTweets(message.tweets);
      return { type: 'SCORES_RESULT', scores } satisfies ScoresResponse;
    }

    case 'SCORE_VIDEOS': {
      const scores = await scoreVideos(message.videos);
      return { type: 'SCORES_RESULT', scores } satisfies ScoresResponse;
    }

    case 'SCORE_INSTAGRAM_POSTS': {
      const scores = await scoreInstagramPosts(message.posts);
      return { type: 'SCORES_RESULT', scores } satisfies ScoresResponse;
    }

    case 'SCORE_FACEBOOK_POSTS': {
      const scores = await scoreFacebookPosts(message.posts);
      return { type: 'SCORES_RESULT', scores } satisfies ScoresResponse;
    }

    case 'SCORE_LINKEDIN_POSTS': {
      const scores = await scoreLinkedInPosts(message.posts);
      return { type: 'SCORES_RESULT', scores } satisfies ScoresResponse;
    }

    case 'GET_SCHEDULER_ORDER': {
      const scoreMap = new Map<string, EngagementScore>();
      for (const score of message.scores) {
        scoreMap.set(score.postId, score);
      }

      const { orderedIds, hiddenIds } = await getScheduledOrder(message.postIds, scoreMap);
      return { type: 'SCHEDULER_ORDER_RESULT', orderedIds, hiddenIds } satisfies MessageResponses['GET_SCHEDULER_ORDER'];
    }

    case 'LOG_IMPRESSIONS': {
      // Ensure we have a session before logging
      let state = await getState();
      if (!state.currentSessionId) {
        await createSession(state.mode);
        state = await getState();
        log.debug(': Auto-created session for impressions');
      }
      await logImpressions(message.impressions);
      return { success: true };
    }

    case 'LOG_ATTENTION': {
      await logAttention(message.dwellUpdates, message.scrollBuckets);
      return { success: true };
    }

    case 'ENSURE_SESSION': {
      let state = await getState();
      const tabId = sender.tab?.id;
      if (!state.currentSessionId) {
        const session = await createSession(state.mode, tabId);
        log.debug(': Session created:', session.sessionId, 'for tab:', tabId);
        return { created: true, sessionId: session.sessionId };
      }
      // Update tab association if needed
      if (tabId && state.sessionTabId !== tabId) {
        await setState({ sessionTabId: tabId });
      }
      return { created: false, sessionId: state.currentSessionId };
    }

    case 'GET_API_USAGE': {
      const usage = await getApiUsage();
      return { type: 'API_USAGE_RESULT', usage };
    }

    case 'RESET_API_USAGE': {
      await resetApiUsage();
      return { success: true };
    }

    case 'GET_API_CALL_LOG': {
      const callLog = await getApiCallLog();
      return { type: 'API_CALL_LOG_RESULT', callLog };
    }

    case 'GET_API_CALL_SUMMARY': {
      const summary = await getApiCallSummary();
      return { type: 'API_CALL_SUMMARY_RESULT', summary };
    }

    case 'CLEAR_SCORE_CACHE': {
      const count = await clearScoreCache();
      return { type: 'SCORE_CACHE_CLEARED', count };
    }

    case 'TEST_RUBRIC': {
      const rows = await testRubric(message.rubric);
      return { type: 'RUBRIC_TEST_RESULT', rows };
    }

    case 'GET_DASHBOARD_DATA': {
      // Aggregates only - raw sessions/post content can exceed the 64 MiB
      // extension message limit. Export reads IndexedDB directly instead.
      const sessions = await getAllSessions();
      const apiUsage = await getApiUsage();
      const calibrationStats = await getCalibrationStats('24h');
      const stats = {
        sessionsCount: sessions.length,
        totalPosts: 0,
        totalHigh: 0,
        totalMedium: 0,
        totalLow: 0,
        postsReordered: 0,
      };
      for (const session of sessions) {
        const posts = session.posts || [];
        const dist = session.engagementDistribution || { high: 0, medium: 0, low: 0 };
        stats.totalPosts += posts.length;
        stats.totalHigh += dist.high || 0;
        stats.totalMedium += dist.medium || 0;
        stats.totalLow += dist.low || 0;
        stats.postsReordered += posts.filter(p => p.wasReordered).length;
      }
      log.debug('GET_DASHBOARD_DATA:', { ...stats, apiUsage, calibrationStats });
      return {
        type: 'DASHBOARD_DATA_RESULT',
        stats,
        apiUsage,
        calibrationStats,
      };
    }

    case 'GET_CALIBRATION_STATS': {
      const period = message.period || '24h';
      const stats = await getCalibrationStats(period);
      return { type: 'CALIBRATION_STATS_RESULT', stats };
    }

    case 'GET_GLOBAL_SESSION': {
      const globalSession = await getGlobalSession();
      const settings = await getSettings();
      // Use getSessionMinutes() to respect test override from dashboard slider
      const effectiveMinutes = await getSessionMinutes();
      const phase = getCurrentPhase(
        effectiveMinutes,
        settings.scheduler.phaseThresholds
      );
      return {
        type: 'GLOBAL_SESSION_RESULT',
        globalSession: { ...globalSession, totalMinutes: effectiveMinutes },
        phase,
        settings: {
          progressiveBoredomEnabled: settings.scheduler.progressiveBoredomEnabled,
          phaseThresholds: settings.scheduler.phaseThresholds,
          phaseRatios: settings.scheduler.phaseRatios,
        },
      } satisfies MessageResponses['GET_GLOBAL_SESSION'];
    }

    case 'GET_USAGE_DAYS': {
      return { type: 'USAGE_DAYS_RESULT', days: await getUsageDays(message.count) };
    }

    case 'GET_PRODUCTIVITY': {
      const productivity = await getProductivityStats();
      return { type: 'PRODUCTIVITY_RESULT', productivity };
    }

    case 'GET_CARD_DATA': {
      // Get all data needed for the reminder card
      const [productivity, state, settings, sessions] = await Promise.all([
        getProductivityStats(),
        getState(),
        getSettings(),
        getAllSessions(),
      ]);

      // Calculate high-engagement posts seen today
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todaySessions = sessions.filter(s => s.startTime >= todayStart.getTime());
      const highEngagementToday = todaySessions.reduce(
        (sum, s) => sum + s.engagementDistribution.high,
        0
      );

      return {
        type: 'CARD_DATA_RESULT',
        productivity,
        settings: withoutSecrets(settings),
        state,
        highEngagementToday,
      };
    }

    // ==========================================
    // Narrative Awareness Handlers
    // ==========================================

    case 'GET_NARRATIVE_THEMES': {
      const themes = await getNarrativeThemes();
      return { type: 'NARRATIVE_THEMES_RESULT', themes };
    }

    case 'UPDATE_NARRATIVE_THEME': {
      await saveNarrativeTheme(message.theme);
      return { success: true };
    }

    case 'DELETE_NARRATIVE_THEME': {
      const deleted = await deleteNarrativeTheme(message.themeId);
      return { success: deleted };
    }

    case 'GET_EMERGING_NARRATIVES': {
      const emerging = await getEmergingNarratives();
      const unclassifiedCount = getUnclassifiedCount();
      return { type: 'EMERGING_NARRATIVES_RESULT', emerging, unclassifiedCount };
    }

    case 'CONFIRM_EMERGING_NARRATIVE': {
      const newTheme = await confirmEmergingNarrative(message.id, message.name);
      if (newTheme) {
        await saveNarrativeTheme(newTheme);
        return { success: true, theme: newTheme };
      }
      return { success: false, error: 'Narrative not found' };
    }

    case 'DISMISS_EMERGING_NARRATIVE': {
      await dismissEmergingNarrative(message.id);
      return { success: true };
    }

    case 'TRIGGER_NARRATIVE_DISCOVERY': {
      const discovered = await discoverEmergingNarratives();
      return { type: 'DISCOVERY_RESULT', discovered };
    }

    case 'GET_NARRATIVE_TRENDS': {
      // Calculate narrative exposure trends from sessions
      const sessions = await getAllSessions();
      const trends = calculateNarrativeTrends(sessions, message.days);
      return { type: 'NARRATIVE_TRENDS_RESULT', trends };
    }

    case 'GET_COUNTER_STRATEGIES': {
      const strategies = await getCounterStrategies();
      return { type: 'COUNTER_STRATEGIES_RESULT', strategies };
    }

    case 'SAVE_COUNTER_STRATEGY': {
      await saveCounterStrategy(message.strategy);
      return { success: true };
    }

    case 'DELETE_COUNTER_STRATEGY': {
      await deleteCounterStrategy(message.strategyId);
      return { success: true };
    }

    // ==========================================
    // Adaptive Calibration Handlers
    // ==========================================

    case 'GET_ADAPTIVE_SETTINGS': {
      const adaptive = await getAdaptiveSettings();
      return { type: 'ADAPTIVE_SETTINGS_RESULT', adaptive };
    }

    // Dashboard "reset": drop the daily-feedback threshold adjustment back to 0
    case 'RESET_THRESHOLD_ADJUSTMENT': {
      const adaptive = await getAdaptiveSettings();
      await setAdaptiveSettings({ ...adaptive, blurThresholdOffset: 0 });
      return { ok: true };
    }

    case 'GET_FEEDBACK_PROMPT_STATUS': {
      const status = await shouldShowFeedbackPrompt();
      return { type: 'FEEDBACK_PROMPT_STATUS_RESULT', ...status };
    }

    case 'SUBMIT_CALIBRATION_FEEDBACK': {
      const adaptive = await submitCalibrationFeedback(message.response);
      return { type: 'CALIBRATION_FEEDBACK_RESULT', success: true, adaptive };
    }

    case 'OPEN_DASHBOARD': {
      const anchor = message.section ? `#${message.section}` : '';
      await chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard/index.html${anchor}`) });
      return { success: true };
    }

    case 'OPEN_ACCOUNT': {
      await chrome.tabs.create({ url: ACCOUNT_URL });
      return { success: true };
    }

    case 'GET_EFFECTIVE_BLUR_THRESHOLD': {
      const adaptive = await getAdaptiveSettings();
      const threshold = await getEffectiveBlurThreshold(message.phase, adaptive.blurThresholdOffset, message.site);
      return { type: 'BLUR_THRESHOLD_RESULT', threshold, phase: message.phase } satisfies MessageResponses['GET_EFFECTIVE_BLUR_THRESHOLD'];
    }

    // ==========================================
    // Subscription Sync Handlers
    // ==========================================

    case 'SCRAPE_HEALTH': {
      await recordScrapeHealth(message.platform, { loads: message.loads, posts: message.posts, fields: message.fields });
      return { success: true };
    }

    case 'LAYOUT_REPORT': {
      return { success: await sendLayoutReport(message) };
    }

    case 'GET_SCRAPE_HEALTH': {
      return { type: 'SCRAPE_HEALTH_RESULT', ...(await getScrapeHealth()) };
    }

    case 'RUN_SCRAPE_HEALTH_CHECK': {
      return { type: 'SCRAPE_HEALTH_REPORT', report: await runScrapeHealthCheckNow() };
    }

    case 'SYNC_SUBSCRIPTIONS': {
      const handles = await syncYouTubeSubscriptions();
      // The dashboard sends this when Subscriptions Only is turned on. The daily
      // refresh used to be scheduled only at install or update, so a list synced
      // from the dashboard was fetched once and then went stale.
      scheduleSubscriptionSync();
      return { success: true, count: handles.length, handles };
    }

    case 'GET_SUBSCRIPTIONS': {
      const subs = await getSubscriptionList();
      return { type: 'SUBSCRIPTIONS_RESULT', subscriptions: subs };
    }

    default:
      console.warn('Unknown message type:', message);
      return { error: 'Unknown message type' };
  }
}

// Whether a URL is on one of these sites, by host name. (These used to be substring
// tests on the whole URL, so netflix.com, dropbox.com and xbox.com all counted as
// x.com, and any URL mentioning reddit.com counted as Reddit.)
function isOnSite(url: string | undefined, ...domains: string[]): boolean {
  if (!url) return false;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return domains.some(d => host === d || host.endsWith('.' + d));
}

const isRedditUrl = (url?: string): boolean => isOnSite(url, 'reddit.com');
const isTwitterUrl = (url?: string): boolean => isOnSite(url, 'twitter.com', 'x.com');
const isYouTubeUrl = (url?: string): boolean => isOnSite(url, 'youtube.com');
const isInstagramUrl = (url?: string): boolean => isOnSite(url, 'instagram.com');
const isFacebookUrl = (url?: string): boolean => isOnSite(url, 'facebook.com');
// Only seen once LinkedIn is switched on in the dashboard: until then the browser
// doesn't tell the extension the address of a LinkedIn tab
const isLinkedInUrl = (url?: string): boolean => isOnSite(url, 'linkedin.com');

// Helper to check if URL is any supported social media platform
function isSocialMediaUrl(url?: string): boolean {
  return isRedditUrl(url) || isTwitterUrl(url) || isYouTubeUrl(url) || isInstagramUrl(url) || isFacebookUrl(url) || isLinkedInUrl(url);
}

// Session lifecycle management
// Sessions persist while browsing social media - only end when leaving entirely

// Create session when switching to a social media tab (if no session exists)
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    const state = await getState();

    if (isSocialMediaUrl(tab.url)) {
      // On social media - create session if none exists, or if switching to a different tab
      if (!state.currentSessionId) {
        await createSession(state.mode, activeInfo.tabId);
        const platform = isTwitterUrl(tab.url) ? 'Twitter' :
                        isInstagramUrl(tab.url) ? 'Instagram' :
                        isYouTubeUrl(tab.url) ? 'YouTube' :
                        isFacebookUrl(tab.url) ? 'Facebook' : 'Reddit';
        log.debug(` Session created for ${platform} tab`, activeInfo.tabId);
      } else if (state.sessionTabId !== activeInfo.tabId) {
        // Switching to a different social media tab - update the tab association
        await setState({ sessionTabId: activeInfo.tabId });
        log.debug(': Session transferred to tab', activeInfo.tabId);
      }
    }
  } catch (e) {
    // Tab might not exist anymore
  }
});

// Only end session when navigating away from social media entirely (not internal navigation)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  // Only check on completed navigation to avoid false positives during loading
  if (changeInfo.status === 'complete') {
    const state = await getState();

    // Only end session if:
    // 1. We have an active session
    // 2. This is the session's tab
    // 3. The URL is no longer social media
    if (state.currentSessionId && state.sessionTabId === tabId && !isSocialMediaUrl(tab.url)) {
      await endSession();
      log.debug(': Session ended - navigated away from social media');
    }
  }
});

// End session only when the session's tab is closed
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getState();
  if (state.currentSessionId && state.sessionTabId === tabId) {
    await endSession();
    log.debug(': Session ended - tab closed');
  }
});

// Calculate narrative trends from session data
function calculateNarrativeTrends(sessions: SessionLog[], days: number): DailyNarrativeStats[] {
  const stats: Map<string, DailyNarrativeStats> = new Map();
  const now = Date.now();
  const cutoff = now - days * 24 * 60 * 60 * 1000;

  // Initialize stats for each day
  for (let i = 0; i < days; i++) {
    const date = new Date(now - i * 24 * 60 * 60 * 1000);
    const dateStr = date.toISOString().split('T')[0];
    stats.set(dateStr, {
      date: dateStr,
      themeCounts: {},
      totalPosts: 0,
      exposure: {},
    });
  }

  // Aggregate posts from sessions
  for (const session of sessions) {
    if (session.startTime < cutoff) continue;

    const sessionDate = new Date(session.startTime).toISOString().split('T')[0];
    const dayStat = stats.get(sessionDate);
    if (!dayStat) continue;

    for (const post of session.posts) {
      dayStat.totalPosts++;

      if (post.narrativeThemeId) {
        dayStat.themeCounts[post.narrativeThemeId] =
          (dayStat.themeCounts[post.narrativeThemeId] || 0) + 1;
      }
    }
  }

  // Calculate exposure percentages and baseline averages
  const result = Array.from(stats.values()).sort((a, b) => a.date.localeCompare(b.date));

  for (const dayStat of result) {
    if (dayStat.totalPosts > 0) {
      for (const [themeId, count] of Object.entries(dayStat.themeCounts)) {
        dayStat.exposure[themeId] = Math.round((count / dayStat.totalPosts) * 100);
      }
    }
  }

  // Calculate 7-day rolling baseline for each theme
  for (let i = 0; i < result.length; i++) {
    const dayStat = result[i];
    dayStat.baselineAvg = {};

    // Get previous 7 days (or as many as available)
    const windowStart = Math.max(0, i - 7);
    const window = result.slice(windowStart, i);

    if (window.length > 0) {
      // Collect all theme IDs from window
      const allThemes = new Set<string>();
      for (const w of window) {
        Object.keys(w.exposure).forEach(t => allThemes.add(t));
      }

      // Calculate average for each theme
      for (const themeId of allThemes) {
        const values = window.map(w => w.exposure[themeId] || 0);
        const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
        dayStat.baselineAvg[themeId] = Math.round(avg);
      }
    }
  }

  return result;
}

// Test endpoint connection for dashboard
async function testEndpointConnection(
  endpoint: string,
  model?: string,
  apiKey?: string
): Promise<{ success: boolean; message: string; model?: string; responseTime?: number }> {
  const startTime = Date.now();

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    // Add Authorization header if API key is provided
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || 'test',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 5,
        stream: false,
      }),
    });

    const responseTime = Date.now() - startTime;

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      return {
        success: false,
        message: `HTTP ${response.status}: ${errorText.slice(0, 100)}`,
      };
    }

    const data = await response.json();

    // Check if we got a valid response
    if (data.choices && data.choices.length > 0) {
      return {
        success: true,
        message: 'Connection successful',
        model: data.model || model,
        responseTime,
      };
    } else if (data.error) {
      return {
        success: false,
        message: data.error.message || 'API returned an error',
      };
    } else {
      return {
        success: true,
        message: 'Connected (unexpected response format)',
        responseTime,
      };
    }
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      return {
        success: false,
        message: 'Connection refused - is the server running?',
      };
    }
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

log.debug(' background service worker loaded');

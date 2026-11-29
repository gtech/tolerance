// Sends a layout report to api.tolerance.lol: the structure of a home feed where no
// posts were found, with text, links and images already taken out by the content
// script (shared/layout-report.ts). Sent only after the person pressed "Send layout";
// no install id or key goes with it.
import type { HealthPlatform } from '../shared/scrape-health';
import { LAYOUT_MAX_CHARS } from '../shared/layout-report';

const API_BASE = 'https://api.tolerance.lol';

export interface LayoutReportMessage {
  platform: HealthPlatform;
  layout: string;
  path: string;
  width: number;
  height: number;
  lang: string;
}

export async function sendLayoutReport(report: LayoutReportMessage): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/api/feedback/layout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: report.platform,
        layout: report.layout.slice(0, LAYOUT_MAX_CHARS + 100),
        path: report.path,
        width: report.width,
        height: report.height,
        lang: report.lang,
        version: chrome.runtime.getManifest().version,
        browser: chrome.runtime.getURL('').startsWith('moz-extension:') ? 'firefox' : 'chrome',
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

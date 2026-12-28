// Builds and sanitizes the visitor context shared between browser diagnostics, Vercel headers, and MongoDB visit history.
// Keeps client payloads strictly allowlisted and provides a deterministic fallback summary when the AI provider is unavailable.
import { createHash } from 'crypto';
import { isIP } from 'net';
import { INDIA_REGIONS } from './india-regions.mjs';
import { isVisitorInfoQuestion } from './visitor-question.mjs';

export { isVisitorInfoQuestion };

const ALLOWED_DEVICE_FIELDS = [
  'browser', 'platform', 'language', 'timeZone', 'cores', 'memory',
  'pointer', 'touchPoints', 'viewport', 'screen', 'pixelRatio',
  'colorScheme', 'reducedMotion', 'online', 'effectiveType', 'downlink',
  'rtt', 'saveData', 'storageUsed', 'storageQuota', 'localStorage',
  'gpuRenderer', 'gpuVendor', 'currentPath', 'landingPath',
];

function cleanScalar(value, maxLength = 120) {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return null;
  const cleaned = String(value).replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

export function sanitizeVisitorContext(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const sanitized = {};
  for (const key of ALLOWED_DEVICE_FIELDS) {
    const value = cleanScalar(raw[key]);
    if (value !== null) sanitized[key] = value;
  }
  if (Number.isSafeInteger(raw.sessionInteractions) && raw.sessionInteractions >= 0 && raw.sessionInteractions <= 10000) {
    sanitized.sessionInteractions = raw.sessionInteractions;
  }
  return Object.keys(sanitized).length ? sanitized : null;
}

function decodeHeader(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try { return cleanScalar(decodeURIComponent(value.trim()), 100); } catch { return cleanScalar(value.trim(), 100); }
}

function countryDisplayName(code) {
  if (!code) return null;
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch { return code; }
}

export function extractServerVisitorInfo(req, env = process.env) {
  const headers = req?.headers || {};
  const forwarded = env.VERCEL === '1'
    ? (headers['x-vercel-forwarded-for'] || headers['x-forwarded-for'])
    : null;
  const rawIp = typeof forwarded === 'string'
    ? forwarded.split(',')[0].trim()
    : (req?.socket?.remoteAddress || '');
  const ip = cleanScalar(rawIp.replace(/^::ffff:/, ''), 64);
  const countryCode = cleanScalar(String(headers['x-vercel-ip-country'] || '').toUpperCase().slice(0, 2), 2);
  const regionHeader = cleanScalar(headers['x-vercel-ip-country-region'], 16);
  const inRegion = regionHeader ? regionHeader.replace(/^IN-/, '').slice(0, 8) : '';
  const state = countryCode === 'IN' ? (INDIA_REGIONS[inRegion] || regionHeader) : regionHeader;
  return {
    ip,
    isLocalhost: ip === '::1' || ip === '127.0.0.1',
    city: decodeHeader(headers['x-vercel-ip-city']),
    state,
    countryCode,
    country: countryDisplayName(countryCode),
    edgeTimeZone: decodeHeader(headers['x-vercel-ip-timezone']),
  };
}

export async function lookupVisitHistory(ip, { portfolioCollection, env = process.env } = {}) {
  const isProd = env.VERCEL_ENV === 'production';
  if (!ip || !isIP(ip) || !env.MONGODB_URI || !portfolioCollection) {
    return { available: false, firstVisit: isProd ? null : null, visitCount: null, isProductionAnalytics: isProd };
  }
  try {
    const visitorId = createHash('sha256').update(ip).digest('hex');
    const [totalsCol, activityCol] = await Promise.all([
      portfolioCollection('visitor_totals'),
      portfolioCollection('visitor_activity'),
    ]);
    const [totals, activityCount, recent] = await Promise.all([
      totalsCol.findOne({ _id: visitorId }, { maxTimeMS: 2000 }),
      activityCol.countDocuments({ visitorId }, { maxTimeMS: 2000 }),
      activityCol.find(
        { visitorId },
        { projection: { landingPath: 1, landedAtIST: 1, activeSeconds: 1, durationSeconds: 1 } }
      ).sort({ landedAt: -1 }).limit(1).maxTimeMS(2000).toArray(),
    ]);
    const visitCount = Math.max(totals?.landingCount || 0, activityCount || 0);
    return {
      available: true,
      isProductionAnalytics: isProd,
      visitCount,
      firstVisit: visitCount <= 1,
      firstSeenIST: totals?.firstSeenIST || recent[0]?.landedAtIST || null,
      lastSeenIST: totals?.lastSeenIST || null,
      lastLandingPath: recent[0]?.landingPath || null,
      storedState: totals?.state || null,
      storedCountry: totals?.country || null,
    };
  } catch {
    return { available: false, firstVisit: null, visitCount: null, isProductionAnalytics: isProd };
  }
}

function describeVisit(visitHistory, clientDevice) {
  const path = clientDevice?.currentPath || visitHistory?.lastLandingPath;
  const interactions = Number.isFinite(clientDevice?.sessionInteractions)
    ? `${clientDevice.sessionInteractions} tracked clicks/views in this tab`
    : null;
  if (!visitHistory?.available) {
    const base = visitHistory?.isProductionAnalytics
      ? 'Visit history from MongoDB is unavailable right now.'
      : 'Visit history is only persisted in production analytics (not in local/preview environments).';
    return [base, path ? `Current page: ${path}` : null, interactions].filter(Boolean).join(' · ');
  }
  if (visitHistory.visitCount === 0) {
    return [
      visitHistory.isProductionAnalytics
        ? 'This appears to be your first visit from this IP (no prior visits recorded in MongoDB yet).'
        : 'No prior visits recorded for this IP in MongoDB (analytics persistence is disabled outside production).',
      path ? `Current page: ${path}` : null,
      interactions,
    ].filter(Boolean).join(' · ');
  }
  if (visitHistory.visitCount === 1) {
    return [
      `Yes — this is your first recorded visit from this IP (1 visit on record${visitHistory.firstSeenIST ? `, started ${visitHistory.firstSeenIST}` : ''}).`,
      path ? `Current page: ${path}` : null,
      interactions,
    ].filter(Boolean).join(' · ');
  }
  return [
    `No — you are a returning visitor with ${visitHistory.visitCount} recorded visits from this IP${visitHistory.firstSeenIST ? ` (first seen ${visitHistory.firstSeenIST})` : ''}.`,
    path ? `Current page: ${path}` : null,
    interactions,
  ].filter(Boolean).join(' · ');
}

function locationSummary(serverInfo, visitHistory) {
  const city = serverInfo.city;
  const state = serverInfo.state || visitHistory?.storedState;
  const country = serverInfo.country || countryDisplayName(visitHistory?.storedCountry);
  const parts = [city, state, country].filter(Boolean);
  if (parts.length) return parts.join(', ');
  return serverInfo.isLocalhost
    ? 'Unavailable (localhost session — edge geo headers are only added on deployed Vercel requests)'
    : 'Unavailable (city/country headers not exposed on this request)';
}

export function formatVisitorContext(serverInfo, visitHistory, clientDevice) {
  const lines = [
    `IP address: ${serverInfo.ip ? `${serverInfo.ip}${serverInfo.isLocalhost ? ' (localhost)' : ''}` : 'Unavailable'}`,
    `Approximate location (from edge headers): ${locationSummary(serverInfo, visitHistory)}`,
    `Visit status: ${describeVisit(visitHistory, clientDevice)}`,
  ];
  if (clientDevice) {
    lines.push(
      `Browser & OS: ${[clientDevice.browser, clientDevice.platform].filter(Boolean).join(' on ') || 'Unavailable'}`,
      `Language & time zone: ${[clientDevice.language, clientDevice.timeZone].filter(Boolean).join(' · ') || 'Unavailable'}`,
      `Hardware: ${[clientDevice.cores && `${clientDevice.cores} logical cores`, clientDevice.memory && `${clientDevice.memory} RAM`, clientDevice.gpuRenderer && `GPU: ${clientDevice.gpuRenderer}`].filter(Boolean).join(' · ') || 'Unavailable'}`,
      `Display & input: ${[clientDevice.screen && `screen ${clientDevice.screen}`, clientDevice.viewport && `viewport ${clientDevice.viewport}`, clientDevice.pixelRatio && `${clientDevice.pixelRatio} DPR`, clientDevice.colorScheme && `${clientDevice.colorScheme} theme`, clientDevice.pointer].filter(Boolean).join(' · ') || 'Unavailable'}`,
      `Network & storage: ${[clientDevice.online, clientDevice.effectiveType, clientDevice.downlink, clientDevice.rtt, clientDevice.storageUsed && `origin storage ${clientDevice.storageUsed}`, clientDevice.localStorage && `localStorage ${clientDevice.localStorage}`].filter(Boolean).join(' · ') || 'Unavailable'}`,
    );
  } else {
    lines.push('Browser & device diagnostics: Not included in this request.');
  }
  return lines.join('\n');
}

export function visitorFallbackAnswer(serverInfo, visitHistory, clientDevice) {
  const ipText = serverInfo.ip ? `${serverInfo.ip}${serverInfo.isLocalhost ? ' (localhost)' : ''}` : 'Unavailable';
  const locText = locationSummary(serverInfo, visitHistory);
  const visitText = describeVisit(visitHistory, clientDevice);
  const sections = [
    'Here is what this portfolio can observe about your current session:',
    `• Network & location: IP ${ipText} · Location: ${locText}`,
    `• Visit history: ${visitText}`,
  ];
  if (clientDevice) {
    sections.push(
      `• Device & browser (same diagnostics as Task Manager): ${clientDevice.browser || 'Unknown browser'} on ${clientDevice.platform || 'Unknown OS'} · ${clientDevice.cores || '?'} cores · ${clientDevice.memory || 'memory unavailable'} · GPU: ${clientDevice.gpuRenderer || 'unavailable'}`,
      `• Display & preferences: ${clientDevice.screen || '?'} screen (${clientDevice.viewport || '?'} viewport, ${clientDevice.pixelRatio || '?'}) · ${clientDevice.colorScheme || '?'} mode · Reduced motion: ${clientDevice.reducedMotion || '?'} · Pointer: ${clientDevice.pointer || '?'}`,
      `• Connection & storage: ${clientDevice.online || '?'} (${clientDevice.effectiveType || 'n/a'}, ${clientDevice.downlink || 'n/a'}, ${clientDevice.rtt || 'n/a'}) · Origin storage: ${clientDevice.storageUsed || 'n/a'} · localStorage: ${clientDevice.localStorage || 'n/a'}`,
    );
  }
  sections.push('Device diagnostics come on demand from your browser (just like the After Hours Task Manager), while IP, approximate location, and visit counts come from server headers and MongoDB analytics.');
  return sections.join('\n\n');
}

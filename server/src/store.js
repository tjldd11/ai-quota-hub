import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const CACHE_FILE = path.join(DATA_DIR, 'cache.json');

const SECRET_FIELDS = ['token', 'cookie', 'apiKey', 'authHeader'];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function nextResetIso(hoursFromNow) {
  return new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
}

export function createDefaultConfig() {
  return {
    cacheTtlSeconds: 300,
    providers: [
      {
        id: 'antigravity',
        name: 'Antigravity',
        provider: 'antigravity',
        plan: 'Pro',
        accent: '#6366f1',
        enabled: true,
        demoMode: true,
        manual: {
          used: 18,
          limit: 100,
          unit: '%',
          resetCycle: '5h',
          resetAt: nextResetIso(3.5),
          secondaryLabel: 'Gemini 3.1 / Claude 额度正常',
        },
        credentials: {},
      },
      {
        id: 'claude',
        name: 'Claude',
        provider: 'claude',
        plan: 'Max',
        accent: '#d97706',
        enabled: true,
        demoMode: true,
        manual: {
          used: 34,
          limit: 100,
          unit: '%',
          resetCycle: '5h',
          resetAt: nextResetIso(2.2),
          secondaryLabel: '7天窗口剩余 72%',
        },
        credentials: {
          token: '',
        },
      },
      {
        id: 'cursor',
        name: 'Cursor',
        provider: 'cursor',
        plan: 'Pro',
        accent: '#0ea5e9',
        enabled: true,
        demoMode: true,
        manual: {
          used: 186,
          limit: 500,
          unit: '次',
          resetCycle: 'monthly',
          resetAt: nextResetIso(24 * 14),
          secondaryLabel: 'Fast Requests',
        },
        credentials: {
          cookie: '',
          userId: '',
        },
      },
      {
        id: 'copilot',
        name: 'GitHub Copilot',
        provider: 'copilot',
        plan: 'Pro',
        accent: '#10b981',
        enabled: true,
        demoMode: true,
        manual: {
          used: 45,
          limit: 300,
          unit: '次',
          resetCycle: 'monthly',
          resetAt: nextResetIso(24 * 16),
          secondaryLabel: 'Premium Requests',
        },
        credentials: {
          token: '',
        },
      },
      {
        id: 'codex',
        name: 'ChatGPT / Codex',
        provider: 'codex',
        plan: 'Plus',
        accent: '#14b8a6',
        enabled: true,
        demoMode: true,
        manual: {
          used: 12,
          limit: 100,
          unit: '%',
          resetCycle: '5h',
          resetAt: nextResetIso(4.1),
          secondaryLabel: '周窗口剩余 91%',
        },
        credentials: {
          token: '',
        },
      },
    ],
  };
}

function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function loadConfig() {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    const initial = createDefaultConfig();
    writeJsonAtomic(CONFIG_FILE, initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.providers)) {
      parsed.providers = [];
    }
    return parsed;
  } catch {
    const fallback = createDefaultConfig();
    writeJsonAtomic(CONFIG_FILE, fallback);
    return fallback;
  }
}

export function saveConfig(config) {
  writeJsonAtomic(CONFIG_FILE, config);
}

export function loadCache() {
  ensureDataDir();
  if (!fs.existsSync(CACHE_FILE)) {
    return { updatedAt: null, items: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return { updatedAt: null, items: {} };
  }
}

export function saveCache(cache) {
  writeJsonAtomic(CACHE_FILE, cache);
}

export function maskSecret(value) {
  if (!value || typeof value !== 'string') return '';
  if (value.length <= 8) return '••••••••';
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}

export function sanitizeProviderForClient(provider) {
  const clone = structuredClone(provider);
  if (clone.credentials && typeof clone.credentials === 'object') {
    for (const key of SECRET_FIELDS) {
      if (clone.credentials[key]) {
        clone.credentials[key] = maskSecret(clone.credentials[key]);
        clone.credentials[`${key}Configured`] = true;
      } else {
        clone.credentials[`${key}Configured`] = false;
      }
    }
  }
  return clone;
}

export function mergeCredentials(existing = {}, incoming = {}) {
  const merged = { ...existing };
  for (const [key, val] of Object.entries(incoming || {})) {
    if (key.endsWith('Configured')) continue;
    if (SECRET_FIELDS.includes(key)) {
      // Keep existing secret if client sent masked placeholder or empty string when already configured
      if (typeof val === 'string' && (val.includes('••••') || val === '')) {
        if (val === '' && !existing[key]) merged[key] = '';
        continue;
      }
    }
    merged[key] = val;
  }
  return merged;
}

export function slugifyId(name) {
  const base = String(name || 'model')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'model';
  return `${base}-${crypto.randomBytes(2).toString('hex')}`;
}

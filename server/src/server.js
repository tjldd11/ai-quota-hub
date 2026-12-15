import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadConfig,
  saveConfig,
  loadCache,
  saveCache,
  sanitizeProviderForClient,
  mergeCredentials,
  slugifyId,
} from './store.js';
import { fetchProviderQuota } from './providers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const API_TOKEN = (process.env.API_TOKEN || '').trim();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Token');
}

function sendJson(res, status, data) {
  setCorsHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function serveStaticFile(res, filename) {
  const fullPath = path.join(PUBLIC_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    sendJson(res, 404, { error: 'Not Found' });
    return;
  }
  const ext = path.extname(fullPath);
  setCorsHeaders(res);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(fullPath).pipe(res);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 512) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function isAuthorized(req, urlObj) {
  if (!API_TOKEN) return true;
  const auth = req.headers.authorization || '';
  const headerToken = req.headers['x-api-token'] || '';
  const queryToken = urlObj.searchParams.get('token') || '';
  if (auth === `Bearer ${API_TOKEN}` || headerToken === API_TOKEN || queryToken === API_TOKEN) {
    return true;
  }
  return false;
}

async function refreshAllQuotas(force = false) {
  const config = loadConfig();
  const cache = loadCache();
  const ttlMs = (Number(config.cacheTtlSeconds) || 300) * 1000;
  const now = Date.now();
  const cacheFresh = cache.updatedAt && now - new Date(cache.updatedAt).getTime() < ttlMs;

  const enabled = config.providers.filter((p) => p.enabled !== false);

  if (!force && cacheFresh && cache.items) {
    const allPresent = enabled.every((p) => cache.items[p.id]);
    if (allPresent) {
      return {
        updatedAt: cache.updatedAt,
        cached: true,
        items: enabled.map((p) => cache.items[p.id]),
      };
    }
  }

  const results = await Promise.all(enabled.map((p) => fetchProviderQuota(p)));
  const itemsMap = {};
  for (const item of results) {
    itemsMap[item.id] = item;
  }
  const updatedAt = new Date().toISOString();
  saveCache({ updatedAt, items: itemsMap });
  // Persist any auto-rolled manual reset windows
  saveConfig(config);

  return {
    updatedAt,
    cached: false,
    items: results,
  };
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  // Public web assets & health
  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, authRequired: Boolean(API_TOKEN), time: new Date().toISOString() });
    return;
  }
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    serveStaticFile(res, 'index.html');
    return;
  }
  if (req.method === 'GET' && (pathname === '/widget' || pathname === '/widget.html')) {
    serveStaticFile(res, 'widget.html');
    return;
  }
  if (req.method === 'GET' && pathname === '/embed.js') {
    serveStaticFile(res, 'embed.js');
    return;
  }
  if (req.method === 'GET' && pathname === '/demo-nas.html') {
    serveStaticFile(res, 'demo-nas.html');
    return;
  }

  // Protected API routes
  if (pathname.startsWith('/api/')) {
    if (!isAuthorized(req, urlObj)) {
      sendJson(res, 401, { error: 'Unauthorized: invalid or missing API_TOKEN' });
      return;
    }

    try {
      // GET /api/quota
      if (req.method === 'GET' && pathname === '/api/quota') {
        const force = urlObj.searchParams.get('refresh') === '1';
        const payload = await refreshAllQuotas(force);
        sendJson(res, 200, payload);
        return;
      }

      // POST /api/refresh
      if (req.method === 'POST' && pathname === '/api/refresh') {
        const payload = await refreshAllQuotas(true);
        sendJson(res, 200, payload);
        return;
      }

      // GET /api/providers
      if (req.method === 'GET' && pathname === '/api/providers') {
        const config = loadConfig();
        sendJson(res, 200, {
          cacheTtlSeconds: config.cacheTtlSeconds || 300,
          authRequired: Boolean(API_TOKEN),
          providers: config.providers.map(sanitizeProviderForClient),
        });
        return;
      }

      // POST /api/providers
      if (req.method === 'POST' && pathname === '/api/providers') {
        const body = await readJsonBody(req);
        const config = loadConfig();
        const id = body.id?.trim() || slugifyId(body.name || body.provider);
        if (config.providers.some((p) => p.id === id)) {
          sendJson(res, 409, { error: `Provider ID "${id}" already exists` });
          return;
        }
        const entry = {
          id,
          name: body.name?.trim() || 'New Model',
          provider: body.provider || 'manual',
          plan: body.plan?.trim() || '',
          accent: body.accent || '#6366f1',
          enabled: body.enabled !== false,
          demoMode: Boolean(body.demoMode),
          manual: {
            used: Number(body.manual?.used) || 0,
            limit: Number(body.manual?.limit) || 100,
            unit: body.manual?.unit || '%',
            resetCycle: body.manual?.resetCycle || 'monthly',
            resetAt: body.manual?.resetAt || null,
            secondaryLabel: body.manual?.secondaryLabel || '',
          },
          credentials: body.credentials || {},
          customMapping: body.customMapping || {},
        };
        config.providers.push(entry);
        saveConfig(config);
        saveCache({ updatedAt: null, items: {} });
        sendJson(res, 201, { provider: sanitizeProviderForClient(entry) });
        return;
      }

      // PUT /api/providers/:id
      const providerMatch = pathname.match(/^\/api\/providers\/([^/]+)$/);
      if (req.method === 'PUT' && providerMatch) {
        const id = decodeURIComponent(providerMatch[1]);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const idx = config.providers.findIndex((p) => p.id === id);
        if (idx === -1) {
          sendJson(res, 404, { error: 'Provider not found' });
          return;
        }
        const existing = config.providers[idx];
        const updated = {
          ...existing,
          name: body.name != null ? String(body.name).trim() : existing.name,
          provider: body.provider || existing.provider,
          plan: body.plan != null ? String(body.plan).trim() : existing.plan,
          accent: body.accent || existing.accent,
          enabled: body.enabled != null ? Boolean(body.enabled) : existing.enabled,
          demoMode: body.demoMode != null ? Boolean(body.demoMode) : existing.demoMode,
          manual: {
            ...(existing.manual || {}),
            ...(body.manual || {}),
          },
          credentials: mergeCredentials(existing.credentials, body.credentials),
          customMapping: {
            ...(existing.customMapping || {}),
            ...(body.customMapping || {}),
          },
        };
        config.providers[idx] = updated;
        saveConfig(config);
        saveCache({ updatedAt: null, items: {} });
        sendJson(res, 200, { provider: sanitizeProviderForClient(updated) });
        return;
      }

      // DELETE /api/providers/:id
      if (req.method === 'DELETE' && providerMatch) {
        const id = decodeURIComponent(providerMatch[1]);
        const config = loadConfig();
        const before = config.providers.length;
        config.providers = config.providers.filter((p) => p.id !== id);
        if (config.providers.length === before) {
          sendJson(res, 404, { error: 'Provider not found' });
          return;
        }
        saveConfig(config);
        saveCache({ updatedAt: null, items: {} });
        sendJson(res, 200, { deleted: id });
        return;
      }

      // POST /api/providers/:id/test
      const testMatch = pathname.match(/^\/api\/providers\/([^/]+)\/test$/);
      if (req.method === 'POST' && testMatch) {
        const id = decodeURIComponent(testMatch[1]);
        const config = loadConfig();
        const target = config.providers.find((p) => p.id === id);
        if (!target) {
          sendJson(res, 404, { error: 'Provider not found' });
          return;
        }
        const result = await fetchProviderQuota(target);
        sendJson(res, 200, { item: result });
        return;
      }

      // POST /api/push/:id  (Webhook / manual update for Antigravity or any model)
      const pushMatch = pathname.match(/^\/api\/push\/([^/]+)$/);
      if (req.method === 'POST' && pushMatch) {
        const id = decodeURIComponent(pushMatch[1]);
        const body = await readJsonBody(req);
        const config = loadConfig();
        const target = config.providers.find((p) => p.id === id);
        if (!target) {
          sendJson(res, 404, { error: 'Provider not found' });
          return;
        }
        target.demoMode = false;
        target.manual = target.manual || { used: 0, limit: 100, unit: '%' };

        if (body.limit != null) target.manual.limit = Number(body.limit);
        if (body.unit != null) target.manual.unit = String(body.unit);
        if (body.resetAt !== undefined) target.manual.resetAt = body.resetAt;
        if (body.secondaryLabel !== undefined) target.manual.secondaryLabel = String(body.secondaryLabel);

        if (body.increment != null) {
          target.manual.used = Math.max(0, (Number(target.manual.used) || 0) + Number(body.increment));
        } else if (body.used != null) {
          target.manual.used = Math.max(0, Number(body.used));
        } else if (body.remaining != null) {
          const lim = Number(target.manual.limit) || 100;
          target.manual.used = Math.max(0, lim - Number(body.remaining));
        } else if (body.remainingPercent != null) {
          const lim = Number(target.manual.limit) || 100;
          const pct = Math.max(0, Math.min(100, Number(body.remainingPercent)));
          target.manual.used = Math.round(((100 - pct) / 100) * lim * 100) / 100;
        }

        saveConfig(config);
        const item = await fetchProviderQuota(target);
        const cache = loadCache();
        cache.items = cache.items || {};
        cache.items[id] = item;
        cache.updatedAt = new Date().toISOString();
        saveCache(cache);
        sendJson(res, 200, { item });
        return;
      }

      sendJson(res, 404, { error: 'API route not found' });
      return;
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal Server Error' });
      return;
    }
  }

  sendJson(res, 404, { error: 'Not Found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[ai-quota-hub] listening on http://${HOST}:${PORT}`);
  if (API_TOKEN) {
    console.log('[ai-quota-hub] API_TOKEN authentication enabled');
  } else {
    console.log('[ai-quota-hub] API_TOKEN not set (open on LAN)');
  }
});

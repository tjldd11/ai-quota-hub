const FETCH_TIMEOUT_MS = 12000;

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const detail = json?.message || json?.error?.message || text.slice(0, 160) || res.statusText;
      throw new Error(`HTTP ${res.status}: ${detail}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function clampPercent(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

function getByPath(obj, pathStr) {
  if (!obj || !pathStr) return undefined;
  return String(pathStr)
    .split('.')
    .reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function computeNextCycleReset(cycle) {
  const now = Date.now();
  switch (cycle) {
    case '5h':
      return new Date(now + 5 * 3600 * 1000).toISOString();
    case 'daily': {
      const d = new Date();
      d.setHours(24, 0, 0, 0);
      return d.toISOString();
    }
    case 'weekly':
      return new Date(now + 7 * 24 * 3600 * 1000).toISOString();
    case 'monthly': {
      const d = new Date();
      d.setMonth(d.getMonth() + 1, 1);
      d.setHours(0, 0, 0, 0);
      return d.toISOString();
    }
    default:
      return null;
  }
}

function buildManualOrDemoItem(cfg, isDemo) {
  const m = cfg.manual || {};
  const limit = Number(m.limit) > 0 ? Number(m.limit) : 100;
  let used = Number(m.used) >= 0 ? Number(m.used) : 0;
  let resetAt = m.resetAt || null;

  // Auto-rollover if resetAt has passed for non-demo manual trackers
  if (!isDemo && resetAt && new Date(resetAt).getTime() <= Date.now() && m.resetCycle && m.resetCycle !== 'none') {
    used = 0;
    resetAt = computeNextCycleReset(m.resetCycle);
    m.used = 0;
    m.resetAt = resetAt;
  }

  const remaining = Math.max(0, Math.round((limit - used) * 100) / 100);
  const remainingPercent = clampPercent((remaining / limit) * 100);
  const unit = m.unit || '%';
  const summary =
    unit === '%'
      ? `剩余 ${remainingPercent}%`
      : `剩余 ${remaining} / ${limit} ${unit}`;

  return {
    id: cfg.id,
    name: cfg.name,
    provider: cfg.provider,
    plan: cfg.plan || '',
    accent: cfg.accent || '#6366f1',
    status: isDemo ? 'demo' : 'ok',
    remainingPercent,
    used,
    limit,
    remaining,
    unit,
    summary,
    secondaryLabel: m.secondaryLabel || (isDemo ? '演示数据（点击后台配置）' : ''),
    resetAt,
    updatedAt: new Date().toISOString(),
    error: null,
  };
}

async function fetchCopilot(cfg) {
  const token = cfg.credentials?.token?.trim();
  if (!token) throw new Error('未配置 GitHub Token');

  const authHeader = token.startsWith('Bearer ') || token.startsWith('token ')
    ? token
    : `token ${token}`;

  const data = await fetchJson('https://api.github.com/copilot_internal/user', {
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      'User-Agent': 'ai-quota-hub/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  const premium = data?.quota_snapshots?.premium_interactions;
  if (!premium) {
    return {
      id: cfg.id,
      name: cfg.name,
      provider: cfg.provider,
      plan: data?.copilot_plan || cfg.plan || 'Copilot',
      accent: cfg.accent || '#10b981',
      status: 'ok',
      remainingPercent: 100,
      used: 0,
      limit: 100,
      remaining: 100,
      unit: '%',
      summary: '无高级请求限制或未返回快照',
      secondaryLabel: data?.copilot_plan ? `方案: ${data.copilot_plan}` : '',
      resetAt: data?.quota_reset_date_utc || null,
      updatedAt: new Date().toISOString(),
      error: null,
    };
  }

  const entitlement = Number(premium.entitlement) || 0;
  const remaining = Number(premium.remaining) ?? Math.max(0, entitlement);
  const used = Math.max(0, entitlement - remaining);
  const remainingPercent =
    premium.percent_remaining != null
      ? clampPercent(premium.percent_remaining)
      : entitlement > 0
        ? clampPercent((remaining / entitlement) * 100)
        : 100;

  return {
    id: cfg.id,
    name: cfg.name,
    provider: cfg.provider,
    plan: data?.copilot_plan || cfg.plan || 'Pro',
    accent: cfg.accent || '#10b981',
    status: 'ok',
    remainingPercent,
    used,
    limit: entitlement,
    remaining,
    unit: '次',
    summary: entitlement > 0 ? `剩余 ${remaining} / ${entitlement} 次` : `剩余 ${remainingPercent}%`,
    secondaryLabel: 'Premium Requests',
    resetAt: data?.quota_reset_date_utc || null,
    updatedAt: new Date().toISOString(),
    error: null,
  };
}

async function fetchCursor(cfg) {
  let cookie = cfg.credentials?.cookie?.trim();
  if (!cookie) throw new Error('未配置 WorkosCursorSessionToken');

  // Allow user to paste either raw cookie value or full "WorkosCursorSessionToken=..."
  if (cookie.startsWith('WorkosCursorSessionToken=')) {
    cookie = cookie.slice('WorkosCursorSessionToken='.length);
  }

  let userId = cfg.credentials?.userId?.trim();
  if (!userId) {
    const decoded = decodeURIComponent(cookie);
    const sepIdx = decoded.indexOf('::');
    if (sepIdx > 0) {
      userId = decoded.slice(0, sepIdx);
    }
  }
  if (!userId) {
    throw new Error('无法从 Cookie 提取 User ID，请手动填写 User ID');
  }

  const data = await fetchJson(
    `https://www.cursor.com/api/usage?user=${encodeURIComponent(userId)}`,
    {
      headers: {
        Cookie: `WorkosCursorSessionToken=${cookie}`,
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; ai-quota-hub/1.0)',
      },
    },
  );

  const primary = data?.['gpt-4'] || Object.values(data || {}).find((v) => v && typeof v === 'object' && 'numRequests' in v);
  if (!primary) {
    throw new Error('Cursor 接口未返回用量字段');
  }

  const used = Number(primary.numRequests) || 0;
  const limit = Number(primary.maxRequestUsage) || 500;
  const remaining = Math.max(0, limit - used);
  const remainingPercent = limit > 0 ? clampPercent((remaining / limit) * 100) : 0;

  let resetAt = null;
  if (data?.startOfMonth) {
    const start = new Date(data.startOfMonth);
    if (!Number.isNaN(start.getTime())) {
      start.setMonth(start.getMonth() + 1);
      resetAt = start.toISOString();
    }
  }

  return {
    id: cfg.id,
    name: cfg.name,
    provider: cfg.provider,
    plan: cfg.plan || 'Pro',
    accent: cfg.accent || '#0ea5e9',
    status: 'ok',
    remainingPercent,
    used,
    limit,
    remaining,
    unit: '次',
    summary: `剩余 ${remaining} / ${limit} 次`,
    secondaryLabel: 'Fast Requests',
    resetAt,
    updatedAt: new Date().toISOString(),
    error: null,
  };
}

async function fetchClaude(cfg) {
  const token = cfg.credentials?.token?.trim();
  if (!token) throw new Error('未配置 Claude OAuth Token');

  const authHeader = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  const data = await fetchJson('https://api.anthropic.com/api/oauth/usage', {
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      'anthropic-beta': 'oauth-2025-04-20',
      'User-Agent': 'ai-quota-hub/1.0',
    },
  });

  const fiveHour = data?.five_hour || {};
  const sevenDay = data?.seven_day || {};
  const usedPct = clampPercent(fiveHour.utilization ?? sevenDay.utilization ?? 0);
  const remainingPercent = clampPercent(100 - usedPct);
  const sevenDayRem =
    sevenDay.utilization != null ? clampPercent(100 - Number(sevenDay.utilization)) : null;

  return {
    id: cfg.id,
    name: cfg.name,
    provider: cfg.provider,
    plan: cfg.plan || 'Max',
    accent: cfg.accent || '#d97706',
    status: 'ok',
    remainingPercent,
    used: usedPct,
    limit: 100,
    remaining: remainingPercent,
    unit: '%',
    summary: `5小时窗口剩余 ${remainingPercent}%`,
    secondaryLabel: sevenDayRem != null ? `7天窗口剩余 ${sevenDayRem}%` : '',
    resetAt: fiveHour.resets_at || sevenDay.resets_at || null,
    updatedAt: new Date().toISOString(),
    error: null,
  };
}

async function fetchCodex(cfg) {
  const token = cfg.credentials?.token?.trim();
  if (!token) throw new Error('未配置 ChatGPT / Codex Access Token');

  const authHeader = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  const data = await fetchJson('https://chatgpt.com/backend-api/wham/usage', {
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      'User-Agent': 'ai-quota-hub/1.0',
    },
  });

  const primary = data?.rate_limit?.primary_window || {};
  const secondary = data?.rate_limit?.secondary_window || {};
  const usedPct = clampPercent(primary.used_percent ?? 0);
  const remainingPercent = clampPercent(100 - usedPct);
  const secRem =
    secondary.used_percent != null ? clampPercent(100 - Number(secondary.used_percent)) : null;
  const resetAt = primary.reset_at ? new Date(primary.reset_at * 1000).toISOString() : null;

  return {
    id: cfg.id,
    name: cfg.name,
    provider: cfg.provider,
    plan: data?.plan_type || cfg.plan || 'Plus',
    accent: cfg.accent || '#14b8a6',
    status: 'ok',
    remainingPercent,
    used: usedPct,
    limit: 100,
    remaining: remainingPercent,
    unit: '%',
    summary: `当前窗口剩余 ${remainingPercent}%`,
    secondaryLabel: secRem != null ? `长周期剩余 ${secRem}%` : '',
    resetAt,
    updatedAt: new Date().toISOString(),
    error: null,
  };
}

async function fetchCustomJson(cfg) {
  const url = cfg.credentials?.url?.trim();
  if (!url) throw new Error('未配置自定义 API URL');

  const headers = { Accept: 'application/json', 'User-Agent': 'ai-quota-hub/1.0' };
  if (cfg.credentials?.authHeader?.trim()) {
    headers.Authorization = cfg.credentials.authHeader.trim();
  }

  const data = await fetchJson(url, { headers });
  const map = cfg.customMapping || {};
  const usedVal = map.usedPath ? Number(getByPath(data, map.usedPath)) : null;
  const limitVal = map.limitPath ? Number(getByPath(data, map.limitPath)) : null;
  const remVal = map.remainingPath ? Number(getByPath(data, map.remainingPath)) : null;
  const pctVal = map.percentPath ? Number(getByPath(data, map.percentPath)) : null;
  const resetAt = map.resetAtPath ? getByPath(data, map.resetAtPath) || null : null;

  let limit = Number.isFinite(limitVal) && limitVal > 0 ? limitVal : 100;
  let remaining = Number.isFinite(remVal) ? remVal : null;
  let used = Number.isFinite(usedVal) ? usedVal : null;

  if (remaining == null && used != null) remaining = Math.max(0, limit - used);
  if (used == null && remaining != null) used = Math.max(0, limit - remaining);

  const remainingPercent = Number.isFinite(pctVal)
    ? clampPercent(pctVal)
    : remaining != null && limit > 0
      ? clampPercent((remaining / limit) * 100)
      : 0;

  const unit = cfg.manual?.unit || '次';
  return {
    id: cfg.id,
    name: cfg.name,
    provider: cfg.provider,
    plan: cfg.plan || 'Custom',
    accent: cfg.accent || '#8b5cf6',
    status: 'ok',
    remainingPercent,
    used: used ?? 0,
    limit,
    remaining: remaining ?? 0,
    unit,
    summary: unit === '%' ? `剩余 ${remainingPercent}%` : `剩余 ${remaining ?? 0} / ${limit} ${unit}`,
    secondaryLabel: cfg.manual?.secondaryLabel || '',
    resetAt,
    updatedAt: new Date().toISOString(),
    error: null,
  };
}

export async function fetchProviderQuota(cfg) {
  if (cfg.demoMode) {
    return buildManualOrDemoItem(cfg, true);
  }
  if (cfg.provider === 'antigravity' || cfg.provider === 'manual') {
    return buildManualOrDemoItem(cfg, false);
  }

  try {
    switch (cfg.provider) {
      case 'copilot':
        return await fetchCopilot(cfg);
      case 'cursor':
        return await fetchCursor(cfg);
      case 'claude':
        return await fetchClaude(cfg);
      case 'codex':
        return await fetchCodex(cfg);
      case 'custom_json':
        return await fetchCustomJson(cfg);
      default:
        return buildManualOrDemoItem(cfg, false);
    }
  } catch (err) {
    return {
      id: cfg.id,
      name: cfg.name,
      provider: cfg.provider,
      plan: cfg.plan || '',
      accent: cfg.accent || '#ef4444',
      status: 'error',
      remainingPercent: 0,
      used: 0,
      limit: 100,
      remaining: 0,
      unit: '%',
      summary: '同步失败',
      secondaryLabel: err?.message || '请求出错',
      resetAt: null,
      updatedAt: new Date().toISOString(),
      error: err?.message || String(err),
    };
  }
}

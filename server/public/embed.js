/**
 * <ai-quota-widget> Web Component for self-hosted NAS HTML homepages.
 * Usage:
 *   <script src="http://NAS_IP:8787/embed.js" defer></script>
 *   <ai-quota-widget src="http://NAS_IP:8787" theme="auto" cols="2" refresh="60"></ai-quota-widget>
 */
(() => {
  if (customElements.get('ai-quota-widget')) return;

  const STYLE = `
    :host {
      display: block;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
      color-scheme: light dark;
      --aq-card-light: rgba(255, 255, 255, 0.9);
      --aq-card-dark: rgba(30, 41, 59, 0.85);
      --aq-border-light: rgba(15, 23, 42, 0.08);
      --aq-border-dark: rgba(148, 163, 184, 0.18);
      --aq-text-light: #0f172a;
      --aq-text-dark: #f8fafc;
      --aq-muted-light: #64748b;
      --aq-muted-dark: #94a3b8;
      --aq-track-light: rgba(15, 23, 42, 0.08);
      --aq-track-dark: rgba(148, 163, 184, 0.16);
      --aq-card: var(--aq-card-light);
      --aq-border: var(--aq-border-light);
      --aq-text: var(--aq-text-light);
      --aq-muted: var(--aq-muted-light);
      --aq-track: var(--aq-track-light);
      --aq-cols: 2;
    }
    :host([hidden]) { display: none; }
    @media (prefers-color-scheme: dark) {
      :host {
        --aq-card: var(--aq-card-dark);
        --aq-border: var(--aq-border-dark);
        --aq-text: var(--aq-text-dark);
        --aq-muted: var(--aq-muted-dark);
        --aq-track: var(--aq-track-dark);
      }
    }
    @supports (color: light-dark(white, black)) {
      :host {
        --aq-card: light-dark(var(--aq-card-light), var(--aq-card-dark));
        --aq-border: light-dark(var(--aq-border-light), var(--aq-border-dark));
        --aq-text: light-dark(var(--aq-text-light), var(--aq-text-dark));
        --aq-muted: light-dark(var(--aq-muted-light), var(--aq-muted-dark));
        --aq-track: light-dark(var(--aq-track-light), var(--aq-track-dark));
      }
    }
    :host([theme="dark"]) { color-scheme: dark; }
    :host([theme="light"]) { color-scheme: light; }

    .wrap { color: var(--aq-text); }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
      gap: 8px;
    }
    .title {
      font-size: 13px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10b981;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 11px;
      color: var(--aq-muted);
    }
    button.btn {
      border: 1px solid var(--aq-border);
      background: var(--aq-card);
      color: var(--aq-text);
      border-radius: 8px;
      padding: 3px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(var(--aq-cols), minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 460px) {
      .grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--aq-card);
      border: 1px solid var(--aq-border);
      border-radius: 14px;
      padding: 12px;
      backdrop-filter: blur(12px);
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .name-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .swatch {
      width: 8px;
      height: 8px;
      border-radius: 99px;
      flex-shrink: 0;
    }
    .name {
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .plan {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--aq-track);
      color: var(--aq-muted);
    }
    .pct {
      font-size: 15px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .track {
      height: 6px;
      border-radius: 999px;
      background: var(--aq-track);
      overflow: hidden;
    }
    .fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.35s ease;
    }
    .sub {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
      color: var(--aq-muted);
    }
    .sub span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .empty {
      font-size: 12px;
      color: var(--aq-muted);
      padding: 16px;
      text-align: center;
      border-radius: 12px;
      border: 1px solid var(--aq-border);
      background: var(--aq-card);
    }
  `;

  function pctColor(pct, status) {
    if (status === 'error') return '#ef4444';
    if (pct >= 50) return '#10b981';
    if (pct >= 20) return '#f59e0b';
    return '#ef4444';
  }

  function formatReset(iso) {
    if (!iso) return '';
    const diff = new Date(iso).getTime() - Date.now();
    if (Number.isNaN(diff) || diff <= 0) return '即将重置';
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}分钟后重置`;
    const hours = Math.floor(mins / 60);
    if (hours < 48) return `${hours}小时后重置`;
    return `${Math.floor(hours / 24)}天后重置`;
  }

  class AiQuotaWidget extends HTMLElement {
    static observedAttributes = ['src', 'token', 'cols', 'refresh', 'title'];
    #timer = null;
    #initialized = false;
    #grid = null;
    #updated = null;
    #titleEl = null;
    #refreshBtn = null;

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
    }

    get src() { return (this.getAttribute('src') || location.origin).replace(/\/+$/, ''); }
    set src(v) { v ? this.setAttribute('src', v) : this.removeAttribute('src'); }

    get token() { return this.getAttribute('token') || ''; }
    set token(v) { v ? this.setAttribute('token', v) : this.removeAttribute('token'); }

    get cols() { return Math.max(1, Math.min(4, Number(this.getAttribute('cols')) || 2)); }
    set cols(v) { this.setAttribute('cols', String(v)); }

    get refresh() { return Math.max(15, Number(this.getAttribute('refresh')) || 60); }
    set refresh(v) { this.setAttribute('refresh', String(v)); }

    connectedCallback() {
      if (!this.#initialized) {
        this.#initialized = true;
        this.shadowRoot.innerHTML = `
          <style>${STYLE}</style>
          <div class="wrap">
            <div class="head">
              <div class="title"><span class="dot"></span><span class="title-text">AI 模型额度</span></div>
              <div class="meta">
                <span class="updated">加载中...</span>
                <button type="button" class="btn" aria-label="刷新额度">刷新</button>
              </div>
            </div>
            <div class="grid"></div>
          </div>
        `;
        this.#grid = this.shadowRoot.querySelector('.grid');
        this.#updated = this.shadowRoot.querySelector('.updated');
        this.#titleEl = this.shadowRoot.querySelector('.title-text');
        this.#refreshBtn = this.shadowRoot.querySelector('.btn');
        this.#refreshBtn.addEventListener('click', () => this.load(true));
      }
      this.#syncLayout();
      this.load(false);
      this.#restartTimer();
    }

    disconnectedCallback() {
      if (this.#timer) {
        clearInterval(this.#timer);
        this.#timer = null;
      }
    }

    attributeChangedCallback(name, oldVal, newVal) {
      if (oldVal === newVal || !this.#initialized) return;
      if (name === 'cols' || name === 'title') {
        this.#syncLayout();
      } else if (name === 'refresh') {
        this.#restartTimer();
      } else if (name === 'src' || name === 'token') {
        this.load(false);
      }
    }

    #syncLayout() {
      this.style.setProperty('--aq-cols', String(this.cols));
      if (this.#titleEl) {
        this.#titleEl.textContent = this.getAttribute('title') || 'AI 模型额度';
      }
    }

    #restartTimer() {
      if (this.#timer) clearInterval(this.#timer);
      this.#timer = setInterval(() => this.load(false), this.refresh * 1000);
    }

    async load(force = false) {
      if (!this.#grid) return;
      try {
        this.#refreshBtn.disabled = true;
        const url = new URL(`${this.src}/api/quota`);
        if (force) url.searchParams.set('refresh', '1');
        if (this.token) url.searchParams.set('token', this.token);

        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const items = data.items || [];

        const d = data.updatedAt ? new Date(data.updatedAt) : new Date();
        this.#updated.textContent = `更新 ${d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;

        this.#grid.replaceChildren();
        if (items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = '暂无已启用的模型';
          this.#grid.append(empty);
          return;
        }

        for (const item of items) {
          const color = pctColor(item.remainingPercent, item.status);
          const card = document.createElement('div');
          card.className = 'card';

          const row = document.createElement('div');
          row.className = 'row';

          const nameWrap = document.createElement('div');
          nameWrap.className = 'name-wrap';

          const swatch = document.createElement('span');
          swatch.className = 'swatch';
          swatch.style.background = item.accent || color;

          const name = document.createElement('span');
          name.className = 'name';
          name.textContent = item.name;
          nameWrap.append(swatch, name);

          if (item.plan) {
            const plan = document.createElement('span');
            plan.className = 'plan';
            plan.textContent = item.plan;
            nameWrap.append(plan);
          }

          const pct = document.createElement('span');
          pct.className = 'pct';
          pct.style.color = color;
          pct.textContent = item.status === 'error' ? 'ERR' : `${item.remainingPercent}%`;

          row.append(nameWrap, pct);

          const track = document.createElement('div');
          track.className = 'track';
          const fill = document.createElement('div');
          fill.className = 'fill';
          fill.style.width = `${item.status === 'error' ? 100 : item.remainingPercent}%`;
          fill.style.background = color;
          track.append(fill);

          const sub = document.createElement('div');
          sub.className = 'sub';
          const left = document.createElement('span');
          left.textContent = item.summary || item.secondaryLabel || '';
          const right = document.createElement('span');
          right.textContent = formatReset(item.resetAt) || item.secondaryLabel || '';
          sub.append(left, right);

          card.append(row, track, sub);
          this.#grid.append(card);
        }
      } catch (err) {
        this.#updated.textContent = '连接失败';
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = `加载失败：${err.message}`;
        this.#grid.replaceChildren(empty);
      } finally {
        this.#refreshBtn.disabled = false;
      }
    }
  }

  customElements.define('ai-quota-widget', AiQuotaWidget);
})();

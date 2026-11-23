'use strict';
// Armazenamento local em JSON com escrita atômica (sem dependências nativas,
// para que o .exe funcione em qualquer Windows sem compilação).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_SETTINGS = {
  store: {
    name: 'Meu Supermercado',
    address: '',
    contact: '',
    defaultValidityDays: 3,
  },
  agent: {
    intervalMinutes: 30,
    autoCaption: true,
    dispatchOnApprove: true,
    openAtLogin: false,
  },
  compreSemFila: {
    urls: [],
    waitSeconds: 6,
    maxItems: 200,
    selectors: { card: '', name: '', price: '', oldPrice: '', image: '' },
  },
  ai: {
    apiKey: '',
    model: 'claude-opus-5-5',
    tone: 'animado, popular e direto',
    useForParsing: true,
  },
  whatsapp: {
    mode: 'assistido', // 'cloud' | 'assistido' | 'desligado'
    apiVersion: 'v23.0',
    phoneNumberId: '',
    accessToken: '',
    recipientType: 'group', // 'group' | 'individual'
    to: '',
    sendImage: true,
    assistTarget: 'desktop', // 'desktop' | 'web'
  },
  vr: {
    mode: 'exportacao', // 'api' | 'exportacao' | 'desligado'
    api: {
      url: '',
      method: 'POST',
      headers: '{"Content-Type": "application/json"}',
      bodyTemplate:
        '{"codigo": "{{code}}", "descricao": "{{name}}", "precoOferta": {{price}}, "precoNormal": {{oldPrice}}, "dataInicio": "{{startDate}}", "dataFim": "{{validUntil}}"}',
    },
    export: {
      folder: '',
      delimiter: ';',
    },
  },
};

const SECRET_FIELDS = [
  ['ai', 'apiKey'],
  ['whatsapp', 'accessToken'],
];
const MASK = '••••••••';

function deepMerge(base, extra) {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    if (extra && typeof extra === 'object') {
      for (const k of Object.keys(extra)) {
        out[k] = k in base ? deepMerge(base[k], extra[k]) : extra[k];
      }
    }
    return out;
  }
  return extra === undefined ? base : extra;
}

class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'db.json');
    this.mediaDir = path.join(dataDir, 'media');
    fs.mkdirSync(this.mediaDir, { recursive: true });
    this.data = this._load();
    this.listeners = new Set();
    this._saveTimer = null;
  }

  _load() {
    let raw = null;
    for (const f of [this.file, this.file + '.bak']) {
      try {
        raw = JSON.parse(fs.readFileSync(f, 'utf8'));
        break;
      } catch (_) {
        /* tenta o próximo */
      }
    }
    raw = raw || {};
    return {
      settings: deepMerge(DEFAULT_SETTINGS, raw.settings || {}),
      offers: raw.offers || [],
      history: raw.history || [],
      agent: { active: false, lastRun: null, nextRun: null, running: false, ...(raw.agent || {}), running: false },
    };
  }

  saveNow() {
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
    if (fs.existsSync(this.file)) {
      try {
        fs.copyFileSync(this.file, this.file + '.bak');
      } catch (_) {}
    }
    fs.renameSync(tmp, this.file);
  }

  save() {
    if (!this._saveTimer) this._saveTimer = setTimeout(() => this.saveNow(), 300);
    for (const l of this.listeners) l();
  }

  // ---------- configurações ----------
  get settings() {
    return this.data.settings;
  }

  publicSettings() {
    const s = JSON.parse(JSON.stringify(this.data.settings));
    for (const [a, b] of SECRET_FIELDS) if (s[a][b]) s[a][b] = MASK;
    return s;
  }

  updateSettings(patch) {
    const p = JSON.parse(JSON.stringify(patch || {}));
    for (const [a, b] of SECRET_FIELDS) {
      if (p[a] && p[a][b] === MASK) delete p[a][b];
    }
    this.data.settings = deepMerge(this.data.settings, p);
    this.save();
    return this.publicSettings();
  }

  // ---------- ofertas ----------
  static fingerprint(o) {
    const norm = String(o.name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    return crypto.createHash('sha1').update(`${norm}|${Number(o.price || 0).toFixed(2)}`).digest('hex').slice(0, 16);
  }

  addOffer(input) {
    const fp = Store.fingerprint(input);
    const dup = this.data.offers.find(
      (o) => o.fingerprint === fp && !['rejeitada', 'arquivada'].includes(o.status)
    );
    if (dup) return { offer: dup, duplicate: true };
    const now = new Date().toISOString();
    const offer = {
      id: crypto.randomUUID(),
      source: input.source || 'manual',
      sourceUrl: input.sourceUrl || '',
      name: String(input.name || '').trim(),
      code: input.code || '',
      price: Number(input.price) || 0,
      oldPrice: input.oldPrice ? Number(input.oldPrice) : null,
      unit: input.unit || '',
      promoInfo: input.promoInfo || '',
      validUntil: input.validUntil || '',
      image: input.image || '',
      imageRemote: input.imageRemote || '',
      art: '',
      caption: input.caption || '',
      captionSource: input.caption ? 'manual' : '',
      status: 'pendente',
      channels: {},
      fingerprint: fp,
      createdAt: now,
      updatedAt: now,
    };
    this.data.offers.unshift(offer);
    this.save();
    return { offer, duplicate: false };
  }

  getOffer(id) {
    return this.data.offers.find((o) => o.id === id);
  }

  updateOffer(id, patch) {
    const o = this.getOffer(id);
    if (!o) return null;
    const allowed = ['name', 'code', 'price', 'oldPrice', 'unit', 'promoInfo', 'validUntil', 'image', 'art', 'caption', 'captionSource', 'status', 'imageRemote'];
    for (const k of allowed) if (k in patch) o[k] = patch[k];
    if ('price' in patch) o.price = Number(patch.price) || 0;
    if ('oldPrice' in patch) o.oldPrice = patch.oldPrice ? Number(patch.oldPrice) : null;
    if ('name' in patch || 'price' in patch) o.fingerprint = Store.fingerprint(o);
    o.updatedAt = new Date().toISOString();
    this.save();
    return o;
  }

  setChannel(id, channel, status, detail = '') {
    const o = this.getOffer(id);
    if (!o) return;
    o.channels[channel] = { status, detail: String(detail).slice(0, 500), at: new Date().toISOString() };
    o.updatedAt = new Date().toISOString();
    this.save();
  }

  deleteOffer(id) {
    const i = this.data.offers.findIndex((o) => o.id === id);
    if (i >= 0) this.data.offers.splice(i, 1);
    this.save();
  }

  // ---------- histórico ----------
  log(type, message, extra = {}) {
    const entry = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      type, // captura | importacao | legenda | aprovacao | whatsapp | vr | agente | erro
      level: extra.level || 'info', // info | sucesso | aviso | erro
      message,
      offerId: extra.offerId || null,
    };
    this.data.history.unshift(entry);
    if (this.data.history.length > 5000) this.data.history.length = 5000;
    this.save();
    return entry;
  }

  // ---------- estado do agente ----------
  setAgent(patch) {
    Object.assign(this.data.agent, patch);
    this.save();
  }
}

module.exports = { Store, DEFAULT_SETTINGS, MASK };

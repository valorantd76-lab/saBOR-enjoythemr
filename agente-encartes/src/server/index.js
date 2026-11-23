'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { Store } = require('./store');
const { Agent } = require('./agent');
const { parseEncarteText } = require('./parser');
const { downloadImage } = require('./capture');
const ai = require('./ai');
const whatsapp = require('./whatsapp');
const vr = require('./vr');

function createServer({ dataDir, loader, token, port = 0, onOpenPath }) {
  const store = new Store(dataDir);
  const agent = new Agent(store, { loader });
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  // Só aceita chamadas do próprio app (token gerado a cada abertura).
  app.use('/api', (req, res, next) => {
    if (token && req.get('x-agent-token') !== token && req.query.t !== token) return res.status(401).json({ error: 'não autorizado' });
    next();
  });

  const wrap = (fn) => (req, res) =>
    Promise.resolve(fn(req, res)).catch((e) => res.status(400).json({ error: e.message || String(e) }));

  app.use('/media', express.static(store.mediaDir, { maxAge: '1d' }));
  app.use('/', express.static(path.join(__dirname, '..', 'ui')));

  // ---------- estado / dashboard ----------
  app.get('/api/state', (req, res) => {
    const offers = store.data.offers;
    const count = (st) => offers.filter((o) => o.status === st).length;
    const today = new Date().toISOString().slice(0, 10);
    const hToday = store.data.history.filter((h) => h.at.startsWith(today));
    res.json({
      agent: { ...store.data.agent, busy: agent.busy },
      counts: {
        pendente: count('pendente'),
        aprovada: count('aprovada'),
        publicada: count('publicada'),
        rejeitada: count('rejeitada'),
        total: offers.length,
        aguardandoWhatsapp: offers.filter((o) => o.channels.whatsapp && o.channels.whatsapp.status === 'aguardando_manual').length,
        erros: offers.filter((o) => Object.values(o.channels).some((c) => c.status === 'erro')).length,
      },
      today: {
        capturas: hToday.filter((h) => h.type === 'captura' || h.type === 'importacao').length,
        whatsapp: hToday.filter((h) => h.type === 'whatsapp' && h.level === 'sucesso').length,
        vr: hToday.filter((h) => h.type === 'vr').length,
        erros: hToday.filter((h) => h.level === 'erro').length,
      },
      integrations: {
        compreSemFila: { urls: store.settings.compreSemFila.urls.length, browser: !!loader },
        ai: { configured: !!store.settings.ai.apiKey, model: store.settings.ai.model },
        whatsapp: { mode: store.settings.whatsapp.mode, configured: !!(store.settings.whatsapp.accessToken && store.settings.whatsapp.phoneNumberId && store.settings.whatsapp.to) },
        vr: { mode: store.settings.vr.mode, configured: store.settings.vr.mode !== 'api' || !!store.settings.vr.api.url, folder: vr.exportFolder(store.settings, dataDir) },
      },
      recent: store.data.history.slice(0, 12),
      storeName: store.settings.store.name,
    });
  });

  // ---------- agente ----------
  app.post('/api/agent/toggle', (req, res) => {
    const active = typeof req.body.active === 'boolean' ? req.body.active : !store.data.agent.active;
    agent.setActive(active);
    res.json({ active });
  });
  app.post('/api/agent/run', wrap(async (req, res) => {
    if (agent.busy) return res.json({ skipped: true });
    agent.cycle().catch(() => {});
    res.json({ started: true });
  }));

  // ---------- ofertas ----------
  app.get('/api/offers', (req, res) => {
    let list = store.data.offers;
    if (req.query.status) list = list.filter((o) => req.query.status.split(',').includes(o.status));
    if (req.query.q) {
      const q = req.query.q.toLowerCase();
      list = list.filter((o) => o.name.toLowerCase().includes(q));
    }
    res.json(list.slice(0, Number(req.query.limit) || 500));
  });

  app.post('/api/offers', wrap(async (req, res) => {
    const b = req.body;
    if (!b.name || !(Number(b.price) > 0)) throw new Error('Informe nome e preço.');
    const r = store.addOffer({ ...b, source: b.source || 'manual' });
    if (r.duplicate) return res.json({ ...r });
    if (b.imageUrl) {
      try {
        store.updateOffer(r.offer.id, { image: await downloadImage(b.imageUrl, store.mediaDir), imageRemote: b.imageUrl });
      } catch (e) {
        store.log('importacao', `Imagem não baixada para "${r.offer.name}": ${e.message}`, { level: 'aviso', offerId: r.offer.id });
      }
    }
    store.log('importacao', `Oferta cadastrada manualmente: ${r.offer.name}`, { offerId: r.offer.id });
    if (store.settings.agent.autoCaption && !r.offer.caption) agent.caption([r.offer]).catch(() => {});
    res.json(r);
  }));

  app.put('/api/offers/:id', (req, res) => {
    const o = store.updateOffer(req.params.id, req.body);
    if (!o) return res.status(404).json({ error: 'não encontrada' });
    if ('caption' in req.body) store.updateOffer(o.id, { captionSource: 'manual' });
    res.json(o);
  });

  app.delete('/api/offers/:id', (req, res) => {
    store.deleteOffer(req.params.id);
    res.json({ ok: true });
  });

  function saveDataUrl(dataUrl, prefix) {
    const m = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/.exec(dataUrl || '');
    if (!m) throw new Error('Imagem inválida.');
    const name = `${prefix}-${crypto.randomUUID().slice(0, 8)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(store.mediaDir, name), Buffer.from(m[2], 'base64'));
    return name;
  }

  app.post('/api/offers/:id/art', wrap(async (req, res) => {
    const o = store.getOffer(req.params.id);
    if (!o) return res.status(404).json({ error: 'não encontrada' });
    res.json(store.updateOffer(o.id, { art: saveDataUrl(req.body.dataUrl, 'arte') }));
  }));

  app.post('/api/offers/:id/image', wrap(async (req, res) => {
    const o = store.getOffer(req.params.id);
    if (!o) return res.status(404).json({ error: 'não encontrada' });
    const image = req.body.dataUrl ? saveDataUrl(req.body.dataUrl, 'foto') : await downloadImage(req.body.url, store.mediaDir);
    res.json(store.updateOffer(o.id, { image, art: '' }));
  }));

  app.post('/api/offers/:id/approve', (req, res) => {
    const o = agent.approve(req.params.id);
    if (!o) return res.status(404).json({ error: 'não encontrada' });
    res.json(o);
  });
  app.post('/api/offers/:id/reject', (req, res) => res.json(agent.reject(req.params.id)));
  app.post('/api/offers/:id/dispatch', wrap(async (req, res) => res.json(await agent.retry(req.params.id))));
  app.post('/api/offers/:id/whatsapp-sent', (req, res) => res.json(agent.markWhatsAppSent(req.params.id)));
  app.post('/api/offers/:id/caption', wrap(async (req, res) => {
    const o = store.getOffer(req.params.id);
    if (!o) return res.status(404).json({ error: 'não encontrada' });
    await agent.caption([o]);
    res.json(store.getOffer(o.id));
  }));
  app.post('/api/offers/bulk', wrap(async (req, res) => {
    const { ids = [], action } = req.body;
    for (const id of ids) {
      if (action === 'approve') agent.approve(id);
      else if (action === 'reject') agent.reject(id);
      else if (action === 'delete') store.deleteOffer(id);
    }
    if (action === 'caption') await agent.caption(ids.map((id) => store.getOffer(id)).filter(Boolean));
    res.json({ ok: true });
  }));

  // ---------- leitura de encartes ----------
  app.post('/api/parse', wrap(async (req, res) => {
    const text = String(req.body.text || '');
    if (!text.trim()) throw new Error('Cole o texto do encarte.');
    const local = parseEncarteText(text);
    let items = local.items;
    let engine = 'local';
    let warning = '';
    if (req.body.useAI && store.settings.ai.apiKey) {
      try {
        items = await ai.parseWithAI(text, store.settings);
        engine = 'ia';
      } catch (e) {
        warning = `IA indisponível (${e.message}); usada leitura local.`;
      }
    }
    res.json({ items, skipped: engine === 'local' ? local.skipped : [], engine, warning });
  }));

  app.post('/api/import', wrap(async (req, res) => {
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    const created = [];
    let dups = 0;
    for (const it of items) {
      if (!it.name || !(Number(it.price) > 0)) continue;
      const r = store.addOffer({ ...it, source: 'encarte', validUntil: it.validUntil || agent.defaultValidity() });
      if (r.duplicate) dups++;
      else created.push(r.offer);
    }
    store.log('importacao', `Encarte importado: ${created.length} oferta(s) nova(s)${dups ? `, ${dups} repetida(s) ignorada(s)` : ''}`, { level: 'sucesso' });
    if (store.settings.agent.autoCaption && created.length) agent.caption(created).catch(() => {});
    res.json({ created: created.length, duplicates: dups });
  }));

  // ---------- captura manual ----------
  app.post('/api/capture', wrap(async (req, res) => {
    const url = String(req.body.url || '').trim();
    if (!/^https?:\/\//i.test(url)) throw new Error('Informe uma URL começando com http(s)://');
    const r = await agent.capture(url);
    if (store.settings.agent.autoCaption) await agent.captionMissing();
    res.json(r);
  }));

  // ---------- histórico ----------
  app.get('/api/history', (req, res) => {
    let h = store.data.history;
    if (req.query.type) h = h.filter((x) => x.type === req.query.type);
    if (req.query.level) h = h.filter((x) => x.level === req.query.level);
    res.json(h.slice(0, Number(req.query.limit) || 500));
  });

  // ---------- configurações ----------
  app.get('/api/settings', (req, res) => res.json(store.publicSettings()));
  app.put('/api/settings', (req, res) => {
    const s = store.updateSettings(req.body);
    store.log('agente', 'Configurações atualizadas');
    res.json(s);
  });

  app.post('/api/test/:what', wrap(async (req, res) => {
    const w = req.params.what;
    if (w === 'ai') {
      await ai.testAI(store.settings);
      return res.json({ ok: true, message: `Claude respondeu (${store.settings.ai.model}).` });
    }
    if (w === 'whatsapp') {
      const r = await whatsapp.testCloud(store.settings);
      return res.json({ ok: true, message: `Conectado ao número ${r.display_phone_number || ''} ${r.verified_name || ''}`.trim() });
    }
    if (w === 'vr') {
      const sample = { id: 'teste', name: 'PRODUTO TESTE', price: 1.99, oldPrice: 2.49, code: '0000000000000', unit: 'un', promoInfo: '', validUntil: '' };
      if (store.settings.vr.mode === 'api') return res.json({ ok: true, message: await vr.sendApi(store.settings, sample) });
      return res.json({ ok: true, message: `Planilhas serão gravadas em ${vr.exportFolder(store.settings, dataDir)}` });
    }
    throw new Error('teste desconhecido');
  }));

  app.post('/api/open-folder', (req, res) => {
    const target = req.body.which === 'vr' ? vr.exportFolder(store.settings, dataDir) : dataDir;
    fs.mkdirSync(target, { recursive: true });
    if (onOpenPath) onOpenPath(target);
    res.json({ path: target });
  });

  return new Promise((resolve) => {
    const server = app.listen(port, '127.0.0.1', () => {
      agent.start();
      resolve({ server, port: server.address().port, store, agent });
    });
  });
}

module.exports = { createServer };

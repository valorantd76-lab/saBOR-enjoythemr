'use strict';
// O agente: roda em ciclo contínuo (captura -> legendas -> fila de aprovação)
// e despacha as ofertas aprovadas para WhatsApp e VR. Toda ação vira histórico.
const path = require('path');
const { captureUrl, downloadImage } = require('./capture');
const ai = require('./ai');
const whatsapp = require('./whatsapp');
const vr = require('./vr');

class Agent {
  constructor(store, opts = {}) {
    this.store = store;
    this.loader = opts.loader || null; // navegador embutido (Electron)
    this.timer = null;
    this.busy = false;
    this.dispatching = new Set();
  }

  get s() {
    return this.store.settings;
  }

  start() {
    if (this.store.data.agent.active) this._schedule(5_000);
  }

  setActive(active) {
    this.store.setAgent({ active });
    this.store.log('agente', active ? 'Agente ativado' : 'Agente pausado', { level: active ? 'sucesso' : 'aviso' });
    clearTimeout(this.timer);
    if (active) {
      this._schedule(1_000);
      this.dispatchPending().catch(() => {});
    } else this.store.setAgent({ nextRun: null });
  }

  _schedule(ms) {
    clearTimeout(this.timer);
    const at = new Date(Date.now() + ms);
    this.store.setAgent({ nextRun: at.toISOString() });
    this.timer = setTimeout(() => this.cycle().catch(() => {}), ms);
  }

  async cycle() {
    if (this.busy) return { skipped: true };
    this.busy = true;
    this.store.setAgent({ running: true });
    const summary = { captured: 0, captions: 0, dispatched: 0, errors: 0 };
    try {
      const urls = (this.s.compreSemFila.urls || []).filter(Boolean);
      for (const url of urls) {
        const r = await this.capture(url).catch((e) => {
          summary.errors++;
          this.store.log('erro', `Falha ao capturar ${url}: ${e.message}`, { level: 'erro' });
          return { added: 0 };
        });
        summary.captured += r.added;
      }
      if (this.s.agent.autoCaption) summary.captions = await this.captionMissing();
      summary.dispatched = await this.dispatchPending();
      this.store.log(
        'agente',
        `Ciclo concluído: ${summary.captured} nova(s) captura(s), ${summary.captions} legenda(s), ${summary.dispatched} envio(s)` +
          (urls.length ? '' : ' — nenhuma URL do Compre Sem Fila configurada'),
        { level: summary.errors ? 'aviso' : 'info' }
      );
    } catch (e) {
      this.store.log('erro', `Erro no ciclo do agente: ${e.message}`, { level: 'erro' });
    } finally {
      this.busy = false;
      this.store.setAgent({ running: false, lastRun: new Date().toISOString() });
      if (this.store.data.agent.active) this._schedule(Math.max(1, Number(this.s.agent.intervalMinutes) || 30) * 60_000);
    }
    return summary;
  }

  // ---------- captura ----------
  async capture(url) {
    const { items, note } = await captureUrl(url, this.s, this.loader);
    let added = 0;
    for (const it of items) {
      const res = this.store.addOffer({
        ...it,
        source: 'compresemfila',
        sourceUrl: url,
        imageRemote: it.image || '',
        image: '',
        validUntil: it.validUntil || this.defaultValidity(),
      });
      if (!res.duplicate) {
        added++;
        if (it.image) {
          try {
            const file = await downloadImage(it.image, this.store.mediaDir);
            this.store.updateOffer(res.offer.id, { image: file });
          } catch (e) {
            this.store.log('captura', `Imagem não baixada para "${it.name}": ${e.message}`, { level: 'aviso', offerId: res.offer.id });
          }
        }
      }
    }
    this.store.log(
      'captura',
      `Compre Sem Fila: ${items.length} produto(s) lidos em ${url}, ${added} novo(s) na fila de aprovação${note ? ` (${note})` : ''}`,
      { level: items.length ? 'sucesso' : 'aviso' }
    );
    return { found: items.length, added };
  }

  defaultValidity() {
    const days = Number(this.s.store.defaultValidityDays) || 0;
    if (!days) return '';
    const d = new Date(Date.now() + days * 86400000);
    return d.toISOString().slice(0, 10);
  }

  // ---------- legendas ----------
  async captionMissing() {
    const list = this.store.data.offers.filter((o) => !o.caption && ['pendente', 'aprovada'].includes(o.status));
    if (!list.length) return 0;
    return this.caption(list);
  }

  async caption(list) {
    try {
      const res = await ai.generateCaptions(list, this.s);
      for (const r of res) this.store.updateOffer(r.id, { caption: r.caption, captionSource: r.source });
      this.store.log('legenda', `${res.length} legenda(s) gerada(s) ${res[0] && res[0].source === 'ia' ? 'com IA (Claude)' : 'por modelo automático (IA não configurada)'}`, { level: 'sucesso' });
      return res.length;
    } catch (e) {
      // Falha da IA: usa modelo e registra, sem fingir que foi IA.
      for (const o of list) this.store.updateOffer(o.id, { caption: ai.templateCaption(o, this.s), captionSource: 'modelo' });
      this.store.log('erro', `IA indisponível (${e.message}); usadas legendas por modelo automático`, { level: 'aviso' });
      return list.length;
    }
  }

  // ---------- aprovação e despacho ----------
  approve(id) {
    const o = this.store.updateOffer(id, { status: 'aprovada' });
    if (!o) return null;
    if (!o.caption) this.store.updateOffer(id, { caption: ai.templateCaption(o, this.s), captionSource: 'modelo' });
    this.store.log('aprovacao', `Oferta aprovada: ${o.name} (${ai.brl(o.price)})`, { level: 'sucesso', offerId: id });
    if (this.s.agent.dispatchOnApprove && this.store.data.agent.active) this.dispatch(id).catch(() => {});
    return o;
  }

  reject(id) {
    const o = this.store.updateOffer(id, { status: 'rejeitada' });
    if (o) this.store.log('aprovacao', `Oferta rejeitada: ${o.name}`, { level: 'aviso', offerId: id });
    return o;
  }

  needsDispatch(o) {
    if (o.status !== 'aprovada') return false;
    const w = this.s.whatsapp.mode;
    const v = this.s.vr.mode;
    const wDone = w === 'desligado' || (o.channels.whatsapp && ['enviado', 'aguardando_manual'].includes(o.channels.whatsapp.status));
    const vDone = v === 'desligado' || (o.channels.vr && ['cadastrado', 'exportado'].includes(o.channels.vr.status));
    return !(wDone && vDone);
  }

  async dispatchPending() {
    if (!this.store.data.agent.active) return 0;
    let n = 0;
    for (const o of this.store.data.offers.filter((x) => this.needsDispatch(x))) {
      // Não repete automaticamente envios que falharam: aguarda ação do operador.
      const failed = Object.values(o.channels).some((c) => c.status === 'erro');
      if (failed) continue;
      await this.dispatch(o.id);
      n++;
    }
    return n;
  }

  imagePath(o) {
    const f = o.art || o.image;
    return f ? path.join(this.store.mediaDir, f) : '';
  }

  async dispatch(id) {
    if (this.dispatching.has(id)) return;
    this.dispatching.add(id);
    try {
      const o = this.store.getOffer(id);
      if (!o || o.status !== 'aprovada') return;
      await this.dispatchWhatsApp(o);
      await this.dispatchVR(o);
      this.refreshStatus(id);
    } finally {
      this.dispatching.delete(id);
    }
  }

  async dispatchWhatsApp(o) {
    const mode = this.s.whatsapp.mode;
    const cur = o.channels.whatsapp && o.channels.whatsapp.status;
    if (mode === 'desligado' || cur === 'enviado' || cur === 'aguardando_manual') return;
    if (mode === 'assistido') {
      this.store.setChannel(o.id, 'whatsapp', 'aguardando_manual', 'Pronto para envio assistido: clique em "Enviar no WhatsApp" e confirme.');
      this.store.log('whatsapp', `"${o.name}" pronto para envio assistido no WhatsApp (aguardando operador)`, { level: 'aviso', offerId: o.id });
      return;
    }
    try {
      const msgId = await whatsapp.sendOfferCloud(this.s, o.caption, this.imagePath(o));
      this.store.setChannel(o.id, 'whatsapp', 'enviado', `Aceito pela API oficial (id ${msgId})`);
      this.store.log('whatsapp', `"${o.name}" enviado ao WhatsApp pela Cloud API`, { level: 'sucesso', offerId: o.id });
    } catch (e) {
      this.store.setChannel(o.id, 'whatsapp', 'erro', e.message);
      this.store.log('erro', `WhatsApp falhou para "${o.name}": ${e.message}`, { level: 'erro', offerId: o.id });
    }
  }

  async dispatchVR(o) {
    const mode = this.s.vr.mode;
    const cur = o.channels.vr && o.channels.vr.status;
    if (mode === 'desligado' || cur === 'cadastrado' || cur === 'exportado') return;
    try {
      if (mode === 'api') {
        const detail = await vr.sendApi(this.s, o);
        this.store.setChannel(o.id, 'vr', 'cadastrado', detail);
        this.store.log('vr', `"${o.name}" cadastrado no VR via integração`, { level: 'sucesso', offerId: o.id });
      } else {
        const file = vr.exportCsv(this.s, o, this.store.dataDir);
        this.store.setChannel(o.id, 'vr', 'exportado', `Na planilha ${path.basename(file)} — aguardando importação no VR`);
        this.store.log('vr', `"${o.name}" exportado para planilha de importação do VR (${path.basename(file)})`, { level: 'info', offerId: o.id });
      }
    } catch (e) {
      this.store.setChannel(o.id, 'vr', 'erro', e.message);
      this.store.log('erro', `VR falhou para "${o.name}": ${e.message}`, { level: 'erro', offerId: o.id });
    }
  }

  markWhatsAppSent(id) {
    const o = this.store.getOffer(id);
    if (!o) return null;
    this.store.setChannel(id, 'whatsapp', 'enviado', 'Envio assistido confirmado pelo operador');
    this.store.log('whatsapp', `"${o.name}" enviado manualmente no WhatsApp (confirmado pelo operador)`, { level: 'sucesso', offerId: id });
    this.refreshStatus(id);
    return o;
  }

  async retry(id) {
    const o = this.store.getOffer(id);
    if (!o) return null;
    for (const ch of ['whatsapp', 'vr']) if (o.channels[ch] && o.channels[ch].status === 'erro') delete o.channels[ch];
    if (o.status === 'erro' || o.status === 'publicada') o.status = 'aprovada';
    this.store.save();
    await this.dispatch(id);
    return this.store.getOffer(id);
  }

  // Uma oferta vira "publicada" quando todos os canais ativos concluíram.
  refreshStatus(id) {
    const o = this.store.getOffer(id);
    if (!o || o.status !== 'aprovada') return;
    const ch = Object.values(o.channels);
    if (ch.some((c) => c.status === 'erro')) return;
    const w = this.s.whatsapp.mode === 'desligado' || (o.channels.whatsapp && o.channels.whatsapp.status === 'enviado');
    const v = this.s.vr.mode === 'desligado' || (o.channels.vr && ['cadastrado', 'exportado'].includes(o.channels.vr.status));
    if (w && v && ch.length) {
      this.store.updateOffer(id, { status: 'publicada' });
      this.store.log('agente', `"${o.name}" publicado em todos os canais ativos`, { level: 'sucesso', offerId: id });
    }
  }
}

module.exports = { Agent };

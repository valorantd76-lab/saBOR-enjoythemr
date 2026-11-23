'use strict';
/* Agente de Encartes — interface (JS puro, sem build) */

// ---------- utilidades ----------
const TOKEN = new URLSearchParams(location.search).get('t') || sessionStorage.getItem('t') || '';
try { sessionStorage.setItem('t', TOKEN); } catch (_) {}
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const dt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const dShort = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}`; };
const media = (f) => (f ? `/media/${encodeURIComponent(f)}` : '');

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', 'x-agent-token': TOKEN },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 7000 : 3500);
}

async function act(btn, fn, okMsg) {
  const old = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin">⟳</span>'; }
  try {
    const r = await fn();
    if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg, 'ok');
    return r;
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
  }
}

function modal(html) {
  $('#modal-box').innerHTML = html;
  $('#modal').classList.remove('hidden');
}
function closeModal() { $('#modal').classList.add('hidden'); }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

const STATUS = {
  pendente: ['warn', 'Aguardando aprovação'],
  aprovada: ['info', 'Aprovada — na fila'],
  publicada: ['ok', 'Publicada'],
  rejeitada: ['gray', 'Rejeitada'],
};
const CHAN = {
  enviado: ['ok', 'enviado'],
  aguardando_manual: ['warn', 'aguardando envio manual'],
  cadastrado: ['ok', 'cadastrado'],
  exportado: ['info', 'exportado (importar no VR)'],
  erro: ['err', 'erro'],
};
const SRC = { compresemfila: 'Compre Sem Fila', encarte: 'Encarte', manual: 'Manual' };
const pill = ([k, t]) => `<span class="pill ${k}">${esc(t)}</span>`;

// ---------- estado global ----------
let state = null;
let settings = null;
let current = 'dashboard';
let offerFilter = 'pendente';
const selected = new Set();

const TITLES = {
  dashboard: 'Painel', aprovacao: 'Central de aprovação', ofertas: 'Todas as ofertas', csf: 'Compre Sem Fila',
  encarte: 'Leitura de encartes', whatsapp: 'WhatsApp', vr: 'Cadastro no VR', historico: 'Histórico', config: 'Configurações',
};

async function refreshState() {
  try {
    state = await api('/api/state');
  } catch (e) {
    return;
  }
  const a = state.agent;
  $('#store-name').textContent = state.storeName;
  $('#agent-dot').className = 'dot' + (a.running ? ' busy' : a.active ? ' on' : '');
  $('#agent-label').textContent = a.running ? 'Agente trabalhando…' : a.active ? 'Agente ativo' : 'Agente pausado';
  $('#agent-sub').textContent = a.active && a.nextRun ? `Próximo ciclo: ${dt(a.nextRun)}` : a.lastRun ? `Último ciclo: ${dt(a.lastRun)}` : 'Nunca executado';
  const t = $('#agent-toggle');
  t.textContent = a.active ? '❚❚ Pausar agente' : '▶ Ativar agente';
  t.classList.toggle('on', a.active);
  const np = $('#nav-pend'); np.textContent = state.counts.pendente; np.classList.toggle('zero', !state.counts.pendente);
  const nw = $('#nav-wa'); nw.textContent = state.counts.aguardandoWhatsapp; nw.classList.toggle('zero', !state.counts.aguardandoWhatsapp);
}

$('#agent-toggle').onclick = (e) => act(e.currentTarget, async () => {
  const r = await api('/api/agent/toggle', { body: {} });
  await refreshState();
  if (current === 'dashboard') render();
  return r;
}, (r) => (r.active ? 'Agente ativado' : 'Agente pausado'));
$('#run-now').onclick = (e) => act(e.currentTarget, () => api('/api/agent/run', { body: {} }), 'Ciclo iniciado — acompanhe no histórico');

$$('#nav a').forEach((a) => (a.onclick = () => go(a.dataset.view)));
function go(view) {
  current = view;
  selected.clear();
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
  $('#view-title').textContent = TITLES[view];
  render();
}

async function render() {
  const v = $('#view');
  try {
    if (!settings) settings = await api('/api/settings');
    await (VIEWS[current] || VIEWS.dashboard)(v);
  } catch (e) {
    v.innerHTML = `<div class="notice warn"><b>Erro</b>${esc(e.message)}</div>`;
  }
}

// ---------- arte (post 1080x1080) ----------
function loadImg(src) {
  return new Promise((res) => {
    if (!src) return res(null);
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });
}
function wrapText(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
async function renderArt(o) {
  const S = 1080;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#e11d48'; x.fillRect(0, 0, S, S);
  x.fillStyle = '#fff';
  x.beginPath(); x.roundRect(50, 150, S - 100, 640, 36); x.fill();
  x.fillStyle = '#fff'; x.font = '800 54px Segoe UI, Arial'; x.textAlign = 'center';
  x.fillText((state ? state.storeName : '').toUpperCase().slice(0, 32), S / 2, 95);
  x.font = '700 30px Segoe UI, Arial'; x.fillStyle = '#ffe4e6';
  x.fillText('OFERTA', S / 2, 132);
  const img = await loadImg(media(o.image));
  if (img) {
    const box = { x: 90, y: 180, w: S - 180, h: 420 };
    const r = Math.min(box.w / img.width, box.h / img.height);
    const w = img.width * r, h = img.height * r;
    x.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
  } else {
    x.fillStyle = '#fda4af'; x.font = '900 160px Segoe UI, Arial'; x.fillText('🛒', S / 2, 450);
  }
  x.fillStyle = '#0f172a'; x.font = '800 50px Segoe UI, Arial';
  const lines = wrapText(x, o.name, S - 180).slice(0, 2);
  lines.forEach((l, i) => x.fillText(l, S / 2, 670 + i * 58 - (lines.length - 1) * 20));
  // faixa de preço
  x.fillStyle = '#facc15';
  x.beginPath(); x.roundRect(170, 815, S - 340, 170, 28); x.fill();
  x.fillStyle = '#0f172a';
  if (o.oldPrice && o.oldPrice > o.price) {
    x.font = '600 34px Segoe UI, Arial';
    const t = `De ${brl(o.oldPrice)} por`;
    x.fillText(t, S / 2, 858);
    const tw = x.measureText(brl(o.oldPrice)).width;
    const start = S / 2 - x.measureText(t).width / 2 + x.measureText('De ').width;
    x.fillRect(start, 846, tw, 4);
  }
  x.font = '900 100px Segoe UI, Arial';
  x.fillText(brl(o.price), S / 2, o.oldPrice && o.oldPrice > o.price ? 955 : 935);
  x.fillStyle = '#fff'; x.font = '600 28px Segoe UI, Arial';
  const foot = [o.promoInfo, o.validUntil ? `Válido até ${dShort(o.validUntil)}` : '', o.unit && !o.name.toLowerCase().includes(o.unit.toLowerCase()) ? o.unit : ''].filter(Boolean).join('  •  ');
  if (foot) x.fillText(foot.slice(0, 70), S / 2, 1035);
  else { x.font = '600 26px Segoe UI, Arial'; x.fillText('Enquanto durarem os estoques', S / 2, 1035); }
  return c.toDataURL('image/png');
}

async function approve(o) {
  try {
    const dataUrl = await renderArt(o);
    await api(`/api/offers/${o.id}/art`, { body: { dataUrl } });
  } catch (e) {
    toast('Arte não gerada: ' + e.message, 'err');
  }
  return api(`/api/offers/${o.id}/approve`, { body: {} });
}

// ---------- card de oferta ----------
function offerCard(o, opts = {}) {
  const chans = Object.entries(o.channels || {})
    .map(([k, c]) => `<span class="pill ${(CHAN[c.status] || ['gray'])[0]}" title="${esc(c.detail)}">${k === 'whatsapp' ? 'WhatsApp' : 'VR'}: ${esc((CHAN[c.status] || ['', c.status])[1])}</span>`)
    .join('');
  const img = o.art && opts.preferArt ? o.art : o.image;
  const a = [];
  if (o.status === 'pendente') {
    a.push(`<button class="btn btn-ok btn-sm" data-act="approve">✔ Aprovar</button>`);
    a.push(`<button class="btn btn-ghost btn-sm" data-act="edit">✎ Editar</button>`);
    a.push(`<button class="btn btn-danger btn-sm" data-act="reject">✕ Rejeitar</button>`);
  } else {
    a.push(`<button class="btn btn-ghost btn-sm" data-act="edit">✎ Editar</button>`);
    if (o.status === 'aprovada') a.push(`<button class="btn btn-sm" data-act="dispatch">➤ Publicar agora</button>`);
    if (Object.values(o.channels || {}).some((c) => c.status === 'erro')) a.push(`<button class="btn btn-sm" data-act="dispatch">⟳ Tentar de novo</button>`);
    if (o.channels.whatsapp && o.channels.whatsapp.status === 'aguardando_manual') a.push(`<button class="btn btn-primary btn-sm" data-act="wa">✆ Enviar no WhatsApp</button>`);
    if (o.status === 'rejeitada') a.push(`<button class="btn btn-ok btn-sm" data-act="approve">Aprovar</button>`);
  }
  if (o.art) a.push(`<a class="btn btn-ghost btn-sm" href="${media(o.art)}" download="${esc(o.name)}.png">⇩ Arte</a>`);
  return `<div class="card offer" data-id="${o.id}">
    <div class="img">
      ${img ? `<img src="${media(img)}" alt="" loading="lazy" />` : `<div class="noimg">Sem imagem<br/><small>Edite para adicionar uma foto</small></div>`}
      <span class="src pill gray">${esc(SRC[o.source] || o.source)}</span>
      ${opts.selectable ? `<input type="checkbox" class="sel" ${selected.has(o.id) ? 'checked' : ''} />` : ''}
    </div>
    <div class="body">
      <div class="row"><span class="grow name">${esc(o.name)}</span></div>
      <div class="price"><b>${brl(o.price)}</b>${o.oldPrice ? `<s>${brl(o.oldPrice)}</s>` : ''}${o.unit ? `<span class="muted small">${esc(o.unit)}</span>` : ''}</div>
      <div class="row small">
        ${pill(STATUS[o.status] || ['gray', o.status])}
        ${o.promoInfo ? `<span class="pill info">${esc(o.promoInfo)}</span>` : ''}
        ${o.validUntil ? `<span class="muted">até ${dShort(o.validUntil)}</span>` : ''}
      </div>
      ${o.caption ? `<div class="caption">${esc(o.caption)}</div><div class="muted small">Legenda: ${o.captionSource === 'ia' ? 'IA (Claude)' : o.captionSource === 'manual' ? 'editada manualmente' : 'modelo automático'}</div>` : `<div class="muted small">Legenda sendo preparada…</div>`}
      ${chans ? `<div class="chan">${chans}</div>` : ''}
    </div>
    <div class="actions">${a.join('')}</div>
  </div>`;
}

function bindOfferActions(root, list, reload) {
  root.querySelectorAll('.offer').forEach((card) => {
    const o = list.find((x) => x.id === card.dataset.id);
    const sel = card.querySelector('.sel');
    if (sel) sel.onchange = () => { sel.checked ? selected.add(o.id) : selected.delete(o.id); updateBulk(); };
    card.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.act;
        if (k === 'approve') return act(b, () => approve(o), 'Aprovada').then(reload);
        if (k === 'reject') return act(b, () => api(`/api/offers/${o.id}/reject`, { body: {} }), 'Rejeitada').then(reload);
        if (k === 'dispatch') return act(b, () => api(`/api/offers/${o.id}/dispatch`, { body: {} }), 'Processado — veja o status dos canais').then(reload);
        if (k === 'edit') return editOffer(o, reload);
        if (k === 'wa') return waAssist(o, reload);
      };
    });
  });
}

function updateBulk() {
  const el = $('#bulk');
  if (!el) return;
  el.style.display = selected.size ? 'flex' : 'none';
  $('#bulk-n').textContent = `${selected.size} selecionada(s)`;
}

function editOffer(o, reload) {
  modal(`<h2>Editar oferta</h2>
  <div class="grid g2">
    <label class="f">Produto<input type="text" id="e-name" value="${esc(o.name)}"/></label>
    <label class="f">Código / EAN <span class="h">usado no cadastro do VR</span><input type="text" id="e-code" value="${esc(o.code)}"/></label>
    <label class="f">Preço da oferta (R$)<input type="number" step="0.01" id="e-price" value="${o.price}"/></label>
    <label class="f">Preço anterior "de" (R$)<input type="number" step="0.01" id="e-old" value="${o.oldPrice ?? ''}"/></label>
    <label class="f">Unidade<input type="text" id="e-unit" value="${esc(o.unit)}" placeholder="kg, un, 2L…"/></label>
    <label class="f">Válido até<input type="date" id="e-valid" value="${esc(o.validUntil)}"/></label>
    <label class="f" style="grid-column:1/-1">Condição promocional<input type="text" id="e-promo" value="${esc(o.promoInfo)}" placeholder="Leve 3 pague 2, 2 por R$ 10,00…"/></label>
    <label class="f" style="grid-column:1/-1">Legenda <span class="h">texto enviado ao WhatsApp</span><textarea id="e-cap" rows="8">${esc(o.caption)}</textarea></label>
    <label class="f">Trocar foto (arquivo)<input type="file" id="e-file" accept="image/*"/></label>
    <label class="f">…ou URL da foto<input type="url" id="e-url" placeholder="https://…"/></label>
  </div>
  <div class="row" style="margin-top:16px">
    <button class="btn btn-ghost" id="e-ai">✨ Gerar nova legenda</button>
    <button class="btn btn-danger" id="e-del">Excluir</button>
    <span class="grow"></span>
    <button class="btn btn-ghost" id="e-cancel">Cancelar</button>
    <button class="btn btn-primary" id="e-save">Salvar</button>
  </div>`);
  $('#e-cancel').onclick = closeModal;
  $('#e-del').onclick = (e) => { if (confirm('Excluir esta oferta?')) act(e.target, () => api(`/api/offers/${o.id}`, { method: 'DELETE' }), 'Excluída').then(() => { closeModal(); reload(); }); };
  const save = async () => {
    const patch = {
      name: $('#e-name').value.trim(), code: $('#e-code').value.trim(), price: Number($('#e-price').value),
      oldPrice: $('#e-old').value ? Number($('#e-old').value) : null, unit: $('#e-unit').value.trim(),
      validUntil: $('#e-valid').value, promoInfo: $('#e-promo').value.trim(),
    };
    if ($('#e-cap').value !== o.caption) patch.caption = $('#e-cap').value;
    let upd = await api(`/api/offers/${o.id}`, { method: 'PUT', body: patch });
    const f = $('#e-file').files[0];
    if (f) {
      const dataUrl = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      upd = await api(`/api/offers/${o.id}/image`, { body: { dataUrl } });
    } else if ($('#e-url').value.trim()) {
      upd = await api(`/api/offers/${o.id}/image`, { body: { url: $('#e-url').value.trim() } });
    }
    if (upd.status !== 'pendente' && upd.status !== 'rejeitada') {
      await api(`/api/offers/${o.id}/art`, { body: { dataUrl: await renderArt(upd) } });
    }
    return upd;
  };
  $('#e-save').onclick = (e) => act(e.target, save, 'Salvo').then((r) => { if (r) { closeModal(); reload(); } });
  $('#e-ai').onclick = (e) => act(e.target, async () => {
    await save();
    const r = await api(`/api/offers/${o.id}/caption`, { body: {} });
    $('#e-cap').value = r.caption;
    o.caption = r.caption;
    return r;
  }, 'Nova legenda gerada');
}

async function copyImage(url) {
  const blob = await (await fetch(url)).blob();
  const png = blob.type === 'image/png' ? blob : await new Promise(async (res) => {
    const img = await loadImg(url);
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').drawImage(img, 0, 0); c.toBlob(res, 'image/png');
  });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

function waAssist(o, reload) {
  const img = o.art || o.image;
  const target = settings.whatsapp.assistTarget === 'web' ? `https://web.whatsapp.com/send?text=${encodeURIComponent(o.caption)}` : `whatsapp://send?text=${encodeURIComponent(o.caption)}`;
  modal(`<h2>Envio assistido no WhatsApp</h2>
    <div class="notice info"><b>Como funciona</b>O envio automático para grupos comuns não é permitido pelo WhatsApp sem a API oficial. Aqui o agente prepara tudo e você só confirma:
    <ol style="margin:6px 0 0 18px;padding:0"><li>Clique em <b>Copiar imagem</b>.</li><li>Clique em <b>Abrir WhatsApp</b> (a legenda já vai preenchida) e escolha o grupo.</li><li>Cole a imagem com <b>Ctrl+V</b>, confira e envie.</li><li>Volte e clique em <b>Marquei como enviado</b>.</li></ol></div>
    <div class="grid g2" style="margin-top:14px">
      <div>${img ? `<img src="${media(img)}" style="width:100%;border-radius:10px;border:1px solid var(--line)"/>` : '<div class="muted">Sem imagem</div>'}</div>
      <div class="caption" style="white-space:pre-wrap;background:#f8fafc;border:1px solid var(--line);border-radius:10px;padding:10px;max-height:360px;overflow:auto">${esc(o.caption)}</div>
    </div>
    <div class="row" style="margin-top:16px">
      ${img ? '<button class="btn btn-ghost" id="w-img">⧉ Copiar imagem</button>' : ''}
      <button class="btn btn-ghost" id="w-txt">⧉ Copiar legenda</button>
      <a class="btn btn-ghost" href="${esc(target)}" target="_blank">✆ Abrir WhatsApp</a>
      <span class="grow"></span>
      <button class="btn btn-ghost" id="w-close">Fechar</button>
      <button class="btn btn-ok" id="w-done">✔ Marquei como enviado</button>
    </div>`);
  if (img) $('#w-img').onclick = (e) => act(e.target, () => copyImage(media(img)), 'Imagem copiada — cole no WhatsApp com Ctrl+V');
  $('#w-txt').onclick = (e) => act(e.target, () => navigator.clipboard.writeText(o.caption), 'Legenda copiada');
  $('#w-close').onclick = closeModal;
  $('#w-done').onclick = (e) => act(e.target, () => api(`/api/offers/${o.id}/whatsapp-sent`, { body: {} }), 'Registrado como enviado').then(() => { closeModal(); reload(); });
}

// ---------- views ----------
const VIEWS = {};

VIEWS.dashboard = async (v) => {
  await refreshState();
  const s = state;
  const i = s.integrations;
  const waTxt = i.whatsapp.mode === 'cloud' ? (i.whatsapp.configured ? pill(['ok', 'API oficial configurada']) : pill(['err', 'API oficial incompleta'])) : i.whatsapp.mode === 'assistido' ? pill(['warn', 'Envio assistido']) : pill(['gray', 'Desligado']);
  const vrTxt = i.vr.mode === 'api' ? (i.vr.configured ? pill(['ok', 'Integração configurada']) : pill(['err', 'URL não configurada'])) : i.vr.mode === 'exportacao' ? pill(['info', 'Exportação de planilha']) : pill(['gray', 'Desligado']);
  v.innerHTML = `
  <div class="stack">
    ${!s.agent.active ? `<div class="notice warn"><b>O agente está pausado.</b>Ative no menu lateral para capturar, legendar e publicar automaticamente as ofertas aprovadas.</div>` : ''}
    <div class="grid g4">
      <div class="card kpi link" data-go="aprovacao"><span class="l">Aguardando aprovação</span><span class="v">${s.counts.pendente}</span></div>
      <div class="card kpi link" data-go="ofertas"><span class="l">Aprovadas na fila</span><span class="v">${s.counts.aprovada}</span></div>
      <div class="card kpi link" data-go="ofertas"><span class="l">Publicadas</span><span class="v">${s.counts.publicada}</span></div>
      <div class="card kpi link" data-go="whatsapp"><span class="l">Envios manuais pendentes</span><span class="v">${s.counts.aguardandoWhatsapp}</span></div>
    </div>
    <div class="grid g2">
      <div class="card">
        <h2>Status das automações</h2>
        <div class="stack" style="gap:14px">
          <div class="integration"><div class="ic">⇣</div><div class="grow"><b>Compre Sem Fila</b><span class="muted small">${i.compreSemFila.urls} página(s) monitorada(s) · ${i.compreSemFila.browser ? 'navegador embutido' : 'leitura estática'}</span></div>${i.compreSemFila.urls ? pill(['ok', 'Monitorando']) : pill(['warn', 'Sem URL'])}</div>
          <div class="integration"><div class="ic">✨</div><div class="grow"><b>Legendas com IA</b><span class="muted small">${i.ai.configured ? `Claude (${esc(i.ai.model)})` : 'Sem chave: usando modelo automático'}</span></div>${i.ai.configured ? pill(['ok', 'IA ativa']) : pill(['warn', 'Modelo automático'])}</div>
          <div class="integration"><div class="ic">✆</div><div class="grow"><b>WhatsApp</b><span class="muted small">${i.whatsapp.mode === 'cloud' ? 'WhatsApp Business Cloud API (oficial)' : i.whatsapp.mode === 'assistido' ? 'Você confirma cada envio' : 'Canal desativado'}</span></div>${waTxt}</div>
          <div class="integration"><div class="ic">⇪</div><div class="grow"><b>Cadastro no VR</b><span class="muted small">${i.vr.mode === 'api' ? 'Endpoint autorizado' : i.vr.mode === 'exportacao' ? 'Planilha para importação' : 'Canal desativado'}</span></div>${vrTxt}</div>
        </div>
      </div>
      <div class="card">
        <div class="row"><h2 class="grow" style="margin:0">Atividade recente</h2><button class="btn btn-ghost btn-sm" data-go="historico">Ver tudo</button></div>
        <div class="timeline" style="margin-top:8px">${s.recent.length ? s.recent.map(histRow).join('') : '<div class="muted">Nenhuma atividade ainda.</div>'}</div>
      </div>
    </div>
    <div class="grid g4">
      <div class="card kpi"><span class="l">Capturas/importações hoje</span><span class="v">${s.today.capturas}</span></div>
      <div class="card kpi"><span class="l">Envios WhatsApp hoje</span><span class="v">${s.today.whatsapp}</span></div>
      <div class="card kpi"><span class="l">Registros VR hoje</span><span class="v">${s.today.vr}</span></div>
      <div class="card kpi link" data-go="historico"><span class="l">Erros hoje</span><span class="v" style="color:${s.today.erros ? 'var(--err)' : 'inherit'}">${s.today.erros}</span></div>
    </div>
  </div>`;
  $$('[data-go]', v).forEach((el) => (el.onclick = () => go(el.dataset.go)));
};

function histRow(h) {
  const k = { sucesso: 'ok', aviso: 'warn', erro: 'err', info: 'gray' }[h.level] || 'gray';
  return `<div class="tl"><time>${dt(h.at)}</time><span class="pill ${k}">${esc(h.type)}</span><span>${esc(h.message)}</span></div>`;
}

async function offersView(v, statuses, opts) {
  const list = await api(`/api/offers?status=${statuses}`);
  const reload = () => { refreshState(); render(); };
  v.innerHTML = `
    ${opts.tabs ? `<div class="tabs">${opts.tabs.map(([k, t]) => `<span class="tab ${offerFilter === k ? 'active' : ''}" data-f="${k}">${t}</span>`).join('')}</div>` : ''}
    ${opts.header || ''}
    <div class="card row" id="bulk" style="display:none;margin-bottom:14px;padding:10px 14px">
      <b id="bulk-n"></b><span class="grow"></span>
      <button class="btn btn-ok btn-sm" data-b="approve">Aprovar selecionadas</button>
      <button class="btn btn-ghost btn-sm" data-b="caption">Gerar legendas</button>
      <button class="btn btn-danger btn-sm" data-b="reject">Rejeitar</button>
    </div>
    ${list.length ? `<div class="offers">${list.map((o) => offerCard(o, { selectable: opts.selectable, preferArt: true })).join('')}</div>` : `<div class="empty card"><b>${opts.emptyTitle}</b>${opts.emptyText}</div>`}`;
  $$('.tab', v).forEach((t) => (t.onclick = () => { offerFilter = t.dataset.f; render(); }));
  $$('[data-b]', v).forEach((b) => (b.onclick = () => act(b, async () => {
    const ids = [...selected];
    if (b.dataset.b === 'approve') { for (const id of ids) await approve(list.find((o) => o.id === id)); }
    else await api('/api/offers/bulk', { body: { ids, action: b.dataset.b } });
    selected.clear();
  }, 'Feito').then(reload)));
  bindOfferActions(v, list, reload);
  if (opts.after) opts.after(v, list, reload);
}

VIEWS.aprovacao = (v) => offersView(v, 'pendente', {
  selectable: true,
  header: `<div class="row" style="margin-bottom:14px"><span class="muted grow">Nada é publicado sem a sua aprovação. Ao aprovar, o agente gera a arte e envia aos canais ativos.</span><button class="btn btn-ghost btn-sm" id="sel-all">Selecionar todas</button><button class="btn btn-primary btn-sm" id="new-offer">+ Nova oferta</button></div>`,
  emptyTitle: 'Nenhuma oferta aguardando aprovação',
  emptyText: 'Capture do Compre Sem Fila, cole um encarte ou cadastre uma oferta manualmente.',
  after: (v, list) => {
    $('#sel-all').onclick = () => { list.forEach((o) => selected.add(o.id)); $$('.sel', v).forEach((c) => (c.checked = true)); updateBulk(); };
    $('#new-offer').onclick = newOffer;
  },
});

VIEWS.ofertas = (v) => offersView(v, offerFilter === 'todas' ? '' : offerFilter, {
  tabs: [['pendente', 'Pendentes'], ['aprovada', 'Aprovadas (fila)'], ['publicada', 'Publicadas'], ['rejeitada', 'Rejeitadas'], ['todas', 'Todas']],
  emptyTitle: 'Nada por aqui',
  emptyText: 'Nenhuma oferta com este status.',
});

function newOffer() {
  modal(`<h2>Nova oferta</h2>
  <div class="grid g2">
    <label class="f" style="grid-column:1/-1">Produto<input type="text" id="n-name" placeholder="Arroz Tio João 5kg"/></label>
    <label class="f">Preço da oferta (R$)<input type="number" step="0.01" id="n-price"/></label>
    <label class="f">Preço anterior (R$)<input type="number" step="0.01" id="n-old"/></label>
    <label class="f">Válido até<input type="date" id="n-valid"/></label>
    <label class="f">Código / EAN<input type="text" id="n-code"/></label>
    <label class="f" style="grid-column:1/-1">Condição promocional<input type="text" id="n-promo"/></label>
    <label class="f" style="grid-column:1/-1">URL da foto (opcional)<input type="url" id="n-img" placeholder="https://…"/></label>
  </div>
  <div class="row" style="margin-top:16px"><span class="grow"></span><button class="btn btn-ghost" id="n-cancel">Cancelar</button><button class="btn btn-primary" id="n-save">Adicionar à aprovação</button></div>`);
  $('#n-cancel').onclick = closeModal;
  $('#n-save').onclick = (e) => act(e.target, () => api('/api/offers', { body: {
    name: $('#n-name').value, price: Number($('#n-price').value), oldPrice: $('#n-old').value ? Number($('#n-old').value) : null,
    validUntil: $('#n-valid').value, code: $('#n-code').value, promoInfo: $('#n-promo').value, imageUrl: $('#n-img').value.trim(),
  } }), (r) => (r.duplicate ? 'Essa oferta já existe' : 'Oferta adicionada')).then((r) => { if (r) { closeModal(); refreshState(); render(); } });
}

// ----- Compre Sem Fila -----
VIEWS.csf = async (v) => {
  const c = settings.compreSemFila;
  v.innerHTML = `<div class="stack">
    <div class="notice info"><b>Como a captura funciona</b>O Compre Sem Fila não disponibiliza uma API pública para parceiros. O agente abre a página pública de ofertas num navegador embutido, como um cliente faria, e lê nome, preço, preço anterior, imagem e condição de cada produto (dados estruturados, listas JSON carregadas pela página e os cards visíveis). Use em páginas da sua loja ou com autorização. Nada é publicado sem aprovação.</div>
    <div class="card">
      <h2>Capturar agora</h2>
      <div class="row"><input type="url" id="c-url" class="grow" placeholder="https://… (página de ofertas da sua loja no Compre Sem Fila)" style="flex:1" value="${esc(c.urls[0] || '')}"/><button class="btn btn-primary" id="c-go">⇣ Capturar ofertas</button></div>
      <div id="c-res" class="muted small" style="margin-top:8px"></div>
    </div>
    <div class="card">
      <h2>Monitoramento contínuo</h2>
      <label class="f">Páginas monitoradas pelo agente <span class="h">uma URL por linha — capturadas a cada ciclo (${settings.agent.intervalMinutes} min)</span><textarea id="c-urls" rows="4" class="mono">${esc(c.urls.join('\n'))}</textarea></label>
      <div class="grid g2" style="margin-top:12px">
        <label class="f">Espera para carregar (segundos)<input type="number" id="c-wait" min="1" value="${c.waitSeconds}"/></label>
        <label class="f">Máximo de produtos por página<input type="number" id="c-max" min="1" value="${c.maxItems}"/></label>
      </div>
      <h3>Seletores CSS (opcional, avançado)</h3>
      <p class="muted small" style="margin-top:0">Deixe em branco para detecção automática. Preencha se a captura automática errar — ex.: card <code>.product-card</code>, nome <code>.product-name</code>.</p>
      <div class="grid g3">
        <label class="f">Card do produto<input type="text" id="s-card" value="${esc(c.selectors.card)}"/></label>
        <label class="f">Nome<input type="text" id="s-name" value="${esc(c.selectors.name)}"/></label>
        <label class="f">Preço<input type="text" id="s-price" value="${esc(c.selectors.price)}"/></label>
        <label class="f">Preço anterior<input type="text" id="s-old" value="${esc(c.selectors.oldPrice)}"/></label>
        <label class="f">Imagem<input type="text" id="s-img" value="${esc(c.selectors.image)}"/></label>
      </div>
      <div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn btn-primary" id="c-save">Salvar</button></div>
    </div></div>`;
  $('#c-go').onclick = (e) => act(e.currentTarget, () => api('/api/capture', { body: { url: $('#c-url').value } }), (r) => `${r.found} produto(s) lidos, ${r.added} novo(s) na aprovação`).then((r) => {
    if (r) { $('#c-res').textContent = `Último resultado: ${r.found} lidos, ${r.added} novos.`; refreshState(); }
  });
  $('#c-save').onclick = (e) => act(e.target, async () => {
    settings = await api('/api/settings', { method: 'PUT', body: { compreSemFila: {
      urls: $('#c-urls').value.split('\n').map((s) => s.trim()).filter(Boolean),
      waitSeconds: Number($('#c-wait').value) || 6, maxItems: Number($('#c-max').value) || 200,
      selectors: { card: $('#s-card').value.trim(), name: $('#s-name').value.trim(), price: $('#s-price').value.trim(), oldPrice: $('#s-old').value.trim(), image: $('#s-img').value.trim() },
    } } });
  }, 'Configuração salva');
};

// ----- Leitura de encartes -----
let parsed = [];
VIEWS.encarte = async (v) => {
  v.innerHTML = `<div class="stack">
    <div class="card">
      <h2>Cole o encarte</h2>
      <p class="muted small" style="margin-top:0">Texto de WhatsApp, lista de ofertas, conteúdo copiado de PDF ou planilha. Ex.: <code>Arroz 5kg R$ 24,90</code>, <code>Picanha kg de 79,90 por 59,90</code>, <code>Ofertas válidas até 30/11</code>.</p>
      <textarea id="p-text" rows="10" class="mono" placeholder="Cole aqui…"></textarea>
      <div class="row" style="margin-top:10px">
        <label class="check"><input type="checkbox" id="p-ai" ${settings.ai.useForParsing && settings.ai.apiKey ? 'checked' : ''} ${settings.ai.apiKey ? '' : 'disabled'}/> Interpretar com IA ${settings.ai.apiKey ? '' : '<span class="muted small">(configure a chave da IA)</span>'}</label>
        <span class="grow"></span>
        <button class="btn btn-primary" id="p-go">Ler encarte</button>
      </div>
    </div>
    <div id="p-out"></div></div>`;
  $('#p-go').onclick = (e) => act(e.target, async () => {
    const r = await api('/api/parse', { body: { text: $('#p-text').value, useAI: $('#p-ai').checked } });
    parsed = r.items;
    drawParsed(r);
    return r;
  }, (r) => `${r.items.length} oferta(s) encontradas (${r.engine === 'ia' ? 'IA' : 'leitura local'})`);
};

function drawParsed(r) {
  const out = $('#p-out');
  out.innerHTML = `<div class="card">
    <div class="row"><h2 class="grow" style="margin:0">Confira antes de importar (${parsed.length})</h2><button class="btn btn-primary" id="p-imp" ${parsed.length ? '' : 'disabled'}>Enviar para aprovação</button></div>
    ${r.warning ? `<div class="notice warn" style="margin-top:10px">${esc(r.warning)}</div>` : ''}
    <div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>Produto</th><th style="width:110px">Preço</th><th style="width:110px">De</th><th style="width:150px">Condição</th><th style="width:150px">Validade</th><th style="width:40px"></th></tr></thead>
    <tbody>${parsed.map((p, i) => `<tr data-i="${i}">
      <td><input type="text" data-k="name" value="${esc(p.name)}"/></td>
      <td><input type="number" step="0.01" data-k="price" value="${p.price}"/></td>
      <td><input type="number" step="0.01" data-k="oldPrice" value="${p.oldPrice ?? ''}"/></td>
      <td><input type="text" data-k="promoInfo" value="${esc(p.promoInfo)}"/></td>
      <td><input type="date" data-k="validUntil" value="${esc(p.validUntil)}"/></td>
      <td><button class="btn btn-danger btn-sm" data-del>✕</button></td></tr>`).join('')}</tbody></table></div>
    ${r.skipped && r.skipped.length ? `<details style="margin-top:10px"><summary class="muted small">${r.skipped.length} linha(s) ignorada(s) (sem preço identificado)</summary><pre class="small muted" style="white-space:pre-wrap">${esc(r.skipped.join('\n'))}</pre></details>` : ''}
  </div>`;
  $$('#p-out tbody tr').forEach((tr) => {
    const i = Number(tr.dataset.i);
    $$('input', tr).forEach((inp) => (inp.oninput = () => {
      const k = inp.dataset.k;
      parsed[i][k] = ['price', 'oldPrice'].includes(k) ? (inp.value ? Number(inp.value) : null) : inp.value;
    }));
    $('[data-del]', tr).onclick = () => { parsed.splice(i, 1); drawParsed(r); };
  });
  const imp = $('#p-imp');
  if (imp) imp.onclick = (e) => act(e.target, () => api('/api/import', { body: { items: parsed } }), (x) => `${x.created} oferta(s) enviadas para aprovação${x.duplicates ? `, ${x.duplicates} repetida(s)` : ''}`).then((x) => {
    if (x) { parsed = []; refreshState(); go('aprovacao'); }
  });
}

// ----- WhatsApp -----
VIEWS.whatsapp = async (v) => {
  const w = settings.whatsapp;
  const queue = (await api('/api/offers?status=aprovada,publicada')).filter((o) => o.channels.whatsapp && ['aguardando_manual', 'erro'].includes(o.channels.whatsapp.status));
  v.innerHTML = `<div class="stack">
    <div class="card">
      <h2>Modo de envio</h2>
      <div class="grid g3">
        ${[['cloud', 'API oficial (automático)', 'WhatsApp Business Cloud API da Meta. Envia sozinho para um grupo criado pela Groups API ou para um número.'],
          ['assistido', 'Envio assistido', 'O agente prepara arte e legenda, abre o WhatsApp e você confirma. Funciona com qualquer grupo.'],
          ['desligado', 'Desligado', 'Não envia nada ao WhatsApp.']].map(([k, t, d]) => `
          <label class="card" style="cursor:pointer;box-shadow:none;${w.mode === k ? 'border-color:var(--brand);background:#fff1f2' : ''}">
            <div class="check"><input type="radio" name="w-mode" value="${k}" ${w.mode === k ? 'checked' : ''}/> <b>${t}</b></div>
            <div class="muted small" style="margin-top:6px">${d}</div></label>`).join('')}
      </div>
      <div id="w-cloud" style="margin-top:16px;${w.mode === 'cloud' ? '' : 'display:none'}">
        <div class="notice warn"><b>Limitações reais da API oficial</b>Grupos criados no celular não podem ser acessados por API. Para enviar a um grupo automaticamente, ele precisa ser criado pela sua conta WhatsApp Business via Groups API (o grupo recebe membros por link de convite). Fora da janela de 24h de atendimento, a Meta pode exigir mensagens de modelo aprovadas e cobrar por mensagem. Envios para números exigem que o contato tenha optado por receber.</div>
        <div class="grid g2" style="margin-top:12px">
          <label class="f">Phone Number ID<input type="text" id="w-pnid" value="${esc(w.phoneNumberId)}"/></label>
          <label class="f">Token de acesso (permanente)<input type="password" id="w-token" value="${esc(w.accessToken)}"/></label>
          <label class="f">Destino<select id="w-rt"><option value="group" ${w.recipientType === 'group' ? 'selected' : ''}>Grupo (ID da Groups API)</option><option value="individual" ${w.recipientType === 'individual' ? 'selected' : ''}>Número (com DDI, ex.: 5511999999999)</option></select></label>
          <label class="f">ID do grupo ou número<input type="text" id="w-to" value="${esc(w.to)}"/></label>
          <label class="f">Versão da Graph API<input type="text" id="w-ver" value="${esc(w.apiVersion)}"/></label>
          <label class="check" style="margin-top:22px"><input type="checkbox" id="w-img" ${w.sendImage ? 'checked' : ''}/> Enviar a arte/imagem junto com a legenda</label>
        </div>
      </div>
      <div id="w-assist" style="margin-top:16px;${w.mode === 'assistido' ? '' : 'display:none'}">
        <label class="f" style="max-width:360px">Abrir em<select id="w-target"><option value="desktop" ${w.assistTarget !== 'web' ? 'selected' : ''}>WhatsApp Desktop (aplicativo)</option><option value="web" ${w.assistTarget === 'web' ? 'selected' : ''}>WhatsApp Web (navegador)</option></select></label>
      </div>
      <div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn btn-ghost" id="w-test">Testar conexão</button><button class="btn btn-primary" id="w-save">Salvar</button></div>
    </div>
    <div class="card"><h2>Fila de envio (${queue.length})</h2>
      ${queue.length ? `<div class="offers">${queue.map((o) => offerCard(o, { preferArt: true })).join('')}</div>` : '<div class="muted">Nenhum envio pendente ou com erro.</div>'}
    </div></div>`;
  $$('input[name="w-mode"]', v).forEach((r) => (r.onchange = () => {
    $('#w-cloud').style.display = r.value === 'cloud' ? '' : 'none';
    $('#w-assist').style.display = r.value === 'assistido' ? '' : 'none';
  }));
  const save = async () => {
    settings = await api('/api/settings', { method: 'PUT', body: { whatsapp: {
      mode: $('input[name="w-mode"]:checked').value, phoneNumberId: $('#w-pnid').value.trim(), accessToken: $('#w-token').value.trim(),
      recipientType: $('#w-rt').value, to: $('#w-to').value.trim(), apiVersion: $('#w-ver').value.trim() || 'v23.0',
      sendImage: $('#w-img').checked, assistTarget: $('#w-target').value,
    } } });
  };
  $('#w-save').onclick = (e) => act(e.target, save, 'WhatsApp salvo').then(() => render());
  $('#w-test').onclick = (e) => act(e.target, async () => { await save(); if (settings.whatsapp.mode !== 'cloud') return { message: 'Modo assistido não precisa de teste de conexão.' }; return api('/api/test/whatsapp', { body: {} }); }, (r) => r.message);
  bindOfferActions(v, queue, () => { refreshState(); render(); });
};

// ----- VR -----
VIEWS.vr = async (v) => {
  const r = settings.vr;
  v.innerHTML = `<div class="stack">
    <div class="notice info"><b>Sobre a integração com o VR</b>A VR Software não publica uma API aberta para cadastro de ofertas. Por isso o agente oferece dois caminhos honestos: <b>Exportação</b> (padrão) — gera uma planilha CSV diária com as ofertas aprovadas para importar no VR; o status fica "exportado", nunca "cadastrado". <b>Integração autorizada</b> — se a VR ou sua equipe de TI liberar um endpoint (API, middleware ou banco intermediário com serviço HTTP), configure abaixo e o agente só marca "cadastrado" quando o sistema confirmar.</div>
    <div class="card">
      <h2>Modo</h2>
      <div class="row">
        ${[['exportacao', 'Exportar planilha'], ['api', 'Integração autorizada (HTTP)'], ['desligado', 'Desligado']].map(([k, t]) => `<label class="check"><input type="radio" name="v-mode" value="${k}" ${r.mode === k ? 'checked' : ''}/> ${t}</label>`).join('')}
      </div>
      <div id="v-exp" style="margin-top:14px;${r.mode === 'exportacao' ? '' : 'display:none'}">
        <div class="grid g2">
          <label class="f">Pasta das planilhas <span class="h">vazio = pasta de dados do app</span><input type="text" id="v-folder" value="${esc(r.export.folder)}" placeholder="${esc(state ? state.integrations.vr.folder : '')}"/></label>
          <label class="f">Separador<select id="v-delim"><option value=";" ${r.export.delimiter === ';' ? 'selected' : ''}>Ponto e vírgula (;)</option><option value="," ${r.export.delimiter === ',' ? 'selected' : ''}>Vírgula (,)</option><option value="\t" ${r.export.delimiter === '\t' ? 'selected' : ''}>Tabulação</option></select></label>
        </div>
        <p class="muted small">Colunas: codigo, descricao, unidade, preco_normal, preco_oferta, condicao, data_inicio, data_fim, id_agente. Preencha o <b>código/EAN</b> na edição da oferta para facilitar a importação.</p>
        <button class="btn btn-ghost btn-sm" id="v-open">📂 Abrir pasta das planilhas</button>
      </div>
      <div id="v-api" style="margin-top:14px;${r.mode === 'api' ? '' : 'display:none'}">
        <div class="grid g2">
          <label class="f">URL do endpoint<input type="url" id="v-url" value="${esc(r.api.url)}"/></label>
          <label class="f">Método<select id="v-method">${['POST', 'PUT', 'PATCH'].map((m) => `<option ${r.api.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        </div>
        <label class="f" style="margin-top:10px">Cabeçalhos (JSON) <span class="h">ex.: {"Content-Type":"application/json","Authorization":"Bearer …"}</span><textarea id="v-headers" rows="3" class="mono">${esc(r.api.headers)}</textarea></label>
        <label class="f" style="margin-top:10px">Corpo (modelo) <span class="h">variáveis: {{code}} {{name}} {{price}} {{oldPrice}} {{unit}} {{promoInfo}} {{startDate}} {{validUntil}} {{id}}</span><textarea id="v-body" rows="6" class="mono">${esc(r.api.bodyTemplate)}</textarea></label>
      </div>
      <div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn btn-ghost" id="v-test">Testar</button><button class="btn btn-primary" id="v-save">Salvar</button></div>
    </div></div>`;
  $$('input[name="v-mode"]', v).forEach((x) => (x.onchange = () => {
    $('#v-exp').style.display = x.value === 'exportacao' ? '' : 'none';
    $('#v-api').style.display = x.value === 'api' ? '' : 'none';
  }));
  const save = async () => {
    settings = await api('/api/settings', { method: 'PUT', body: { vr: {
      mode: $('input[name="v-mode"]:checked').value,
      export: { folder: $('#v-folder').value.trim(), delimiter: $('#v-delim').value },
      api: { url: $('#v-url').value.trim(), method: $('#v-method').value, headers: $('#v-headers').value, bodyTemplate: $('#v-body').value },
    } } });
  };
  $('#v-save').onclick = (e) => act(e.target, save, 'VR salvo');
  $('#v-test').onclick = (e) => act(e.target, async () => { await save(); return api('/api/test/vr', { body: {} }); }, (x) => x.message);
  $('#v-open').onclick = (e) => act(e.target, () => api('/api/open-folder', { body: { which: 'vr' } }), (x) => `Pasta: ${x.path}`);
};

// ----- Histórico -----
let histType = '';
VIEWS.historico = async (v) => {
  const h = await api(`/api/history?limit=1000${histType ? `&type=${histType}` : ''}`);
  const types = [['', 'Tudo'], ['captura', 'Capturas'], ['importacao', 'Importações'], ['legenda', 'Legendas'], ['aprovacao', 'Aprovações'], ['whatsapp', 'WhatsApp'], ['vr', 'VR'], ['agente', 'Agente'], ['erro', 'Erros']];
  v.innerHTML = `<div class="tabs">${types.map(([k, t]) => `<span class="tab ${histType === k ? 'active' : ''}" data-t="${k}">${t}</span>`).join('')}</div>
  <div class="card" style="padding:0"><div class="tablewrap" style="max-height:none;border:0"><table><thead><tr><th style="width:130px">Quando</th><th style="width:110px">Tipo</th><th style="width:90px">Nível</th><th>Descrição</th></tr></thead>
  <tbody>${h.map((x) => `<tr><td class="small">${dt(x.at)}</td><td>${esc(x.type)}</td><td>${pill([{ sucesso: 'ok', aviso: 'warn', erro: 'err', info: 'gray' }[x.level], x.level])}</td><td>${esc(x.message)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sem registros.</td></tr>'}</tbody></table></div></div>`;
  $$('.tab', v).forEach((t) => (t.onclick = () => { histType = t.dataset.t; render(); }));
};

// ----- Configurações -----
VIEWS.config = async (v) => {
  const s = settings;
  v.innerHTML = `<div class="stack">
    <div class="card"><h2>Loja</h2><div class="grid g2">
      <label class="f">Nome do supermercado<input type="text" id="k-name" value="${esc(s.store.name)}"/></label>
      <label class="f">Contato (WhatsApp/telefone)<input type="text" id="k-contact" value="${esc(s.store.contact)}"/></label>
      <label class="f">Endereço<input type="text" id="k-addr" value="${esc(s.store.address)}"/></label>
      <label class="f">Validade padrão das ofertas (dias) <span class="h">usada quando a oferta não informa validade; 0 = sem validade</span><input type="number" min="0" id="k-valid" value="${s.store.defaultValidityDays}"/></label>
    </div></div>
    <div class="card"><h2>Agente</h2><div class="grid g2">
      <label class="f">Intervalo entre ciclos (minutos)<input type="number" min="1" id="k-int" value="${s.agent.intervalMinutes}"/></label>
      <div class="stack" style="gap:8px;margin-top:20px">
        <label class="check"><input type="checkbox" id="k-auto" ${s.agent.autoCaption ? 'checked' : ''}/> Gerar legendas automaticamente</label>
        <label class="check"><input type="checkbox" id="k-disp" ${s.agent.dispatchOnApprove ? 'checked' : ''}/> Publicar logo após aprovar (com agente ativo)</label>
        <label class="check"><input type="checkbox" id="k-login" ${s.agent.openAtLogin ? 'checked' : ''}/> Iniciar com o Windows</label>
      </div>
    </div></div>
    <div class="card"><h2>Legendas com IA (Claude)</h2>
      <p class="muted small" style="margin-top:0">Crie uma chave em console.anthropic.com. Sem chave, o app usa um modelo automático de legenda (e indica isso em cada oferta).</p>
      <div class="grid g2">
        <label class="f">Chave da API<input type="password" id="k-key" value="${esc(s.ai.apiKey)}" placeholder="sk-ant-…"/></label>
        <label class="f">Modelo<input type="text" id="k-model" value="${esc(s.ai.model)}"/></label>
        <label class="f">Tom das legendas<input type="text" id="k-tone" value="${esc(s.ai.tone)}"/></label>
        <label class="check" style="margin-top:22px"><input type="checkbox" id="k-parse" ${s.ai.useForParsing ? 'checked' : ''}/> Usar IA na leitura de encartes</label>
      </div>
      <div class="row" style="margin-top:12px"><button class="btn btn-ghost" id="k-test">Testar IA</button></div>
    </div>
    <div class="row"><button class="btn btn-ghost" id="k-folder">📂 Abrir pasta de dados</button><span class="grow"></span><button class="btn btn-primary" id="k-save">Salvar configurações</button></div>
  </div>`;
  const save = async () => {
    settings = await api('/api/settings', { method: 'PUT', body: {
      store: { name: $('#k-name').value.trim(), contact: $('#k-contact').value.trim(), address: $('#k-addr').value.trim(), defaultValidityDays: Number($('#k-valid').value) || 0 },
      agent: { intervalMinutes: Math.max(1, Number($('#k-int').value) || 30), autoCaption: $('#k-auto').checked, dispatchOnApprove: $('#k-disp').checked, openAtLogin: $('#k-login').checked },
      ai: { apiKey: $('#k-key').value.trim(), model: $('#k-model').value.trim() || 'claude-opus-5-5', tone: $('#k-tone').value.trim(), useForParsing: $('#k-parse').checked },
    } });
    refreshState();
  };
  $('#k-save').onclick = (e) => act(e.target, save, 'Configurações salvas');
  $('#k-test').onclick = (e) => act(e.target, async () => { await save(); return api('/api/test/ai', { body: {} }); }, (r) => r.message);
  $('#k-folder').onclick = (e) => act(e.target, () => api('/api/open-folder', { body: {} }), (x) => `Pasta: ${x.path}`);
};

// ---------- inicialização ----------
render();
refreshState();
setInterval(async () => {
  const before = state && JSON.stringify([state.counts, state.agent.lastRun, state.recent[0] && state.recent[0].id]);
  await refreshState();
  const after = state && JSON.stringify([state.counts, state.agent.lastRun, state.recent[0] && state.recent[0].id]);
  // Atualiza a tela automaticamente quando o agente muda algo (sem atrapalhar edição).
  if (before !== after && $('#modal').classList.contains('hidden') && ['dashboard', 'aprovacao', 'ofertas', 'whatsapp', 'historico'].includes(current) && !document.activeElement.matches('input,textarea,select')) render();
}, 4000);

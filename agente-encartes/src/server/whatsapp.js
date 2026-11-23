'use strict';
// Envio para WhatsApp.
//
// Modo "cloud": API oficial WhatsApp Business Cloud (Meta). Para grupos usa a
// Groups API oficial: recipient_type = "group" e o ID do grupo em "to". O grupo
// precisa ter sido criado pela própria conta business via Groups API (grupos
// comuns criados no celular NÃO são acessíveis por API oficial).
//
// Modo "assistido": o app NÃO envia sozinho. Ele copia a arte e a legenda e
// abre o WhatsApp; o operador escolhe o grupo e aperta enviar, depois marca
// como enviado. Nada é dado como "enviado" sem essa confirmação.
const fs = require('fs');
const path = require('path');

const GRAPH = 'https://graph.facebook.com';

function cfg(settings) {
  const w = settings.whatsapp;
  if (!w.phoneNumberId || !w.accessToken || !w.to) {
    throw new Error('WhatsApp Cloud API incompleto: informe Phone Number ID, token e destino (ID do grupo ou número).');
  }
  return w;
}

async function graphFetch(url, opts, token) {
  const res = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const e = body.error || {};
    throw new Error(`WhatsApp API ${res.status}: ${e.message || res.statusText}${e.code ? ` (código ${e.code})` : ''}`);
  }
  return body;
}

async function uploadMedia(w, filePath) {
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const type = ext === '.png' ? 'image/png' : 'image/jpeg';
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', type);
  form.append('file', new Blob([buf], { type }), path.basename(filePath));
  const out = await graphFetch(`${GRAPH}/${w.apiVersion}/${w.phoneNumberId}/media`, { method: 'POST', body: form }, w.accessToken);
  return out.id;
}

async function sendMessage(w, payload) {
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: w.recipientType === 'group' ? 'group' : 'individual',
    to: w.to.trim(),
    ...payload,
  };
  const out = await graphFetch(
    `${GRAPH}/${w.apiVersion}/${w.phoneNumberId}/messages`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    w.accessToken
  );
  return (out.messages && out.messages[0] && out.messages[0].id) || 'aceito';
}

/**
 * Envia uma oferta pela Cloud API. Retorna o ID da mensagem aceito pela Meta.
 * imageFile: caminho local da arte/imagem (opcional).
 */
async function sendOfferCloud(settings, caption, imageFile) {
  const w = cfg(settings);
  if (w.sendImage && imageFile && fs.existsSync(imageFile)) {
    const mediaId = await uploadMedia(w, imageFile);
    const cap = caption.length > 1024 ? caption.slice(0, 1020) + '…' : caption;
    return sendMessage(w, { type: 'image', image: { id: mediaId, caption: cap } });
  }
  return sendMessage(w, { type: 'text', text: { body: caption.slice(0, 4096), preview_url: false } });
}

async function testCloud(settings) {
  const w = cfg(settings);
  // Consulta o número para validar token e Phone Number ID sem enviar mensagem.
  return graphFetch(`${GRAPH}/${w.apiVersion}/${w.phoneNumberId}?fields=display_phone_number,verified_name`, { method: 'GET' }, w.accessToken);
}

module.exports = { sendOfferCloud, testCloud };

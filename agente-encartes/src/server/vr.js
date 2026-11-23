'use strict';
// Cadastro de ofertas no VR.
//
// A VR Software não publica uma API aberta de cadastro de ofertas. Por isso:
//  - modo "api": usa um endpoint que o próprio supermercado/VR tenha liberado
//    (URL, cabeçalhos e corpo configuráveis). Só marca "cadastrado" quando o
//    endpoint responde 2xx.
//  - modo "exportacao" (padrão): gera planilha CSV diária pronta para importação
//    no VR. O status fica "exportado — aguardando importação", nunca "cadastrado".
const fs = require('fs');
const path = require('path');

function fill(template, offer) {
  const today = new Date().toISOString().slice(0, 10);
  const map = {
    id: offer.id,
    code: offer.code || '',
    name: offer.name,
    price: Number(offer.price || 0).toFixed(2),
    oldPrice: offer.oldPrice ? Number(offer.oldPrice).toFixed(2) : 'null',
    unit: offer.unit || '',
    promoInfo: offer.promoInfo || '',
    validUntil: offer.validUntil || '',
    startDate: today,
  };
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in map)) return m;
    const v = String(map[k]);
    // Escapa para JSON quando estiver entre aspas no template.
    return JSON.stringify(v).slice(1, -1);
  });
}

async function sendApi(settings, offer) {
  const a = settings.vr.api;
  if (!a.url) throw new Error('URL da integração VR não configurada.');
  let headers = {};
  try {
    headers = a.headers ? JSON.parse(a.headers) : {};
  } catch (_) {
    throw new Error('Cabeçalhos da integração VR não são um JSON válido.');
  }
  const body = fill(a.bodyTemplate || '', offer);
  const res = await fetch(a.url, { method: a.method || 'POST', headers, body: ['GET', 'HEAD'].includes(a.method) ? undefined : body });
  const text = await res.text().catch(() => '');
  if (!res.ok) throw new Error(`VR respondeu ${res.status}: ${text.slice(0, 200)}`);
  return `HTTP ${res.status} ${text.slice(0, 200)}`;
}

function csvCell(v, d) {
  const s = v == null ? '' : String(v);
  return /["\n\r]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportFolder(settings, dataDir) {
  return settings.vr.export.folder || path.join(dataDir, 'vr-exportacao');
}

function exportCsv(settings, offer, dataDir) {
  const folder = exportFolder(settings, dataDir);
  fs.mkdirSync(folder, { recursive: true });
  const d = settings.vr.export.delimiter || ';';
  const today = new Date().toISOString().slice(0, 10);
  const file = path.join(folder, `ofertas-vr-${today}.csv`);
  const num = (n) => (n == null ? '' : Number(n).toFixed(2).replace('.', ','));
  if (!fs.existsSync(file)) {
    const head = ['codigo', 'descricao', 'unidade', 'preco_normal', 'preco_oferta', 'condicao', 'data_inicio', 'data_fim', 'id_agente'];
    fs.writeFileSync(file, '﻿' + head.join(d) + '\r\n');
  }
  const row = [offer.code, offer.name, offer.unit, num(offer.oldPrice), num(offer.price), offer.promoInfo, today, offer.validUntil, offer.id];
  fs.appendFileSync(file, row.map((v) => csvCell(v, d)).join(d) + '\r\n');
  return file;
}

module.exports = { sendApi, exportCsv, exportFolder, fill };

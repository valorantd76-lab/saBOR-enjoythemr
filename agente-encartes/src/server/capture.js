'use strict';
// Captura de ofertas do Compre Sem Fila (ou de qualquer loja online).
//
// O Compre Sem Fila não oferece API pública documentada para parceiros. A
// captura é feita abrindo a página pública de ofertas num navegador embutido
// (o mesmo usado pelo app), aguardando o carregamento e lendo:
//   1) dados estruturados schema.org (JSON-LD Product/Offer);
//   2) respostas JSON que a própria página baixa (listas de produtos);
//   3) seletores CSS configurados pelo usuário, ou heurística de cards "R$".
// Use apenas em páginas da sua própria loja ou com autorização do site.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { toNumber } = require('./parser');

// Script executado dentro da página. Deve ser autocontido.
const PAGE_EXTRACT = function (selectors, maxItems) {
  const priceRe = /R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/g;
  const num = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const abs = (u) => {
    try {
      return u ? new URL(u, location.href).href : '';
    } catch (e) {
      return '';
    }
  };
  const imgOf = (el) => {
    if (!el) return '';
    const img = el.tagName === 'IMG' ? el : el.querySelector('img');
    if (img) {
      const cand = img.currentSrc || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.src || '';
      if (cand && !cand.startsWith('data:')) return abs(cand);
      const srcset = img.getAttribute('data-srcset') || img.getAttribute('srcset');
      if (srcset) return abs(srcset.split(',').pop().trim().split(' ')[0]);
    }
    const bg = el.querySelector('[style*="background-image"]');
    if (bg) {
      const m = bg.getAttribute('style').match(/url\(["']?([^"')]+)/);
      if (m) return abs(m[1]);
    }
    return '';
  };
  const out = [];

  // 1) JSON-LD
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        const t = [].concat(n['@type'] || []);
        if (t.includes('Product') && n.name) {
          const off = [].concat(n.offers || [])[0] || {};
          const p = off.price || off.lowPrice;
          if (p) out.push({ name: n.name, price: Number(p), oldPrice: off.highPrice ? Number(off.highPrice) : null, image: abs([].concat(n.image || [])[0]), code: n.gtin13 || n.gtin || n.sku || '', from: 'jsonld' });
        }
        Object.values(n).forEach(walk);
      };
      walk(JSON.parse(s.textContent));
    } catch (e) {}
  });

  // 2) Seletores configurados
  if (selectors && selectors.card) {
    document.querySelectorAll(selectors.card).forEach((card) => {
      const q = (sel) => (sel ? card.querySelector(sel) : null);
      const name = (q(selectors.name) || {}).textContent || '';
      const priceTxt = (q(selectors.price) || {}).textContent || '';
      const oldTxt = (q(selectors.oldPrice) || {}).textContent || '';
      const pm = priceTxt.match(/(\d{1,3}(?:\.\d{3})*,\d{2})/);
      const om = oldTxt.match(/(\d{1,3}(?:\.\d{3})*,\d{2})/);
      if (name.trim() && pm) out.push({ name: name.trim(), price: num(pm[1]), oldPrice: om ? num(om[1]) : null, image: imgOf(q(selectors.image) || card), from: 'seletor' });
    });
  } else {
    // 3) Heurística: menor bloco que contém imagem + preço em R$.
    const seen = new Set();
    const nodes = Array.from(document.querySelectorAll('body *')).filter((el) => {
      if (el.children.length > 40) return false;
      const t = el.textContent || '';
      return t.length < 600 && /R\$\s*\d/.test(t) && el.querySelector('img');
    });
    nodes.forEach((el) => {
      // Descarta se um filho também satisfaz (queremos o menor card).
      if (nodes.some((o) => o !== el && el.contains(o))) return;
      if (seen.has(el)) return;
      seen.add(el);
      const text = (el.innerText || el.textContent || '').trim();
      const prices = [...text.matchAll(priceRe)].map((m) => num(m[1])).filter((n) => n > 0);
      if (!prices.length) return;
      const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !/R\$|^\d|^(de|por|adicionar|comprar|ver|un|kg|%|-)\b/i.test(l) && l.length > 3);
      const img = el.querySelector('img');
      const name = (lines.sort((a, b) => b.length - a.length)[0] || (img && img.alt) || '').trim();
      if (!name) return;
      const promo = (text.match(/(leve\s*\d+\s*pague\s*\d+|\d+\s*%\s*off|\d+\s*por\s*R\$\s*[\d,]+)/i) || [])[0] || '';
      const price = Math.min(...prices);
      const max = Math.max(...prices);
      out.push({ name, price, oldPrice: max > price ? max : null, image: imgOf(el), promoInfo: promo, from: 'heuristica' });
    });
  }
  return out.slice(0, maxItems || 200);
};

// Procura listas de produtos dentro das respostas JSON capturadas da página.
const NAME_KEYS = ['name', 'nome', 'descricao', 'description', 'title', 'titulo', 'productName', 'produto', 'descricaoProduto'];
const PRICE_KEYS = ['promotionalPrice', 'precoPromocional', 'preco_promocional', 'salePrice', 'precoOferta', 'priceWithDiscount', 'offerPrice', 'price', 'preco', 'valor', 'precoVenda', 'sellingPrice', 'bestPrice'];
const OLD_KEYS = ['listPrice', 'oldPrice', 'precoDe', 'precoAnterior', 'precoNormal', 'regularPrice', 'originalPrice', 'fullPrice', 'preco_normal'];
const IMG_KEYS = ['image', 'imagem', 'img', 'imageUrl', 'urlImagem', 'foto', 'thumbnail', 'picture', 'images', 'imagens', 'fotos'];
const CODE_KEYS = ['ean', 'gtin', 'codigoBarras', 'barcode', 'sku', 'codigo'];

function pick(obj, keys) {
  for (const k of keys) {
    for (const ok of Object.keys(obj)) if (ok.toLowerCase() === k.toLowerCase() && obj[ok] != null && obj[ok] !== '') return obj[ok];
  }
  return undefined;
}

function asPrice(v) {
  if (v == null) return null;
  if (typeof v === 'object') v = v.value ?? v.amount ?? v.valor ?? v.price;
  const n = typeof v === 'number' ? v : toNumber(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 5000 && Number.isInteger(n) ? n / 100 : n; // centavos
}

function asImage(v, base) {
  if (!v) return '';
  if (Array.isArray(v)) v = v[0];
  if (v && typeof v === 'object') v = v.url || v.src || v.imageUrl || v.link || '';
  if (typeof v !== 'string') return '';
  try {
    return new URL(v, base).href;
  } catch (_) {
    return '';
  }
}

function productsFromJson(root, baseUrl, limit = 500) {
  const out = [];
  const seen = new Set();
  const walk = (n, depth) => {
    if (!n || typeof n !== 'object' || depth > 12 || out.length >= limit) return;
    if (Array.isArray(n)) return n.forEach((x) => walk(x, depth + 1));
    if (seen.has(n)) return;
    seen.add(n);
    const name = pick(n, NAME_KEYS);
    const price = asPrice(pick(n, PRICE_KEYS));
    if (typeof name === 'string' && name.trim().length > 2 && price) {
      const old = asPrice(pick(n, OLD_KEYS));
      out.push({
        name: name.trim(),
        price: old && old < price ? old : price,
        oldPrice: old && old !== price ? Math.max(old, price) : null,
        image: asImage(pick(n, IMG_KEYS), baseUrl),
        code: String(pick(n, CODE_KEYS) || ''),
        from: 'json',
      });
      return;
    }
    for (const v of Object.values(n)) walk(v, depth + 1);
  };
  walk(root, 0);
  return out;
}

function dedupe(items) {
  const map = new Map();
  for (const it of items) {
    const key = `${it.name.toLowerCase()}|${Number(it.price).toFixed(2)}`;
    const prev = map.get(key);
    if (!prev) map.set(key, it);
    else {
      if (!prev.image && it.image) prev.image = it.image;
      if (!prev.oldPrice && it.oldPrice) prev.oldPrice = it.oldPrice;
      if (!prev.code && it.code) prev.code = it.code;
    }
  }
  return [...map.values()];
}

async function downloadImage(url, mediaDir) {
  if (!url || !/^https?:/i.test(url)) return '';
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 AgenteEncartes/1.0' } });
  if (!res.ok) throw new Error(`imagem HTTP ${res.status}`);
  const type = res.headers.get('content-type') || '';
  if (!type.startsWith('image/')) throw new Error('conteúdo não é imagem');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 8 * 1024 * 1024) throw new Error('imagem muito grande');
  const ext = type.includes('png') ? '.png' : type.includes('webp') ? '.webp' : type.includes('gif') ? '.gif' : '.jpg';
  const name = crypto.createHash('sha1').update(url).digest('hex').slice(0, 20) + ext;
  fs.writeFileSync(path.join(mediaDir, name), buf);
  return name;
}

// Carregador padrão sem navegador (modo servidor): só lê HTML estático.
async function staticLoader(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 AgenteEncartes/1.0', Accept: 'text/html,application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ao abrir ${url}`);
  const body = await res.text();
  const json = [];
  const items = [];
  if (/json/.test(res.headers.get('content-type') || '')) {
    try {
      json.push(JSON.parse(body));
    } catch (_) {}
  }
  for (const m of body.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      json.push(JSON.parse(m[1]));
    } catch (_) {}
  }
  for (const m of body.matchAll(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      json.push(JSON.parse(m[1]));
    } catch (_) {}
  }
  return { items, json, note: 'modo sem navegador: páginas que carregam produtos via JavaScript podem não aparecer' };
}

/**
 * Captura uma URL. `loader(url, opts)` deve devolver { items, json }.
 * No app desktop o loader é um navegador Chromium oculto (ver main.js).
 */
async function captureUrl(url, settings, loader) {
  const c = settings.compreSemFila;
  const page = await (loader || staticLoader)(url, {
    waitMs: (Number(c.waitSeconds) || 6) * 1000,
    selectors: c.selectors,
    maxItems: Number(c.maxItems) || 200,
    extract: PAGE_EXTRACT,
  });
  let items = [...(page.items || [])];
  for (const j of page.json || []) items.push(...productsFromJson(j, url));
  items = dedupe(items.filter((i) => i.name && i.price > 0)).slice(0, Number(c.maxItems) || 200);
  return { items, note: page.note || '' };
}

module.exports = { captureUrl, productsFromJson, downloadImage, PAGE_EXTRACT, staticLoader, dedupe };

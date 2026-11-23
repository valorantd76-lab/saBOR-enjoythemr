'use strict';
// Leitura de encartes em texto: transforma listas copiadas (WhatsApp, PDF,
// planilha, site) em ofertas estruturadas. Funciona 100% offline; a IA é
// usada apenas como reforço opcional (ver captions.js -> parseWithAI).

const PRICE_RE = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2}(?!\d))/g;
const UNIT_RE = /\b(\d+(?:[.,]\d+)?\s?(?:kg|g|gr|mg|l|lt|litros?|ml|un|und|unid|unidades?|pct|pc|cx|dz|m)\b|kg\b|\/kg|\bun\b|\bunid\b|\bpct\b|\bbandeja\b|\bmaço\b)/i;
const PROMO_RE = /(leve\s*\d+\s*pague\s*\d+|(?<![\d,.$]\s?)\d+\s*(?:un\.?|unidades)?\s*por\s*R?\$?\s*\d+[.,]\d{2}|\d{1,2}\s*%\s*(?:off|de desconto)?|cl[uû]be|cart[aã]o|app|atacarejo|a partir de \d+|limite de \d+[^,;]*|s[oó] hoje|compre \d+[^,;]*)/i;
const DATE_RE = /(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/g;

function toNumber(s) {
  if (s == null) return null;
  let t = String(s).replace(/R\$\s*/i, '').trim();
  if (/,\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function toISODate(d, m, y, ref = new Date()) {
  let year = y ? Number(y) : ref.getFullYear();
  if (year < 100) year += 2000;
  const day = Number(d);
  const month = Number(m);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  // Sem ano e data já passada há muito tempo => provavelmente ano seguinte.
  const dt = new Date(year, month - 1, day);
  if (!y && dt < new Date(ref.getFullYear(), ref.getMonth() - 2, 1)) dt.setFullYear(year + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

// Retorna a última data citada numa linha de validade ("válido até 30/11",
// "ofertas de 20/11 a 23/11/2026").
function extractValidity(line, ref) {
  if (!/(v[aá]lid|validade|at[eé]|ofertas?\s+de|promo[cç][aã]o\s+de|per[ií]odo|enquanto durar)/i.test(line)) return null;
  const dates = [...line.matchAll(DATE_RE)];
  if (!dates.length) return null;
  const last = dates[dates.length - 1];
  return toISODate(last[1], last[2], last[3], ref) || null;
}

function cleanName(line) {
  return line
    .replace(DATE_RE, ' ')
    .replace(new RegExp(PROMO_RE.source, 'gi'), ' ')
    .replace(/R\$\s*/gi, ' ')
    .replace(PRICE_RE, ' ')
    .replace(/\b(de|por|apenas|s[oó]|somente|oferta|pre[cç]o|cada|v[aá]lid[oa]s?|at[eé])\b\s*:?/gi, ' ')
    .replace(/[•·*_|~>#]+/g, ' ')
    .replace(/\.{2,}|-{2,}|—|–/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/\s*[-:=]\s*$/g, '')
    .replace(/^\s*[-:=\d.)]+\s+(?=\D)/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseOfferLine(line, ctx) {
  const prices = [...line.matchAll(PRICE_RE)].map((m) => ({ raw: m[0], value: toNumber(m[1]), index: m.index }));
  if (!prices.length) return null;

  const promoMatch = line.match(PROMO_RE);
  let promoInfo = promoMatch ? promoMatch[0].trim() : '';
  let price;
  let oldPrice = null;

  const multi = line.match(/(?<![\d,.$]\s?)(\d+)\s*(?:un\.?|unidades)?\s*por\s*R?\$?\s*(\d+[.,]\d{2})/i);
  if (multi) {
    price = toNumber(multi[2]);
    promoInfo = `${multi[1]} por R$ ${multi[2].replace('.', ',')}`;
    const others = prices.filter((p) => p.value !== price);
    if (others.length) oldPrice = Math.max(...others.map((p) => p.value));
  } else if (prices.length >= 2) {
    // "de R$ 10,99 por R$ 8,99" => menor é o preço da oferta.
    const vals = prices.map((p) => p.value);
    price = Math.min(...vals);
    const max = Math.max(...vals);
    if (max > price) oldPrice = max;
  } else {
    price = prices[0].value;
  }
  if (!price || price <= 0) return null;

  const name = cleanName(line);
  if (!name || name.length < 2 || !/[a-zA-ZÀ-ú]/.test(name)) return null;
  const unitMatch = line.match(UNIT_RE);
  const validUntil = extractValidityInline(line, ctx.ref) || ctx.validUntil || '';
  return {
    name: capitalize(name),
    price,
    oldPrice,
    unit: unitMatch ? unitMatch[0].replace(/^\//, '').trim() : '',
    promoInfo,
    validUntil,
  };
}

function extractValidityInline(line, ref) {
  return extractValidity(line, ref);
}

function capitalize(s) {
  if (s === s.toUpperCase() || s === s.toLowerCase()) {
    return s
      .toLowerCase()
      .replace(/(^|\s)(\p{L})/gu, (m, sp, c) => sp + c.toUpperCase())
      .replace(/\b(\d+)(Kg|G|Ml|L|Un)\b/g, (m, n, u) => n + u.toLowerCase());
  }
  return s;
}

function parseEncarteText(text, opts = {}) {
  const ref = opts.refDate || new Date();
  const ctx = { ref, validUntil: opts.validUntil || '' };
  const lines = String(text || '')
    .split(/\r?\n|;(?=\s*\D)/)
    .map((l) => l.replace(/\t/g, ' ').trim())
    .filter(Boolean);

  // Validade global (linha só de validade em qualquer lugar do texto).
  for (const l of lines) {
    const v = extractValidity(l, ref);
    const hasProduct = cleanName(l).replace(/ofertas?|v[aá]lid\w*|promo\w*|per[ií]odo|enquanto durar(em)? os estoques/gi, '').trim().length > 3;
    if (v && !(l.match(PRICE_RE) && hasProduct)) ctx.validUntil = v;
  }

  const items = [];
  const skipped = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (extractValidity(line, ref) && !line.match(PRICE_RE)) continue;
    let parsed = parseOfferLine(line, ctx);
    // Nome numa linha e preço na seguinte.
    if (!parsed && !line.match(PRICE_RE) && lines[i + 1] && /^\s*(?:de\s+|por\s+|R\$|\d)/i.test(lines[i + 1])) {
      const merged = `${line} ${lines[i + 1]}`;
      parsed = parseOfferLine(merged, ctx);
      if (parsed) i++;
    }
    if (parsed) items.push(parsed);
    else if (line.length > 3) skipped.push(line);
  }
  return { items, skipped, validUntil: ctx.validUntil };
}

module.exports = { parseEncarteText, toNumber, toISODate };

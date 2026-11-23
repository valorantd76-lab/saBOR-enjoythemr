'use strict';
// Legendas e leitura de encartes com IA (Claude, via SDK oficial da Anthropic).
// Sem chave configurada, usa um gerador de legendas por modelo — e o app
// marca essas legendas como "modelo automático", nunca como "IA".
const Anthropic = require('@anthropic-ai/sdk');

const brl = (n) =>
  n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return d && m ? `${d}/${m}` : iso;
}

function client(settings) {
  const key = settings.ai.apiKey;
  if (!key) return null;
  return new Anthropic({ apiKey: key, maxRetries: 2, timeout: 120_000 });
}

function textOf(resp) {
  if (resp.stop_reason === 'refusal') throw new Error('A IA recusou este pedido.');
  const block = resp.content.find((b) => b.type === 'text');
  if (!block) throw new Error('Resposta da IA sem texto.');
  return block.text;
}

async function callJSON(settings, { system, prompt, schema, maxTokens = 4000 }) {
  const c = client(settings);
  if (!c) throw new Error('Chave da API Claude não configurada.');
  const resp = await c.beta.messages.create({
    model: settings.ai.model || 'claude-opus-5-5',
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  return JSON.parse(textOf(resp));
}

// ---------- legendas ----------
function templateCaption(offer, settings) {
  const store = settings.store.name || 'nosso supermercado';
  const lines = [];
  lines.push(`🔥 OFERTA ${store.toUpperCase()} 🔥`);
  lines.push('');
  lines.push(`🛒 *${offer.name}*${offer.unit && !offer.name.toLowerCase().includes(offer.unit.toLowerCase()) ? ` (${offer.unit})` : ''}`);
  if (offer.oldPrice && offer.oldPrice > offer.price) lines.push(`De ~${brl(offer.oldPrice)}~`);
  lines.push(`💰 *Por apenas ${brl(offer.price)}*`);
  if (offer.promoInfo) lines.push(`🎯 ${offer.promoInfo}`);
  if (offer.validUntil) lines.push(`📅 Válido até ${fmtDate(offer.validUntil)} ou enquanto durarem os estoques`);
  lines.push('');
  lines.push('🏃 Corre que é por tempo limitado!');
  if (settings.store.address) lines.push(`📍 ${settings.store.address}`);
  if (settings.store.contact) lines.push(`📲 ${settings.store.contact}`);
  return lines.join('\n');
}

const CAPTION_SCHEMA = {
  type: 'object',
  properties: {
    captions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, caption: { type: 'string' } },
        required: ['id', 'caption'],
        additionalProperties: false,
      },
    },
  },
  required: ['captions'],
  additionalProperties: false,
};

async function generateCaptions(offers, settings) {
  if (!offers.length) return [];
  if (!settings.ai.apiKey) {
    return offers.map((o) => ({ id: o.id, caption: templateCaption(o, settings), source: 'modelo' }));
  }
  const s = settings.store;
  const system =
    `Você escreve legendas de ofertas de supermercado para WhatsApp e redes sociais, em português do Brasil. ` +
    `Tom: ${settings.ai.tone}. Cada legenda tem de 3 a 7 linhas curtas, usa emojis com moderação, ` +
    `destaca o nome do produto e o preço exatamente como informado (formato R$ 0,00), cita o preço antigo ` +
    `quando existir, a condição promocional quando existir, a validade quando existir, e termina com uma chamada ` +
    `para compra. Use *negrito* do WhatsApp no produto e no preço. Nunca invente preço, desconto, validade, ` +
    `marca ou benefício que não esteja nos dados. Loja: ${s.name}.` +
    (s.address ? ` Endereço: ${s.address}.` : '') +
    (s.contact ? ` Contato: ${s.contact}.` : '');
  const data = offers.map((o) => ({
    id: o.id,
    produto: o.name,
    preco: brl(o.price),
    preco_antigo: o.oldPrice ? brl(o.oldPrice) : null,
    unidade: o.unit || null,
    condicao: o.promoInfo || null,
    validade: o.validUntil ? fmtDate(o.validUntil) : null,
  }));
  const out = [];
  for (let i = 0; i < data.length; i += 15) {
    const chunk = data.slice(i, i + 15);
    const res = await callJSON(settings, {
      system,
      schema: CAPTION_SCHEMA,
      maxTokens: 8000,
      prompt: `Gere uma legenda para cada oferta abaixo. Devolva o mesmo id.\n\n${JSON.stringify(chunk, null, 1)}`,
    });
    for (const c of res.captions) out.push({ id: c.id, caption: c.caption.trim(), source: 'ia' });
  }
  return out;
}

// ---------- leitura de encarte com IA ----------
const PARSE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          price: { type: 'number' },
          oldPrice: { type: ['number', 'null'] },
          unit: { type: 'string' },
          promoInfo: { type: 'string' },
          validUntil: { type: 'string', description: 'AAAA-MM-DD ou vazio' },
        },
        required: ['name', 'price', 'oldPrice', 'unit', 'promoInfo', 'validUntil'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

async function parseWithAI(text, settings) {
  const today = new Date().toISOString().slice(0, 10);
  const res = await callJSON(settings, {
    system:
      'Você extrai ofertas de textos de encartes de supermercado. Extraia somente produtos com preço explícito no texto. ' +
      'price = preço promocional que o cliente paga (número, ponto decimal). oldPrice = preço "de" quando existir, senão null. ' +
      'promoInfo = condição (ex.: "Leve 3 pague 2", "2 por R$ 10,00", "No cartão da loja") ou vazio. ' +
      `validUntil = data final da validade no formato AAAA-MM-DD (hoje é ${today}) ou vazio. Não invente nada.`,
    prompt: text.slice(0, 60000),
    schema: PARSE_SCHEMA,
    maxTokens: 16000,
  });
  return res.items.filter((i) => i.name && i.price > 0);
}

async function testAI(settings) {
  const res = await callJSON(settings, {
    system: 'Responda em JSON.',
    prompt: 'Diga "ok".',
    schema: { type: 'object', properties: { ok: { type: 'string' } }, required: ['ok'], additionalProperties: false },
    maxTokens: 1000,
  });
  return res;
}

module.exports = { generateCaptions, templateCaption, parseWithAI, testAI, brl, fmtDate };

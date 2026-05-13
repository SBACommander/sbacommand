/**
 * SBAcommand API — /api/chat
 *
 * Secure proxy between the frontend and Anthropic API.
 * Handles: rate limiting, input validation, API key protection, query logging.
 *
 * Deploy to Vercel. Required environment variable:
 *   ANTHROPIC_API_KEY=sk-ant-...
 *
 * Optional:
 *   IP_SALT=any-random-string   (anonymizes IPs in logs)
 */

import { checkRateLimit } from '../lib/rateLimit.js';
import { SYSTEM_PROMPT } from '../lib/systemPrompt.js';

const MODEL         = 'claude-sonnet-4-20250514';
const MAX_TOKENS    = 1000;
const MAX_MSG_LEN   = 2000;
const MAX_HISTORY   = 10;
const MAX_HIST_CHARS = 8000;

function getIP(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function json(res, status, body) {
  res.setHeader('Content-Type', 'application/json');
  res.status(status).json(body);
}

function sanitize(msg) {
  if (typeof msg !== 'object' || !msg) return null;
  const { role, content } = msg;
  if (!['user', 'assistant'].includes(role)) return null;
  if (typeof content !== 'string') return null;
  return { role, content: content.slice(0, MAX_MSG_LEN) };
}

function trimHistory(messages) {
  let trimmed = messages.slice(-MAX_HISTORY);
  let total = trimmed.reduce((s, m) => s + m.content.length, 0);
  while (total > MAX_HIST_CHARS && trimmed.length > 1) {
    total -= trimmed[0].content.length;
    trimmed = trimmed.slice(1);
  }
  return trimmed;
}

function hashIP(ip) {
  const salt = process.env.IP_SALT || 'sbacommand-salt';
  const str = ip + salt;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

async function logQuery({ ipHash, questionLen, responseLen, sources }) {
  const entry = {
    timestamp: new Date().toISOString(),
    ip_hash: ipHash,
    question_length: questionLen,
    response_length: responseLen,
    sources_used: sources,
  };
  // Phase 2: replace with Supabase insert
  // await supabase.from('query_logs').insert(entry);
  console.log('[SBAcommand query]', JSON.stringify(entry));
}

export default async function handler(req, res) {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(200).end();
  }

  res.setHeader('Access-Control-Allow-Origin', '*');

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return json(res, 500, { error: 'Server configuration error.' });

  // Rate limiting
  const ip = getIP(req);
  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', rate.retryAfter);
    return json(res, 429, { error: rate.reason, retryAfter: rate.retryAfter });
  }

  // Input validation
  const { messages } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0)
    return json(res, 400, { error: 'Invalid request: messages array required.' });

  const sanitized = messages.map(sanitize).filter(Boolean);
  if (!sanitized.length)
    return json(res, 400, { error: 'Invalid request: no valid messages.' });
  if (sanitized[sanitized.length - 1].role !== 'user')
    return json(res, 400, { error: 'Last message must be from user.' });

  const trimmed = trimHistory(sanitized);
  const lastQ = trimmed[trimmed.length - 1].content;

  // Call Anthropic
  let resp;
  try {
    resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'prompt-caching-2024-07-31',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: trimmed,
      }),
    });
  } catch (e) {
    console.error('Network error:', e);
    return json(res, 502, { error: 'Could not reach AI service. Please try again.' });
  }

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    return json(res, 502, { error: err?.error?.message || `AI service error (${resp.status}).` });
  }

  const data = await resp.json();
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  if (!text) return json(res, 502, { error: 'AI returned an empty response. Please try again.' });

  // Log query (non-blocking)
  logQuery({
    ipHash: hashIP(ip),
    questionLen: lastQ.length,
    responseLen: text.length,
    sources: (text.match(/SOURCES_USED:\s*([^\n]+)/)?.[1] || '').trim(),
  }).catch(console.error);

  return json(res, 200, { content: text, usage: data.usage || null });
}

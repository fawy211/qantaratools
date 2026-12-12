'use strict';

const MAX_BODY_BYTES = 16 * 1024;

function safeOrigin(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const parsed = new URL(value);
    return parsed.origin;
  } catch {
    return '';
  }
}

function safePath(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const parsed = new URL(value);
    return parsed.pathname.slice(0, 256);
  } catch {
    return '';
  }
}

function summarize(report) {
  const item = report && typeof report === 'object' ? report : {};
  const body = item['csp-report'] && typeof item['csp-report'] === 'object'
    ? item['csp-report']
    : item;

  return {
    document: safePath(body['document-uri'] || body.documentURL),
    blockedOrigin: safeOrigin(body['blocked-uri'] || body.blockedURL),
    violatedDirective: String(body['violated-directive'] || body.effectiveDirective || '').slice(0, 120),
    effectiveDirective: String(body['effective-directive'] || body.effectiveDirective || '').slice(0, 120),
    disposition: String(body.disposition || 'report').slice(0, 32)
  };
}

async function readRawBody(req) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error('Payload too large');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString('utf8');
}

function parsePayload(value) {
  if (Buffer.isBuffer(value)) value = value.toString('utf8');

  if (typeof value === 'string') {
    if (Buffer.byteLength(value, 'utf8') > MAX_BODY_BYTES) {
      const error = new Error('Payload too large');
      error.statusCode = 413;
      throw error;
    }
    try {
      value = JSON.parse(value);
    } catch {
      const error = new Error('Invalid JSON');
      error.statusCode = 400;
      throw error;
    }
  }

  if (!value || typeof value !== 'object') {
    const error = new Error('Invalid report payload');
    error.statusCode = 400;
    throw error;
  }

  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
    const error = new Error('Payload too large');
    error.statusCode = 413;
    throw error;
  }

  return value;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const length = Number(req.headers['content-length'] || 0);
  if (length > MAX_BODY_BYTES) return res.status(413).end();

  try {
    // Vercel's built-in parser handles application/json, but CSP reports may
    // arrive as application/csp-report or application/reports+json. Those
    // content types can leave req.body empty, so read the raw stream instead.
    let input = req.body;
    if (input === undefined || input === null || input === '') {
      input = await readRawBody(req);
    }

    const payload = parsePayload(input);
    const reports = Array.isArray(payload) ? payload.slice(0, 20) : [payload];

    for (const report of reports) {
      console.info('[csp-report]', JSON.stringify(summarize(report)));
    }

    return res.status(204).end();
  } catch (error) {
    return res.status(error.statusCode === 413 ? 413 : 400).end();
  }
};

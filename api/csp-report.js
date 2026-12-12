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

module.exports = (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const length = Number(req.headers['content-length'] || 0);
  if (length > MAX_BODY_BYTES) return res.status(413).end();

  let payload = req.body;
  if (typeof payload === 'string') {
    if (Buffer.byteLength(payload, 'utf8') > MAX_BODY_BYTES) return res.status(413).end();
    try {
      payload = JSON.parse(payload);
    } catch {
      return res.status(400).end();
    }
  }

  if (!payload || typeof payload !== 'object') return res.status(400).end();

  // Vercel may parse JSON into an object before invoking the handler, so
  // enforce the limit on the parsed representation as well as raw strings.
  let serialized;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    return res.status(400).end();
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) return res.status(413).end();

  const reports = Array.isArray(payload) ? payload.slice(0, 20) : [payload];
  for (const report of reports) {
    console.info('[csp-report]', JSON.stringify(summarize(report)));
  }

  return res.status(204).end();
};

'use strict';

const MAX_BODY_BYTES = 16 * 1024;

function safeOrigin(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const parsed = new URL(value);
    return parsed.origin;
  } catch {
    return value.slice(0, 80);
  }
}

function extractReports(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (payload['csp-report']) return [payload['csp-report']];
  if (payload.type === 'csp-violation') return [payload];
  if (Array.isArray(payload.reports)) {
    return payload.reports.map(item => item && item.body ? item.body : item);
  }
  return [];
}

module.exports = function cspReportHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  let payload = req.body;
  if (typeof payload === 'string') {
    if (Buffer.byteLength(payload, 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).end();
    }
    try {
      payload = JSON.parse(payload);
    } catch {
      return res.status(400).end();
    }
  } else if (payload !== undefined) {
    let serialized;
    try {
      serialized = JSON.stringify(payload);
    } catch {
      return res.status(400).end();
    }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).end();
    }
  }

  const reports = extractReports(payload).slice(0, 20);
  for (const report of reports) {
    if (!report || typeof report !== 'object') continue;
    const summary = {
      type: 'csp-report',
      effectiveDirective: String(report['effective-directive'] || report.effectiveDirective || report['violated-directive'] || 'unknown').slice(0, 100),
      disposition: String(report.disposition || 'report').slice(0, 30),
      blockedOrigin: safeOrigin(report['blocked-uri'] || report.blockedURL || report.blockedURL),
      sourceOrigin: safeOrigin(report['source-file'] || report.sourceFile)
    };
    console.log(JSON.stringify(summary));
  }

  return res.status(204).end();
};

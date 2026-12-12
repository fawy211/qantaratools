#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

function fail(message) {
  console.error('FAIL: ' + message);
  process.exitCode = 1;
}

const root = path.join(__dirname, '..');
const configPath = path.join(root, 'vercel.json');
let config;
try {
  config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (error) {
  console.error('FAIL: Could not read valid vercel.json: ' + error.message);
  process.exit(1);
}

const rules = Array.isArray(config.headers) ? config.headers : [];
const siteWideRule = rules.find(rule => rule.source === '/(.*)');
if (!siteWideRule) {
  fail('A site-wide headers rule for /(.*) is missing.');
  process.exit(1);
}

const headers = new Map(
  (siteWideRule.headers || []).map(header => [
    String(header.key || '').toLowerCase(),
    String(header.value || '')
  ])
);

const requiredHeaders = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()'
};

for (const [name, expected] of Object.entries(requiredHeaders)) {
  if (headers.get(name) !== expected) {
    fail(name + ' must be exactly "' + expected + '".');
  } else {
    console.log('PASS: ' + name);
  }
}

const csp = headers.get('content-security-policy-report-only');
if (!csp) {
  fail('Content-Security-Policy-Report-Only is missing.');
} else {
  const directives = new Map();
  for (const part of csp.split(';')) {
    const tokens = part.trim().split(' ').filter(Boolean);
    if (!tokens.length) continue;
    const name = tokens.shift().toLowerCase();
    if (directives.has(name)) fail('CSP directive "' + name + '" is duplicated.');
    directives.set(name, tokens);
  }

  const requiredDirectives = {
    'default-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'"]
  };

  for (const [name, expectedTokens] of Object.entries(requiredDirectives)) {
    const actual = directives.get(name) || [];
    if (!expectedTokens.every(token => actual.includes(token))) {
      fail('CSP directive ' + name + ' must include ' + expectedTokens.join(' ') + '.');
    } else {
      console.log('PASS: CSP ' + name);
    }
  }

  const scriptSources = directives.get('script-src') || [];
  if (!scriptSources.includes('https://pagead2.googlesyndication.com')) {
    fail('CSP script-src must allow the configured AdSense bootstrap origin.');
  } else {
    console.log('PASS: CSP includes the configured AdSense bootstrap origin');
  }

  const imageSources = directives.get('img-src') || [];
  if (!imageSources.includes('https://pagead2.googlesyndication.com')) {
    fail('CSP img-src must allow the observed AdSense image origin.');
  } else {
    console.log('PASS: CSP includes the observed AdSense image origin');
  }

  const connectionSources = directives.get('connect-src') || [];
  if (!connectionSources.includes('https://pagead2.googlesyndication.com')) {
    fail('CSP connect-src must allow the observed AdSense connection origin.');
  } else {
    console.log('PASS: CSP includes the observed AdSense connection origin');
  }

  const supabaseFunctionSources = directives.get('connect-src') || [];
  if (!supabaseFunctionSources.includes('https://gvkkmjthrhfnhcfhdasf.supabase.co')) {
    fail('CSP connect-src must allow the configured Supabase Edge Function origin.');
  } else {
    console.log('PASS: CSP includes the configured Supabase Edge Function origin');
  }

  const reportUri = directives.get('report-uri') || [];
  if (!reportUri.includes('/api/csp-report')) {
    fail('CSP report-uri must point to /api/csp-report.');
  } else {
    console.log('PASS: CSP report-uri is configured');
  }

  if (!fs.existsSync(path.join(root, 'api', 'csp-report.js'))) {
    fail('CSP report endpoint api/csp-report.js is missing.');
  } else {
    console.log('PASS: CSP report endpoint exists');
  }

  if (csp.includes('*')) {
    fail('CSP must not contain a wildcard source.');
  }

  const enforced = headers.get('content-security-policy');
  if (enforced) {
    fail('Do not enable enforcing CSP until Report-Only violations have been reviewed.');
  } else {
    console.log('PASS: CSP remains Report-Only pending browser-violation review');
  }
}

if (process.exitCode) {
  console.error('Security header configuration validation failed.');
} else {
  console.log('Security header configuration validation passed.');
}

#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const site = 'https://www.qantaratools.com';
const tools = JSON.parse(fs.readFileSync(path.join(root, 'tool-pages.json'), 'utf8'));
const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
const errors = [];
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
const expected = new Set();

const add = value => expected.add(value);
const staticPages = ['about-us', 'contact', 'faq', 'privacy', 'terms'];

add(site + '/');
for (const tool of tools) add(site + '/tools/' + tool.id + '/');
for (const page of ['about-us.html', 'faq.html', 'contact.html', 'privacy.html', 'terms.html']) add(site + '/' + page);

for (const locale of ['de', 'fr', 'es']) {
  add(site + '/' + locale + '/');
  for (const tool of tools) add(site + '/' + locale + '/tools/' + tool.id + '/');
  for (const page of staticPages) add(site + '/' + locale + '/' + page + '/');
}

add(site + '/?locale=ar');
for (const tool of tools) add(site + '/tools/' + tool.id + '/?locale=ar');
for (const page of staticPages) add(site + '/ar/' + page + '/');

if (!sitemap.startsWith('<?xml')) errors.push('Missing XML declaration.');
if (!sitemap.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"')) errors.push('Missing Sitemap protocol namespace.');
if (urls.length !== new Set(urls).size) errors.push('Duplicate <loc> entries found.');
if (urls.length !== expected.size) errors.push('Expected ' + expected.size + ' URLs, found ' + urls.length + '.');

for (const url of urls) {
  let parsed;
  try { parsed = new URL(url); } catch { errors.push('Invalid URL: ' + url); continue; }
  if (parsed.origin !== site) errors.push('Unexpected host or protocol: ' + url);
  if (/localhost|127\.0\.0\.1/i.test(url)) errors.push('Localhost URL: ' + url);
  if (!expected.has(url)) errors.push('Unexpected sitemap URL: ' + url);

  let relative;
  if (parsed.searchParams.get('locale') === 'ar') {
    relative = parsed.pathname === '/' ? 'index.html' : parsed.pathname.replace(/^\//, '') + 'index.html';
  } else {
    relative = parsed.pathname === '/' ? 'index.html' : parsed.pathname.replace(/^\//, '') + (parsed.pathname.endsWith('/') ? 'index.html' : '');
    if (parsed.pathname.endsWith('.html')) relative = parsed.pathname.replace(/^\//, '');
  }
  if (!fs.existsSync(path.join(root, relative))) errors.push('Sitemap URL has no generated page: ' + url + ' (' + relative + ')');
}

for (const url of expected) if (!urls.includes(url)) errors.push('Missing expected URL: ' + url);
if (/<lastmod>/.test(sitemap)) errors.push('Remove stale or unverified lastmod values; only emit dates backed by actual page modification data.');

if (errors.length) {
  console.error('Sitemap validation failed (' + errors.length + ' issue(s)):');
  for (const error of errors.slice(0, 50)) console.error('- ' + error);
  if (errors.length > 50) console.error('- ... and ' + (errors.length - 50) + ' more');
  process.exitCode = 1;
} else {
  console.log('Sitemap validation passed: ' + urls.length + ' unique, expected, same-origin URLs; all generated page files exist.');
}

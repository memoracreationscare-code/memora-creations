'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const glob = d => fs.readdirSync(d).filter(f => f.endsWith('.html')).map(f => d + '/' + f);

test('every page has a title, viewport and favicon', () => {
  for (const f of [...glob('frontend'), ...glob('admin'), 'index.html', '404.html']) {
    const s = fs.readFileSync(f, 'utf8');
    assert.match(s, /<title>/, f + ' title');
    assert.match(s, /name="viewport"/, f + ' viewport');
    assert.match(s, /rel="(shortcut )?icon"|favicon/, f + ' favicon');
  }
});

test('every page that search engines can index has description and share image', () => {
  for (const f of [...glob('frontend'), 'index.html']) {
    const s = fs.readFileSync(f, 'utf8');
    if (/name="robots" content="[^"]*noindex/.test(s)) continue;
    assert.match(s, /name="description"/, f + ' description');
    assert.match(s, /og:image/, f + ' og:image');
  }
});

test('no <img> without alt in static pages', () => {
  for (const f of [...glob('frontend'), 'index.html']) {
    const imgs = fs.readFileSync(f, 'utf8').match(/<img\b[^>]*>/g) || [];
    imgs.forEach(t => assert.match(t, /\balt=/, f + ' ' + t.slice(0, 60)));
  }
});

test('signup honeypot is on the form and checked by the server', () => {
  assert.match(fs.readFileSync('frontend/signup.html', 'utf8'), /name="companyWebsite"/);
  assert.match(fs.readFileSync('backend/controllers/authController.js', 'utf8'), /req\.body\.companyWebsite/);
});

test('https safety net and readable grey text', () => {
  assert.match(fs.readFileSync('frontend/js/app.js', 'utf8'), /location\.protocol === 'http:'/);
  assert.match(fs.readFileSync('frontend/css/style.css', 'utf8'), /--muted:#6a645e/);
});

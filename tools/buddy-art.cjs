#!/usr/bin/env node
/* Builds a standing, whole-body picture of each buddy whose Twemoji artwork
   is only a face. It draws the same body the buddy has on the Adventure trail
   (adventure-avatar.js) and places the face on top, so the Journal, settings
   and Simple timer show the same animal as the trail.

   Usage: node tools/buddy-art.cjs [outDir]
   Writes <outDir>/<id>.svg with a generous viewBox. Run
   tools/crop-buddy-art.py afterwards to trim each picture to its content. */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.resolve(process.argv[2] || path.join(root, 'animals', 'full'));

/* A tiny SVG DOM: enough for adventure-avatar.js to build into. */
class Node {
  constructor(tag) { this.tag = tag; this.attrs = new Map(); this.children = []; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  appendChild(child) {
    if (child.parent) child.parent.children = child.parent.children.filter(c => c !== child);
    child.parent = this; this.children.push(child); return child;
  }
  replaceChildren(...nodes) { this.children = []; nodes.forEach(n => this.appendChild(n)); }
}
global.window = {};
global.document = { createElementNS: (_, tag) => new Node(tag) };
global.performance = { now: () => 0 };
require(path.join(root, 'adventure-avatar.js'));
const avatar = global.window.BB_AVATAR;

const escape = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function faceMarkup(file, x, y) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const inner = source.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return `<svg x="${x}" y="${y}" width="64" height="64" viewBox="0 0 36 36">${inner}</svg>`;
}
function serialize(node, id) {
  // Standing still hides the walking body; leave it out of the saved picture.
  if (node.getAttribute('display') === 'none') return '';
  if (node.tag === 'image') return faceMarkup(node.getAttribute('href') || 'animals/' + id + '.svg', node.getAttribute('x'), node.getAttribute('y'));
  const attrs = [...node.attrs].filter(([name]) => name !== 'class' && name !== 'display')
    .map(([name, value]) => ` ${name}="${escape(value)}"`).join('');
  return `<${node.tag}${attrs}>${node.children.map(child => serialize(child, id)).join('')}</${node.tag}>`;
}

fs.mkdirSync(outDir, { recursive: true });
for (const id of avatar.faces) {
  const group = new Node('g');
  const head = new Node('image');
  const rig = avatar.build(group, id, head);
  rig.pose(0, false); // standing still, feet on y = 0
  const body = serialize(group, id);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -260 320 280">${body}</svg>\n`;
  fs.writeFileSync(path.join(outDir, id + '.svg'), svg);
}
console.log('Wrote ' + avatar.faces.length + ' buddies to ' + path.relative(process.cwd(), outDir));

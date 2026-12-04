#!/usr/bin/env node
/** Pont MCP stdio -> endpoint HTTP de Laut. Aucun journal ni secret sur stdout. */
import { createInterface } from 'node:readline';

const token = process.env.LAUT_MCP_TOKEN;
let url;
try {
  url = new URL(process.env.LAUT_MCP_URL ?? 'http://127.0.0.1:8080/mcp');
  if (url.pathname !== '/mcp' || url.search || url.hash || url.username || url.password) throw Error();
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw Error();
} catch {
  console.error('LAUT_MCP_URL doit être une URL HTTPS /mcp, ou HTTP sur localhost.'); process.exit(1);
}
if (!token?.startsWith('laut_mcp_')) {
  console.error('Définir LAUT_MCP_TOKEN avec un accès créé dans Profil > Réglages > Connecter une IA.'); process.exit(1);
}
let version;
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
// Ordre conservé : initialize précède notifications/initialized et les appels suivants.
let queue = Promise.resolve();
async function forward(line) {
  let message;
  try { message = JSON.parse(line); } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); return;
  }
  const hasId = Object.hasOwn(message ?? {}, 'id');
  try {
    if (Buffer.byteLength(line) > 65536) throw Error('Requête trop grande');
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(version && { 'MCP-Protocol-Version': version }) },
      body: line,
    });
    if (!response.ok) throw Error(`Laut MCP HTTP ${response.status}`);
    if (response.status === 202 || response.status === 204) return;
    const result = await response.json();
    if (message.method === 'initialize' && result.result?.protocolVersion) version = result.result.protocolVersion;
    if (hasId) process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    // Ne jamais inclure les en-têtes ou le corps de la requête dans une erreur.
    if (hasId) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32603, message: error.message } }) + '\n');
    else console.error('Une notification MCP n’a pas pu être transmise à Laut.');
  }
}
input.on('line', (line) => { if (line.trim()) queue = queue.then(() => forward(line)); });
input.on('close', () => { void queue; });

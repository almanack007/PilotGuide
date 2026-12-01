import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { workflows } from '../extension/knowledge/catalog.mjs';

const host = '127.0.0.1';
const port = Number(process.env.PILOTGUIDE_PORT || 8787);
const {
  AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY, AZURE_OPENAI_DEPLOYMENT,
  DEEPGRAM_API_KEY, PILOTGUIDE_EXTENSION_ID,
} = process.env;
const azureEndpoint = /^https:\/\/[a-z0-9-]+\.(?:openai\.azure\.com|services\.ai\.azure\.com)\/?$/i.test(AZURE_OPENAI_ENDPOINT ?? '')
  ? AZURE_OPENAI_ENDPOINT.replace(/\/$/, '') + '/openai/v1/responses' : null;
const guideOptions = Object.entries(workflows).map(([id, item]) => id + ': ' + item.intent).join('\n');
const permittedOrigin = /^[a-p]{32}$/.test(PILOTGUIDE_EXTENSION_ID ?? '')
  ? 'chrome-extension://' + PILOTGUIDE_EXTENSION_ID : null;
const routing = Boolean(permittedOrigin && azureEndpoint && AZURE_OPENAI_API_KEY && AZURE_OPENAI_DEPLOYMENT);
const transcription = Boolean(permittedOrigin && DEEPGRAM_API_KEY);
const packageUrl = new URL('../PilotGuide-Chrome-0.3.0.zip', import.meta.url);

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      throw Object.assign(new Error('Body too large'), { status: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function provider(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Object.assign(new Error('Provider unavailable'), { status: 502 });
  return response.json();
}

async function route(request, response) {
  const content = JSON.parse((await readBody(request, 4096)).toString());
  const question = content?.question;
  if (typeof question !== 'string' || !question.trim() || question.length > 300) {
    return json(response, 400, { error: 'Enter a question up to 300 characters.' });
  }
  const result = await provider(azureEndpoint, {
    method: 'POST',
    headers: { 'api-key': AZURE_OPENAI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: AZURE_OPENAI_DEPLOYMENT,
      store: false,
      instructions: 'Return only one supported workflow ID or unsupported. Require an unambiguous draft creation request. Reject send, approval, edit, deletion and unrelated requests.\n' + guideOptions,
      input: question,
      max_output_tokens: 64,
    }),
  });
  const label = result.output?.flatMap((item) => item.type === 'message' ? item.content ?? [] : [])
    .find((part) => part.type === 'output_text')?.text?.trim();
  json(response, 200, { guide: Object.hasOwn(workflows, label ?? '') ? label : null });
}

async function transcribe(request, response, language) {
  if (!['en', 'hi', 'mr'].includes(language) || request.headers['content-type'] !== 'audio/webm') {
    return json(response, 400, { error: 'Expected WebM audio in English, Hindi or Marathi.' });
  }
  const audio = await readBody(request, 1024 * 1024);
  if (!audio.length) return json(response, 400, { error: 'Empty recording.' });
  const query = new URLSearchParams({ model: 'nova-3', language: language === 'en' ? 'en-IN' : language, smart_format: 'true' });
  const result = await provider('https://api.deepgram.com/v1/listen?' + query, {
    method: 'POST',
    headers: { Authorization: 'Token ' + DEEPGRAM_API_KEY, 'Content-Type': 'audio/webm' },
    body: audio,
  });
  json(response, 200, { transcript: result.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '' });
}

const server = createServer(async (request, response) => {
  if (request.headers.host !== host + ':' + port) return json(response, 403, { error: 'Invalid host' });
  const url = new URL(request.url, 'http://' + host);
  const origin = request.headers.origin;
  if (origin && origin === permittedOrigin) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (request.method === 'OPTIONS' && origin && origin === permittedOrigin) {
    response.writeHead(204).end();
    return;
  }
  try {
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/style.css')) {
      const html = url.pathname === '/';
      const asset = await readFile(new URL(html ? '../docs/index.html' : '../docs/style.css', import.meta.url));
      response.writeHead(200, { 'Content-Type': html ? 'text/html; charset=utf-8' : 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(asset);
    }
    if (request.method === 'GET' && url.pathname === '/download') {
      const archive = await readFile(packageUrl).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (!archive) {
        response.writeHead(302, { Location: 'https://github.com/almanack007/PilotGuide/archive/refs/heads/main.zip' });
        return response.end();
      }
      response.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="PilotGuide-Chrome-0.3.0.zip"' });
      return response.end(archive);
    }
    if (request.method === 'GET' && url.pathname === '/health') {
      return json(response, 200, { routing, transcription });
    }
    if (request.method !== 'POST' || !origin || origin !== permittedOrigin) {
      return json(response, 403, { error: 'Extension origin is not authorized.' });
    }
    if (url.pathname === '/api/route' && routing) return await route(request, response);
    if (url.pathname === '/api/transcribe' && transcription) {
      return await transcribe(request, response, url.searchParams.get('language'));
    }
    json(response, 503, { error: 'Provider is not configured.' });
  } catch (error) {
    if (!response.headersSent && !response.destroyed) {
      const status = error.status || (error instanceof SyntaxError ? 400 : 502);
      json(response, status, { error: 'Request could not be completed.' });
    }
  }
});
server.requestTimeout = 30000;
server.listen(port, host, () => console.log('PilotGuide listening at http://' + host + ':' + port));

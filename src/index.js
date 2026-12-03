// Couchmate server
// - The room: one shared playback that every app follows (room.js).
// - Favourites, history, reminders and new-episode checks for the whole room.
// - Plugins provide everything that is shown and played (plugins.js, plugins/PLUGINS.md).
// - The admin panel at /admin and the download page at /download (admin.js).

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { installLogCapture, setLogSecrets } from './logbuf.js';
import { Settings } from './settings.js';
import { History } from './history.js';
import { Favorites } from './favorites.js';
import { Reminders } from './reminders.js';
import { PluginHost } from './plugins.js';
import { Streams } from './streams.js';
import { Room } from './room.js';
import { Translator } from './i18n.js';
import { createEngine } from './translate-engine.js';
import { MenuLayout } from './menu.js';
import { FavoriteGroupOrder } from './favgroups.js';
import { createAdmin } from './admin.js';
import { json, readJson, clean, str, SAFE_ID, ITEM_ID } from './util.js';

installLogCapture();

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const env = process.env;
const cfg = {
  port: Number(env.PORT || 8787),
  dataDir: env.DATA_DIR || path.join(process.cwd(), 'data'),
  cacheDir: env.CACHE_DIR || path.join(os.tmpdir(), 'couchmate-cache'),
};
fs.mkdirSync(cfg.dataDir, { recursive: true });
fs.mkdirSync(cfg.cacheDir, { recursive: true });
// Leftovers from earlier runs (only the contents – the folder may be a Docker volume).
for (const f of fs.readdirSync(cfg.cacheDir)) fs.rmSync(path.join(cfg.cacheDir, f), { recursive: true, force: true });

const settings = new Settings(path.join(cfg.dataDir, 'settings.json'));
const pin = () => str(settings.get('pin'));
const updateSecrets = () => setLogSecrets([pin(), encodeURIComponent(pin())]);
updateSecrets();

const history = new History(path.join(cfg.dataDir, 'history.json'));
const favorites = new Favorites(path.join(cfg.dataDir, 'favorites.json'));
const reminders = new Reminders(path.join(cfg.dataDir, 'reminders.json'));
const menuLayout = new MenuLayout(path.join(cfg.dataDir, 'menu.json'), { coreRoles: () => plugins.coreRoles() });
const favoriteGroupOrder = new FavoriteGroupOrder(path.join(cfg.dataDir, 'favorite-groups.json'));
const translator = new Translator(path.join(cfg.dataDir, 'translations.json'), {
  engine: null, // set below once the translation engine has started
  enabled: () => Boolean(settings.get('translation')),
});
createEngine({ dataDir: cfg.dataDir }).then((engine) => { translator.engine = engine; }).catch((e) => console.warn('[translate]', e.message));

// The room and the plugins need each other: plugins control the room, the room plays from plugins.
const roomApi = {};
const plugins = new PluginHost({
  dir: path.join(cfg.dataDir, 'plugins'),
  coreDir: path.join(ROOT, 'core-plugins'),
  stateFile: path.join(cfg.dataDir, 'plugins.json'),
  dataDir: path.join(cfg.dataDir, 'plugin-data'),
  cacheDir: cfg.cacheDir,
  room: roomApi,
});
const streams = new Streams({ plugins });
const room = new Room({ settings, plugins, streams, history, favorites, favoriteGroupOrder, reminders, translator, roomFile: path.join(cfg.dataDir, 'room.json') });
Object.assign(roomApi, room.api());
// What built-in plugins (core-plugins/) can use: the room's lists, search across all plugins and other plugins' data.
plugins.coreApi = {
  ...room.coreApi(),
  search: (q, ctx = { lang: 'en' }, only = null) => searchAll(clean(q, 100), ctx, only ? String(only) : null),
  // The plugins that search, in the menu's order – so a search view can show each one's results as they come.
  searchPlugins: () => searchablePlugins().map((id) => ({ id, name: plugins.plugins.get(id)?.meta?.name || id })),
  data: (pluginId, name, params = {}, ctx = { lang: 'en' }) => (plugins.has(String(pluginId), 'data')
    ? plugins.call(String(pluginId), 'data', [String(name), params, ctx], 30000)
    : Promise.resolve(null)),
  viewChanged: (pluginId) => room.broadcast({ type: 'view_changed', plugin: pluginId }),
};

plugins.onChange(() => {
  room.pluginsChanged();
  room.broadcast({ type: 'menu_changed' }); // the apps reload their menu straight away
});

// A corrected translation: the apps drop what they kept for that language and fetch it again.
translator.onChange((lang) => room.broadcast({ type: 'translations_changed', lang }));
translator.onTranslated((lang) => room.textsTranslated(lang));

const admin = createAdmin({
  dataDir: cfg.dataDir, settings, plugins, room, roomApi, favorites, reminders, history, menuLayout, favoriteGroupOrder, translator, version: VERSION,
  menuChanged: () => room.broadcast({ type: 'menu_changed' }),
});

settings.onChange((changed) => {
  if (changed.includes('pin')) {
    updateSecrets();
    room.disconnectAll(4001, 'The PIN code has changed');
  }
});

// ---------------------------------------------------------------- access

/** null = ok, otherwise [status, error, code]. The apps cannot connect until a PIN is set in the admin panel. */
function pinCheck(given) {
  if (!pin()) return [503, 'The server is not set up yet. Set a PIN code in the admin panel.', 'setup'];
  const a = Buffer.from(str(given));
  const b = Buffer.from(pin());
  if (a.length !== b.length || !timingSafeEqual(a, b)) return [401, 'Wrong PIN code', 'pin'];
  return null;
}
const givenPin = (req, url) => url.searchParams.get('pin') ?? req.headers['x-pin'];

// ---------------------------------------------------------------- responses for the apps

/** Translates a response into the device's language (waits a moment for new translations). */
async function localized(res, url, body) {
  const lang = Translator.normalize(url.searchParams.get('lang'));
  if (translator.pending(body, lang)) {
    translator.localize(body, lang); // queues the missing texts
    await translator.settle(1500);
  }
  json(res, 200, translator.localize(body, lang));
}

const ctxOf = (url) => ({ lang: Translator.normalize(url.searchParams.get('lang')) || 'en' });

/** Search every plugin at once (those that do not answer within 8 s are skipped). */
function searchablePlugins() {
  return [...new Set(plugins.menu().map((m) => m.plugin))].filter((id) => plugins.has(id, 'search'));
}

/** Every plugin's results – or just [only]'s. */
async function searchAll(q, ctx, only = null) {
  if (str(q).trim().length < 2) return [];
  const list = searchablePlugins().filter((id) => !only || id === only);
  const results = await Promise.all(list.map(async (id) => {
    try {
      // 15 s: YouTube's searches go through yt-dlp and take a few seconds each.
      const sections = plugins.searchResults(id, await plugins.call(id, 'search', [q, ctx], 15000));
      return sections.length ? { plugin: id, name: plugins.plugins.get(id)?.meta?.name || id, sections } : null;
    } catch (e) {
      console.warn(`[search] ${id}: ${e.message}`);
      return null;
    }
  }));
  return results.filter(Boolean);
}

/** Lazy data for a screen. Known names are checked so the apps can rely on their shape. */
/** Query parameters for a plugin (without the PIN and language). */
const paramsOf = (url) => Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'pin' && k !== 'lang').map(([k, v]) => [k, v.slice(0, 2000)]));

async function pluginData(id, name, url) {
  const params = paramsOf(url);
  const d = await plugins.call(id, 'data', [name, params, ctxOf(url)], 30000);
  if (name === 'group') return { message: d?.message ?? null, items: plugins.items(id, Array.isArray(d) ? d : d?.items, 5000) };
  if (name === 'channels') return plugins.items(id, Array.isArray(d) ? d : d?.items, 5000);
  if (name === 'guide') return plugins.programmes(Array.isArray(d) ? d : d?.programmes);
  if (name === 'epg') {
    const out = {};
    for (const [k, v] of Object.entries(d && typeof d === 'object' ? d : {}).slice(0, 2000)) {
      const list = plugins.programmes(v, 6);
      if (list.length) out[k] = list;
    }
    return out;
  }
  return d ?? null;
}

// ---------------------------------------------------------------- HTTP

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    // For scripts on the server (e.g. updating it only when nobody is in): how many apps are connected.
    if (p === '/health') return json(res, 200, { ok: true, connected: room.members().length });
    if (p === '/' && req.method === 'GET') { res.writeHead(302, { location: '/download' }); return res.end(); }
    // What the app's connect screen asks first (no PIN needed).
    if (p === '/api/info') return json(res, 200, { app: 'Couchmate', name: settings.get('serverName') || 'Couchmate', version: VERSION, ready: Boolean(pin()) });
    if (await admin.handle(req, res, p)) return;

    // Plugin endpoints: /plugins/<id>/… – PIN, admin login or public, as the plugin chose.
    if (p.startsWith('/plugins/')) {
      const hit = plugins.findRoute(req.method, p);
      if (!hit) return json(res, 404, { error: 'Not found' });
      if (hit.route.auth === 'admin' && !admin.isAdmin(req)) return json(res, 401, { error: 'Log in to the admin panel first' });
      if (hit.route.auth === 'pin') {
        const bad = pinCheck(givenPin(req, url));
        if (bad && !admin.isAdmin(req)) return json(res, bad[0], { error: bad[1], code: bad[2] });
      }
      return await hit.route.handler(req, res, { path: hit.rest, query: url.searchParams });
    }

    const bad = pinCheck(givenPin(req, url));
    if (bad) return json(res, bad[0], { error: bad[1], code: bad[2] });

    let m;
    if (p === '/api/auth') return json(res, 200, { ok: true, name: settings.get('serverName') || 'Couchmate' });
    if (p === '/api/menu') {
      // Apps that can draw a plugin's search page say so (caps=search); it goes first, above the admin's order.
      const caps = new Set(str(url.searchParams.get('caps')).split(','));
      const search = caps.has('search') ? plugins.searchEntry() : null;
      return localized(res, url, [...(search ? [search] : []), ...menuLayout.apply(plugins.menu())]);
    }
    // A plugin's own action from a view ({ call: 'name', params }): POST /api/call/<plugin>/<name> with the params.
    if ((m = p.match(/^\/api\/call\/([a-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,32})$/)) && req.method === 'POST') {
      if (!plugins.has(m[1], 'call')) return json(res, 404, { error: 'No such action' });
      const params = Object.fromEntries(Object.entries((await readJson(req, 20_000)) || {}).map(([k, v]) => [String(k).slice(0, 64), str(v).slice(0, 2000)]).slice(0, 40));
      const d = await plugins.call(m[1], 'call', [m[2], params, ctxOf(url)], 30000);
      return localized(res, url, { ok: true, notice: d?.notice ?? null });
    }
    // A view a plugin built from building blocks: /api/view/<plugin>/<view id>?<params>.
    if ((m = p.match(/^\/api\/view\/([a-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,32})$/))) {
      if (!plugins.has(m[1], 'view')) return json(res, 404, { error: 'No such view' });
      return localized(res, url, plugins.view(m[1], await plugins.call(m[1], 'view', [m[2], paramsOf(url), ctxOf(url)], 30000)));
    }
    if ((m = p.match(/^\/api\/data\/([a-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,32})$/))) {
      if (!plugins.has(m[1], 'data')) return json(res, 404, { error: 'No such data' });
      return localized(res, url, await pluginData(m[1], m[2], url));
    }
    if (p === '/api/search') return localized(res, url, await searchAll(clean(url.searchParams.get('q'), 100), ctxOf(url)));
    if (p === '/api/history') return json(res, 200, history.list());
    if (p === '/api/favorites') return json(res, 200, favorites.list());
    if (p === '/api/reminders') return json(res, 200, reminders.list());
    if (p === '/api/state') return localized(res, url, { state: room.state, members: room.members() });
    // Remote control without joining the room (e.g. Home Assistant): play, pause, toggle, next, stop, seek.
    if (p === '/api/control' && req.method === 'POST') {
      const b = await readJson(req, 2000);
      const by = clean(b.by, 40) || 'Home Assistant';
      let ok = true;
      switch (str(b.action)) {
        case 'play': room.play(by); break;
        case 'pause': room.pause(by); break;
        case 'toggle': room.toggle(by); break;
        case 'next': ok = await room.skip(by); break;
        case 'previous': ok = await room.previous(by); break;
        case 'play_item': ok = await room.playFromQueue(by, b.id); break;
        case 'stop': room.stop(by); break;
        case 'seek': room.seek(by, b.position); break;
        default: return json(res, 400, { error: 'Unknown action' });
      }
      return json(res, 200, { ok });
    }
    // What plays now, with the position worked out on the server – for remotes that only poll.
    if (p === '/api/now') return localized(res, url, room.now());
    // The playlist of what plays now (null when there is none).
    if (p === '/api/queue') return localized(res, url, await room.queue());
    // Get an item's stream ready in the background (e.g. the one focused in the queue), so it starts quickly
    // if it is picked: /api/prepare/<plugin>?id=<id>. Answers at once.
    if ((m = p.match(/^\/api\/prepare\/([a-z0-9_-]{1,64})$/))) {
      const id = str(url.searchParams.get('id'));
      if (!plugins.has(m[1], 'resolve') || !ITEM_ID.test(id)) return json(res, 404, { error: 'Nothing to prepare' });
      streams.prepare(m[1], id);
      return json(res, 202, { ok: true });
    }
    if ((m = p.match(/^\/api\/qualities\/([a-z0-9_-]{1,64})$/))) {
      return json(res, 200, await streams.qualities(m[1], str(url.searchParams.get('id')), url.searchParams));
    }
    // The apps' own UI strings: POST { texts: [...] } → { text: translation }.
    if (p === '/api/i18n' && req.method === 'POST') {
      const lang = Translator.normalize(url.searchParams.get('lang'));
      const texts = ((await readJson(req, 200_000)).texts || []).filter((t) => typeof t === 'string' && t.length <= 500).slice(0, 1000);
      if (lang) { translator.strings(texts, lang); await translator.settle(3000); }
      return json(res, 200, { lang: lang || 'en', translations: lang ? translator.strings(texts, lang) : {}, complete: !translator.pending(texts.map((t) => ({ $t: t })), lang) });
    }
    if ((m = p.match(/^\/stream\/([a-z0-9_-]{1,64})\/([^/]{1,500})$/))) {
      if (!SAFE_ID.test(m[1])) return json(res, 400, { error: 'Invalid plugin' });
      return streams.serve(req, res, m[1], decodeURIComponent(m[2]), url.searchParams);
    }
    json(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(`[http] ${p}:`, e.message);
    if (!res.headersSent) json(res, 502, { error: e.message });
    else res.destroy();
  }
});

// ---------------------------------------------------------------- WebSocket (the room)

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') return socket.destroy();
  const bad = pinCheck(url.searchParams.get('pin'));
  if (bad) {
    socket.write(`HTTP/1.1 ${bad[0]} ${bad[0] === 401 ? 'Unauthorized' : 'Service Unavailable'}\r\nConnection: close\r\n\r\n`);
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => room.attach(ws));
});

// ---------------------------------------------------------------- start / stop

function shutdown() {
  room.shutdown();
  for (const s of [history, favorites, reminders, translator]) s.flush();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(cfg.port, async () => {
  console.log(`Couchmate ${VERSION} listening on port ${cfg.port}  (admin: /admin, downloads: /download)`);
  if (!admin.hasPassword()) console.warn('Open /admin in a browser to create the admin password.');
  if (!pin()) console.warn('No PIN code set yet – the apps cannot connect until you set one in the admin panel.');
  await plugins.loadAll().catch((e) => console.warn('[plugin]', e.message));
  // Automatic updates never happen while someone is in: they wait until the room has been empty for a minute –
  // unless developer mode is on (admin panel → Settings → Developer), for someone making plugins.
  plugins.busy = () => !settings.get('devMode') && room.occupied();
  room.onEmpty = () => plugins.installWaitingUpdates().catch((e) => console.warn('[plugins] update:', e.message));
  // New plugin versions on GitHub: a minute after starting, then every 6 hours (every 5 minutes in developer mode).
  const check = () => plugins.checkUpdates().catch((e) => console.warn('[plugins] update check:', e.message));
  setTimeout(check, 60 * 1000).unref?.();
  setInterval(check, 6 * 60 * 60 * 1000).unref?.();
  setInterval(() => { if (settings.get('devMode')) check(); }, 5 * 60 * 1000).unref?.();
  await room.restore();
});

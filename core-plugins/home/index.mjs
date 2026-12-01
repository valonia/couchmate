// Home: Search, Favorites and History for the apps' menu, drawn from views like any plugin's – so they change
// with the server instead of with the apps. Built into the server (core-plugins/home): it reads the room's
// favourites, history and reminders and searches every plugin through api.core.
//
// The menu entries carry the roles the apps used to draw themselves ("core": favorites, history, search):
// older apps keep their own screens, newer ones open these views.

import { favoritesView, historyView, searchView, channelView } from './views.mjs';

const ICONS = {
  search: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  favorites: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  history: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
};

const str = (v) => (v === null || v === undefined ? '' : String(v));

export default function setup(api) {
  const core = api.core;
  if (!core) {
    api.log('Home only works built into the server (core-plugins/home).');
    return;
  }
  const t = api.t;

  // The apps fetch the open views again when the room's lists change (a little later, so a burst is one fetch).
  let pending = null;
  const changed = () => {
    if (pending) return;
    pending = setTimeout(() => { pending = null; api.viewChanged(); }, 400);
  };
  api.on('favorites', changed);
  api.on('history', changed);
  api.on('reminders', changed);

  /** An item for the views: what it opens, if it opens something. */
  const asItem = (x) => ({
    plugin: x.plugin, id: x.id, kind: x.kind || null, title: x.title, subtitle: x.subtitle || null, image: x.image || null,
    live: Boolean(x.live), action: x.action === 'open' ? 'open' : 'play', view: x.view || (x.action === 'open' ? 'item' : null),
    opens: x.action === 'open' || undefined,
  });

  // ---------------------------------------------------------------- favourites

  function favoritesData() {
    const favs = core.favorites();
    // In the groups the plugins name (in their order); within a group new episodes and live ones first.
    const groups = new Map();
    for (const f of [...favs].sort((a, b) => (b.newEpisodes?.length || 0) - (a.newEpisodes?.length || 0) || Number(b.live) - Number(a.live))) {
      const g = f.group || { id: f.kind || 'other', title: 'Other', order: 99, style: 'landscape' };
      if (!groups.has(g.id)) groups.set(g.id, { ...g, items: [] });
      groups.get(g.id).items.push({ ...asItem(f), key: f.key });
    }
    const list = [...groups.values()].sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || str(a.title).localeCompare(str(b.title)));
    const reminders = core.reminders().map((r) => ({
      id: r.key, key: r.key, title: r.title, start: r.start, end: r.end, addedBy: r.addedBy || null,
      channel: { plugin: r.plugin, id: r.channel?.id, title: r.channel?.title, image: r.channel?.image || null, kind: 'channel', live: true },
      channelTitle: r.channel?.title || '',
    }));
    return {
      reminders,
      guide: list.filter((g) => g.style === 'guide'),
      posters: list.filter((g) => g.style === 'poster'),
      cards: list.filter((g) => g.style !== 'guide' && g.style !== 'poster'),
      empty: !favs.length && !reminders.length,
    };
  }

  // ---------------------------------------------------------------- history

  function historyData() {
    const state = core.state();
    return core.history().map((e) => {
      const finished = Boolean(e.duration > 0 && e.position >= e.duration * 0.95);
      const resumable = !e.live && e.position > 60 && !finished;
      const it = {
        ...asItem(e), key: e.key, startedBy: e.startedBy ? t('{name} started it', { name: e.startedBy }) : null,
        lastAt: e.lastAt ? Math.round(e.lastAt / 1000) : null, playingNow: state.media && state.media.key === e.key ? true : undefined,
        resume: resumable ? Math.round(e.position) : undefined, resumable: resumable || undefined,
        playLabel: e.live ? null : resumable ? t('Resume') : t('Play'),
      };
      if (!e.live && e.duration > 0) {
        it.progress = Math.min(1, e.position / e.duration).toFixed(3);
        if (finished) { it.finished = true; it.left = t('Watched'); } else {
          const min = Math.max(1, Math.round((e.duration - e.position) / 60));
          it.left = min >= 60 ? t('{h} h {m} min remaining', { h: Math.floor(min / 60), m: min % 60 }) : t('{m} min remaining', { m: min });
        }
      }
      return it;
    });
  }

  // ---------------------------------------------------------------- search

  /** The searching plugins (null on an older server: then one block for all of them). */
  const searchPlugins = () => (typeof core.searchPlugins === 'function' ? core.searchPlugins() : null);

  // One search per plugin and query, shared by its block and the line above (no plugin is asked twice).
  const running = new Map();
  function searchOne(query, ctx, id) {
    const key = `${ctx?.lang || ''}|${id}|${query}`;
    const hit = running.get(key);
    if (hit && Date.now() - hit.t < 60_000) return hit.p;
    const p = core.search(query, ctx, id).then((r) => r[0] || null, () => null);
    running.set(key, { t: Date.now(), p });
    if (running.size > 60) running.delete(running.keys().next().value);
    return p;
  }

  /** The rows of one plugin's results (`several`: its name in front of each title). */
  function rowsOf(r, several, out, max = 6) {
    let n = 0;
    for (const s of r?.sections || []) {
      if (n >= max || !s.items?.length) continue;
      const title = !s.title ? r.name : several ? t('{plugin} · {section}', { plugin: r.name, section: s.title }) : s.title;
      out[`s${n}`] = { title, items: s.items.map(asItem), [s.style === 'poster' ? 'poster' : s.style === 'channels' ? 'channels' : 'cards']: true };
      n++;
    }
    return n;
  }

  /** One plugin's block. */
  async function pluginSearchData(q, ctx, id) {
    const query = str(q).trim();
    if (query.length < 2) return {};
    const out = {};
    rowsOf(await searchOne(query, ctx, id), (searchPlugins() || []).length > 1, out);
    return out;
  }

  /** The line above the blocks: what to type, "nothing found" once every plugin has answered, or the hint. */
  async function searchMessage(q, ctx) {
    const query = str(q).trim();
    if (query.length < 2) return { message: t('Type at least two characters. Press the microphone on the keyboard to search by voice.') };
    const all = await Promise.all((searchPlugins() || []).map((p) => searchOne(query, ctx, p.id)));
    return { message: all.some((r) => r?.sections?.some((s) => s.items?.length)) ? t('Hold OK to add to favorites') : t('No results for "{query}"', { query }) };
  }

  async function searchData(q, ctx) {
    const query = str(q).trim();
    if (query.length < 2) return { message: t('Type at least two characters. Press the microphone on the keyboard to search by voice.') };
    const results = await core.search(query, ctx);
    const several = results.length > 1;
    const out = { message: null };
    let n = 0;
    for (const r of results) {
      for (const s of r.sections) {
        if (n >= 12 || !s.items?.length) continue;
        // With several plugins answering, the plugin's name goes in front: "IPTV · Movies".
        const title = !s.title ? r.name : several ? t('{plugin} · {section}', { plugin: r.name, section: s.title }) : s.title;
        out[`s${n}`] = {
          title,
          items: s.items.map(asItem),
          [s.style === 'poster' ? 'poster' : s.style === 'channels' ? 'channels' : 'cards']: true,
        };
        n++;
      }
    }
    if (!n) out.message = t('No results for "{query}"', { query });
    else out.message = t('Hold OK to add to favorites');
    return out;
  }

  // ---------------------------------------------------------------- the source

  api.source({
    name: 'Home',
    menu: [
      { id: 'search', core: 'search', title: t('Search'), icon: ICONS.search },
      { id: 'favorites', core: 'favorites', title: t('Favorites'), icon: ICONS.favorites },
      { id: 'history', core: 'history', title: t('History'), icon: ICONS.history },
    ],

    async view(id, params) {
      if (id === 'favorites') return favoritesView(t, favoritesData());
      if (id === 'history') return historyView(t, historyData());
      if (id === 'search') return searchView(t, searchPlugins());
      if (id === 'channel') {
        const f = core.favorites().find((x) => x.key === str(params.key));
        if (!f) return favoritesView(t, favoritesData());
        return channelView(t, { ...asItem(f), key: f.key });
      }
      return { type: 'column', padding: 20, children: [{ type: 'text', text: t('Nothing here.'), style: 'dim' }] };
    },

    async data(name, params, ctx) {
      if (name === 'search') return params.plugin ? pluginSearchData(params.q, ctx, str(params.plugin)) : searchData(params.q, ctx);
      if (name === 'search_message') return searchMessage(params.q, ctx);
      // Programmes for favourite channels from several plugins: each plugin answers for its own.
      if (name === 'epg') {
        const ids = str(params.ids).split(',').filter(Boolean);
        const byPlugin = new Map();
        for (const f of core.favorites()) if (ids.includes(f.id)) byPlugin.set(f.plugin, [...(byPlugin.get(f.plugin) || []), f.id]);
        const out = {};
        await Promise.all([...byPlugin].map(async ([plugin, list]) => {
          const d = await core.data(plugin, 'epg', { ids: list.join(',') }, ctx).catch(() => null);
          if (d && typeof d === 'object') Object.assign(out, d);
        }));
        return out;
      }
      if (name === 'guide') return (await core.data(str(params.plugin), 'guide', { id: str(params.id) }, ctx).catch(() => null)) || [];
      return null;
    },

    /** Actions from the views ({ call }). */
    async call(name, params) {
      if (name === 'history_remove') core.historyRemove(params.key);
      else if (name === 'history_clear') core.historyClear(params.by || 'Couchmate');
      else if (name === 'reminder_remove') core.reminderRemove(params.key);
      else if (name === 'favorite_remove') core.favoriteRemove(params.key);
      return { ok: true };
    },
  });

  return () => clearTimeout(pending);
}

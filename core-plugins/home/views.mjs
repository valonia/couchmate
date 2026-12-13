// Home's views: Favorites, History, Search and a favourite channel's guide – built from Couchmate's building
// blocks (PLUGINS.md → Views). They look like the screens the apps used to draw themselves.

/** OK on an item: open what it opens (a series, a film page …) in its own plugin, or play it. */
const openOrPlay = (path = 'item') => ({
  if: `{{${path}.opens}}`,
  then: { open: `{{${path}.view}}`, plugin: `{{${path}.plugin}}`, params: { id: `{{${path}.id}}` } },
  else: { play: `{{${path}}}` },
});

/** Padding inside horizontal rows [start, top, end, bottom]: room for the focus frame, and the first card lines up with the titles (start 12, like the other plugins' rows). */
const ROW_PAD = [12, 10, 12, 10];

const header = (title, sub, extra = []) => ({
  type: 'row', align: 'center', padding: [12, 0, 0, 14], children: [
    { type: 'text', text: title, style: 'title', size: 24 },
    sub && { type: 'text', text: sub, style: 'faint', size: 15, padding: [16, 0, 0, 0] },
    { type: 'spacer', weight: 1 },
    ...extra,
  ].filter(Boolean),
});

const sectionTitle = (title, count) => ({
  type: 'row', padding: [12, 0, 0, 0], children: [
    { type: 'text', text: title, style: 'headline', size: 20 },
    count !== undefined && { type: 'text', text: `  ${count}`, style: 'faint', size: 20 },
  ].filter(Boolean),
});

// ------------------------------------------------------------------ favourites

/** A favourite channel: logo, name, what is on now (with progress) and next. Hold OK – its guide. */
const channelCard = {
  type: 'row', align: 'center', padding: [14, 14, 14, 10], children: [
    { type: 'image', src: '{{item.image}}', fallback: '{{item.title}}', fit: 'contain', width: 80, height: 46 },
    { type: 'spacer', width: 14 },
    {
      type: 'column', weight: 1, children: [
        { type: 'text', text: '{{item.title}}', style: 'bodyStrong', size: 16, maxLines: 1 },
        { type: 'text', text: '{{item.$now.title}}', style: 'soft', size: 13, maxLines: 1, when: '{{item.$now}}' },
        { type: 'progress', start: '{{item.$now.start}}', end: '{{item.$now.end}}', when: '{{item.$now}}', padding: [0, 4, 0, 4] },
        {
          type: 'row', when: '{{item.$next}}', children: [
            { type: 'time', value: '{{item.$next.start}}', style: 'faint', size: 12 },
            { type: 'text', text: '  {{item.$next.title}}', style: 'faint', size: 12, maxLines: 1 },
          ],
        },
        { type: 'text', text: '{{view.noGuide}}', style: 'faint', size: 12, unless: ['{{item.$now}}', '{{item.$next}}'] },
      ],
    },
    { type: 'text', text: '★', color: 'gold', size: 15 },
  ],
};

/** A poster: its picture, ★, and how many new episodes. */
const posterCard = {
  type: 'box', width: 'fill', height: 'fill', children: [
    { type: 'image', src: '{{item.image}}', fallback: '{{item.title}}', fit: 'cover', width: 'fill', height: 'fill' },
    { type: 'text', text: '★', color: 'gold', size: 15, align: 'topStart', padding: 8, when: '{{item.$favorite}}' },
    { type: 'badge', text: '{{item.$newCount}}', color: 'accent', align: 'topEnd', padding: 8, when: '{{item.$newCount}}' },
  ],
};

/** A wide card: picture with LIVE, title and subtitle. */
const wideCard = {
  type: 'column', children: [
    {
      type: 'box', width: 'fill', aspect: 1.778, children: [
        { type: 'image', src: '{{item.image}}', fallback: '{{item.title}}', fit: 'cover', width: 'fill', height: 'fill' },
        { type: 'badge', text: 'LIVE', color: 'live', align: 'topStart', padding: 8, when: '{{item.live}}' },
        { type: 'text', text: '★', color: 'gold', size: 15, align: 'topEnd', padding: 8, when: '{{item.$favorite}}' },
      ],
    },
    {
      type: 'column', padding: [10, 8, 10, 10], children: [
        { type: 'text', text: '{{item.title}}', style: 'bodyStrong', size: 15, maxLines: 1 },
        { type: 'text', text: '{{item.subtitle}}', style: 'soft', size: 13, maxLines: 1, when: '{{item.subtitle}}' },
      ],
    },
  ],
};

const favRow = (g, list) => ({ type: 'column', children: [sectionTitle(g.title, g.items.length), list] });

export function favoritesView(t, d) {
  const sections = [];
  if (d.reminders.length) {
    sections.push(favRow({ title: t('Reminders'), items: d.reminders }, {
      type: 'list', id: 'fav-reminders', direction: 'horizontal', items: d.reminders, padding: ROW_PAD, focus: 'card', itemWidth: 380, itemHeight: 84, gap: 16,
      onClick: { play: '{{item.channel}}' },
      onLongClick: { call: 'reminder_remove', params: { key: '{{item.key}}' } },
      item: {
        type: 'row', align: 'center', padding: [14, 0, 14, 0], children: [
          { type: 'icon', name: 'bell', size: 22, color: 'gold' },
          { type: 'spacer', width: 14 },
          {
            type: 'column', weight: 1, children: [
              { type: 'row', children: [{ type: 'time', value: '{{item.start}}', format: 'day', color: 'gold', size: 14, bold: true }, { type: 'text', text: ' ', size: 14 }, { type: 'time', value: '{{item.start}}', color: 'gold', size: 14, bold: true }] },
              { type: 'text', text: '{{item.title}}', style: 'bodyStrong', size: 16, maxLines: 1 },
              { type: 'text', join: ['{{item.channelTitle}}', '{{item.addedBy}}'], separator: ' · ', style: 'soft', size: 13, maxLines: 1 },
            ],
          },
        ],
      },
    }));
  }
  for (const g of d.guide) {
    sections.push(favRow(g, {
      type: 'list', id: `fav-${g.id}`, direction: 'horizontal', items: g.items, padding: ROW_PAD, focus: 'card', itemWidth: 380, itemHeight: 96, gap: 16,
      enrich: { name: 'epg', as: 'programs', refresh: 180 },
      onClick: { play: '{{item}}' },
      onLongClick: { open: 'channel', params: { key: '{{item.key}}' } },
      item: channelCard,
    }));
  }
  for (const g of d.posters) {
    sections.push(favRow(g, {
      type: 'list', id: `fav-${g.id}`, direction: 'horizontal', items: g.items, padding: ROW_PAD, focus: 'poster', itemWidth: 128, aspect: 0.667, gap: 16,
      label: '{{item.title}}', sublabel: '{{item.$newLabel}}',
      onClick: openOrPlay(), onLongClick: { favorite: '{{item}}' },
      item: posterCard,
    }));
  }
  for (const g of d.cards) {
    sections.push(favRow(g, {
      type: 'list', id: `fav-${g.id}`, direction: 'horizontal', items: g.items, padding: ROW_PAD, focus: 'card', itemWidth: 300, gap: 16,
      onClick: openOrPlay(), onLongClick: { favorite: '{{item}}' },
      item: wideCard,
    }));
  }
  return {
    type: 'column', gap: 22, scroll: true, view: { noGuide: t('No programme information') },
    children: [
      header(t('Favorites'), t('Shared with everyone in the room  ·  Hold OK: remove (channels: guide)')),
      d.empty && { type: 'text', text: t('No favorites yet. Hold OK on anything to add it. New episodes of favorite series are marked here.'), style: 'dim', size: 16, padding: 12 },
      ...sections,
    ].filter(Boolean),
  };
}

/** A favourite channel: Watch now, Remove, and its guide – OK on a programme sets a reminder, hold OK records. */
export function channelView(t, channel) {
  return {
    type: 'column', gap: 12, view: { channel, onNow: t('ON NOW') },
    children: [
      {
        type: 'row', gap: 8, padding: [12, 0, 0, 0], children: [
          { type: 'button', text: t('‹  Back'), onClick: { back: true } },
          { type: 'button', text: t('Watch now'), selected: true, autofocus: true, onClick: { play: '{{view.channel}}' } },
          { type: 'button', text: t('Remove from favorites'), onClick: [{ call: 'favorite_remove', params: { key: '{{view.channel.key}}' } }, { back: true }] },
        ],
      },
      {
        type: 'column', weight: 1, background: 'panel', radius: 12, padding: [22, 22, 14, 16], children: [
          {
            type: 'row', align: 'center', children: [
              { type: 'image', src: '{{view.channel.image}}', fallback: '{{view.channel.title}}', fit: 'contain', width: 120, height: 68, radius: 8 },
              { type: 'spacer', width: 16 },
              {
                type: 'column', weight: 1, children: [
                  { type: 'badge', text: 'LIVE', color: 'live' },
                  { type: 'text', text: '{{view.channel.title}}', style: 'headline', maxLines: 2 },
                ],
              },
            ],
          },
          { type: 'spacer', height: 14 },
          {
            type: 'list', id: 'guide', weight: 1, focus: 'row', itemHeight: 64,
            data: { name: 'guide', params: { plugin: '{{view.channel.plugin}}', id: '{{view.channel.id}}' } },
            channel: '{{view.channel}}', sectionBy: 'day',
            empty: t('No programme information'),
            onClick: { if: '{{item.$live}}', then: { play: '{{view.channel}}' }, else: { remind: { channel: '{{view.channel}}', program: '{{item}}' } } },
            onLongClick: { if: '{{item.recordable}}', then: { open: 'record', plugin: '{{view.channel.plugin}}', params: { channel: '{{view.channel.id}}', start: '{{item.start}}', end: '{{item.end}}' } } },
            item: {
              type: 'row', align: 'center', children: [
                {
                  type: 'column', width: 70, children: [
                    { type: 'time', value: '{{item.start}}', style: 'bodyStrong' },
                    { type: 'row', children: [{ type: 'text', text: '– ', style: 'faint', size: 12 }, { type: 'time', value: '{{item.end}}', style: 'faint', size: 12 }] },
                  ],
                },
                {
                  type: 'column', weight: 1, children: [
                    {
                      type: 'row', align: 'center', children: [
                        { type: 'badge', text: '{{view.onNow}}', color: 'live', when: '{{item.$live}}', padding: [0, 0, 8, 0] },
                        { type: 'badge', text: '● REC', color: 'live', when: '{{item.recording}}', padding: [0, 0, 8, 0] },
                        { type: 'text', text: '{{item.title}}', style: 'bodyStrong', size: 15, maxLines: 1 },
                      ],
                    },
                    { type: 'progress', start: '{{item.start}}', end: '{{item.end}}', when: '{{item.$live}}', padding: [0, 6, 0, 0] },
                    { type: 'text', text: '{{item.$reminder}}', color: 'gold', size: 12, maxLines: 1, when: '{{item.$reminder}}', unless: '{{item.$live}}' },
                    { type: 'text', text: '{{item.description}}', style: 'dim', size: 12, maxLines: 1, unless: ['{{item.$live}}', '{{item.$reminder}}'] },
                  ],
                },
                { type: 'icon', name: 'bell', size: 20, color: 'gold', when: '{{item.$reminder}}', unless: '{{item.$live}}' },
                { type: 'icon', name: 'bell', size: 20, color: 'faint', unless: ['{{item.$live}}', '{{item.$reminder}}'] },
              ],
            },
          },
          { type: 'spacer', height: 8 },
          { type: 'text', text: t('OK on a programme  –  reminder   ·   Hold OK  –  record'), style: 'faint', size: 13 },
        ],
      },
    ],
  };
}

// ------------------------------------------------------------------ history

export function historyView(t, items) {
  return {
    type: 'column', gap: 14,
    children: [
      header(t('History'), t('What you have watched together'), items.length ? [{ type: 'button', text: t('Clear history'), onClick: { call: 'history_clear' } }] : []),
      !items.length && { type: 'text', text: t('Nothing here yet. Everything you start is saved here, and movies and episodes can be resumed where you left off.'), style: 'dim', size: 16, padding: 12 },
      items.length && {
        type: 'list', id: 'history', weight: 1, items, focus: 'row', itemHeight: 92, autofocus: true,
        background: 'panel', radius: 12, padding: 8,
        onClick: { play: '{{item}}', position: '{{item.resume}}' },
        buttons: [
          { text: t('Start over'), onClick: { play: '{{item}}', position: 0 }, when: '{{item.resumable}}' },
          { text: t('Remove'), onClick: { call: 'history_remove', params: { key: '{{item.key}}' } } },
        ],
        item: {
          type: 'row', align: 'center', children: [
            { type: 'image', src: '{{item.image}}', fallback: '{{item.title}}', fit: 'contain', width: 110, height: 62, radius: 6, when: '{{item.live}}' },
            { type: 'box', width: 110, unless: '{{item.live}}', children: [{ type: 'image', src: '{{item.image}}', fallback: '{{item.title}}', fit: 'cover', width: 52, height: 78, radius: 6, align: 'center' }] },
            { type: 'spacer', width: 18 },
            {
              type: 'column', weight: 1, children: [
                {
                  type: 'row', align: 'center', children: [
                    { type: 'text', text: '{{item.title}}', style: 'bodyStrong', size: 18, maxLines: 1 },
                    { type: 'badge', text: 'LIVE', color: 'live', when: '{{item.live}}', padding: [10, 0, 0, 0] },
                    { type: 'text', text: '{{view.playingNow}}', size: 13, when: '{{item.playingNow}}', padding: [10, 0, 0, 0] },
                  ],
                },
                { type: 'text', text: '{{item.subtitle}}', style: 'soft', size: 14, maxLines: 1, when: '{{item.subtitle}}' },
                {
                  type: 'row', align: 'center', padding: [0, 4, 0, 0], children: [
                    { type: 'text', text: '{{item.startedBy}}', style: 'faint', size: 13, when: '{{item.startedBy}}' },
                    { type: 'text', text: '  ·  ', style: 'faint', size: 13, when: ['{{item.startedBy}}', '{{item.lastAt}}'] },
                    { type: 'time', value: '{{item.lastAt}}', format: 'datetime', style: 'faint', size: 13, when: '{{item.lastAt}}' },
                    { type: 'text', text: '{{item.left}}', color: 'green', size: 13, padding: [14, 0, 0, 0], when: ['{{item.left}}', '{{item.finished}}'] },
                    { type: 'text', text: '{{item.left}}', style: 'faint', size: 13, padding: [14, 0, 0, 0], when: '{{item.left}}', unless: '{{item.finished}}' },
                  ],
                },
                { type: 'progress', value: '{{item.progress}}', width: '60%', padding: [0, 6, 0, 0], color: 'green', when: ['{{item.progress}}', '{{item.finished}}'] },
                { type: 'progress', value: '{{item.progress}}', width: '60%', padding: [0, 6, 0, 0], when: '{{item.progress}}', unless: '{{item.finished}}' },
              ],
            },
            { type: 'text', text: '{{item.playLabel}}', style: 'soft', size: 14, when: '{{item.playLabel}}' },
          ],
        },
      },
    ].filter(Boolean),
    view: { playingNow: t('▶ Playing now') },
  };
}

// ------------------------------------------------------------------ search

/** One row of results: posters, channels or wide cards. [block] keeps the list ids apart between plugins. */
function resultRow(key, block = '') {
  const s = `item.${key}`;
  const list = (extra) => ({ type: 'list', id: `search-${block}${key}`, direction: 'horizontal', items: `{{${s}.items}}`, gap: 16, padding: ROW_PAD, onClick: openOrPlay(), onLongClick: { favorite: '{{item}}' }, ...extra });
  return {
    type: 'column', when: `{{${s}}}`, children: [
      { type: 'text', text: `{{${s}.title}}`, style: 'headline', size: 20, padding: [12, 0, 0, 0] },
      { ...list({ focus: 'poster', itemWidth: 128, aspect: 0.667, label: '{{item.title}}', item: posterCard }), when: `{{${s}.poster}}` },
      { ...list({ focus: 'card', itemWidth: 300, itemHeight: 84, item: { ...channelCard, children: channelCard.children.slice(0, 3) } }), when: `{{${s}.channels}}` },
      { ...list({ focus: 'card', itemWidth: 280, item: wideCard }), when: `{{${s}.cards}}` },
    ],
  };
}

/**
 * Search. With [plugins] (the server says which search): a block per plugin, each shown as soon as that plugin
 * answers – the quick ones (IPTV) do not wait for the slow ones (YouTube). Without: one block for all.
 */
export function searchView(t, plugins = null) {
  if (plugins?.length) {
    return {
      type: 'column', state: { q: '' }, view: { noGuide: '' },
      children: [
        { type: 'input', state: 'q', placeholder: t('Search everything…'), icon: 'search', autofocus: true, width: '60%' },
        {
          type: 'column', data: { name: 'search_message', params: { q: '{{state.q}}' }, delay: 700 },
          children: [{ type: 'text', text: '{{item.message}}', style: 'faint', size: 14, padding: [12, 6, 0, 8], when: '{{item.message}}' }],
        },
        {
          type: 'column', gap: 22, weight: 1, scroll: true,
          children: plugins.map((p, i) => ({
            type: 'column', gap: 22,
            data: { name: 'search', params: { q: '{{state.q}}', plugin: p.id }, delay: 700 },
            loading: t('Searching {plugin}…', { plugin: p.name }),
            children: Array.from({ length: 6 }, (_, n) => resultRow(`s${n}`, `${i}-`)),
          })),
        },
      ],
    };
  }
  return {
    type: 'column', state: { q: '' }, view: { noGuide: '' },
    children: [
      { type: 'input', state: 'q', placeholder: t('Search everything…'), icon: 'search', autofocus: true, width: '60%' },
      {
        type: 'column', weight: 1, data: { name: 'search', params: { q: '{{state.q}}' }, delay: 700 },
        loading: t('Searching…'),
        children: [
          { type: 'text', text: '{{item.message}}', style: 'faint', size: 14, padding: [12, 6, 0, 8], when: '{{item.message}}' },
          { type: 'column', gap: 22, weight: 1, scroll: true, children: Array.from({ length: 12 }, (_, i) => resultRow(`s${i}`)) },
        ],
      },
    ],
  };
}

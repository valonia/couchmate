// Couchmate's playlist as a scrolling list: what plays now is marked, tap a row to play it.
//   type: custom:couchmate-queue-card
//   entity: media_player.couchmate
//   height: 360          (optional, px)
//   title: Spellista     (optional – else the playlist's own name)
// Hidden when nothing with a playlist is playing.
class CouchmateQueueCard extends HTMLElement {
  setConfig(config) {
    if (!config.entity) throw new Error('entity is required');
    this.config = { height: 360, ...config };
    this.key = null;
  }

  set hass(hass) {
    this._hass = hass;
    const st = hass.states[this.config.entity];
    const q = (st && st.attributes.queue) || [];
    const cur = q.find((x) => x.current);
    const key = JSON.stringify([q.map((x) => x.id), cur && cur.id, st && st.attributes.queue_title]);
    if (key === this.key) return;
    this.key = key;
    this.render(st, q);
  }

  render(st, q) {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.style.display = q.length ? '' : 'none';
    if (!q.length) { this.shadowRoot.innerHTML = ''; return; }
    const a = st.attributes;
    const title = this.config.title || a.queue_title || 'Spellista';
    const pos = a.queue_position && a.queue_count ? `${a.queue_position} av ${a.queue_count}` : '';
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    this.shadowRoot.innerHTML = `
      <style>
        ha-card { overflow: hidden; }
        .head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 12px 16px 8px; }
        .title { font-weight: 600; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .pos { color: var(--secondary-text-color); font-size: 12px; white-space: nowrap; }
        .list { max-height: ${Number(this.config.height) || 360}px; overflow-y: auto; padding: 0 8px 8px; }
        .row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 10px; cursor: pointer; }
        .row:hover { background: var(--secondary-background-color); }
        .row.cur { background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.14); }
        .row.na { opacity: .45; cursor: default; }
        .n { width: 22px; text-align: right; color: var(--secondary-text-color); font-size: 12px; flex: none; }
        .row.cur .n { color: var(--primary-color); }
        img, .ph { width: 64px; height: 36px; border-radius: 6px; object-fit: cover; flex: none; background: var(--secondary-background-color); }
        .t { min-width: 0; flex: 1; }
        .t1 { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .row.cur .t1 { font-weight: 600; color: var(--primary-color); }
        .t2 { font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      </style>
      <ha-card>
        <div class="head"><span class="title">${esc(title)}</span><span class="pos">${esc(pos)}</span></div>
        <div class="list">
          ${q.map((it, i) => `
            <div class="row${it.current ? ' cur' : ''}${it.unavailable ? ' na' : ''}" data-id="${esc(it.id)}">
              <span class="n">${it.current ? '▶' : i + 1}</span>
              ${it.image ? `<img loading="lazy" src="${esc(it.image)}" alt="">` : '<span class="ph"></span>'}
              <span class="t"><div class="t1">${esc(it.title)}</div><div class="t2">${esc(it.subtitle)}</div></span>
            </div>`).join('')}
        </div>
      </ha-card>`;
    const list = this.shadowRoot.querySelector('.list');
    list.addEventListener('click', (e) => {
      const row = e.target.closest('.row');
      if (!row || row.classList.contains('na') || row.classList.contains('cur')) return;
      row.style.opacity = '.6';
      this._hass.callService('media_player', 'play_media', {
        entity_id: this.config.entity, media_content_id: row.dataset.id, media_content_type: 'video',
      });
    });
    // What plays now in view (inside the list only – the page does not move).
    const cur = this.shadowRoot.querySelector('.row.cur');
    if (cur) requestAnimationFrame(() => { list.scrollTop = cur.offsetTop - list.offsetTop - list.clientHeight / 2 + cur.clientHeight / 2; });
  }

  getCardSize() { return Math.ceil((Number(this.config.height) || 360) / 50) + 1; }
  getGridOptions() { return { columns: 12, rows: 'auto' }; }
  static getStubConfig() { return { entity: 'media_player.couchmate' }; }
}
customElements.define('couchmate-queue-card', CouchmateQueueCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'couchmate-queue-card', name: 'Couchmate playlist', description: 'The playlist of what plays in Couchmate – tap to play.' });

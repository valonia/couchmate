# Couchmate for Home Assistant

Shows what plays in the room as a media player – title, picture and position – with play/pause, next and stop.

1. Copy `custom_components/couchmate` to Home Assistant's `config/custom_components/` and restart Home Assistant.
2. Settings → Devices & services → Add integration → **Couchmate**: the server's address (e.g. `http://192.168.1.10:8788`)
   and the room's PIN code.

In a playlist (a YouTube list or Mix) it also has previous/next, the playlist in the media browser, and a
playlist card: copy `www/couchmate-queue-card.js` to `config/www/`, add `/local/couchmate-queue-card.js` as a
dashboard resource (JavaScript module) and use `type: custom:couchmate-queue-card` with `entity: media_player.couchmate`.

It polls `GET /api/now` (and `GET /api/queue` when what plays changes) every 2 seconds and controls the room with `POST /api/control` (`play`, `pause`, `toggle`,
`next`, `previous`, `play_item`, `stop`, `seek`) – it does not join the room, so it never counts as a viewer.

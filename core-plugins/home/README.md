# Home – built into the Couchmate server

**Search**, **Favorites** and **History** in the apps' menu, drawn by the server from views – so they change with
the server and this plugin, without updating the apps.

- **Search** across every plugin while you type. OK plays, or opens a series or film in its own plugin; hold OK to
  add to the favourites.
- **Favorites** shared by the room: reminders, favourite channels with what is on now and next, series with new
  episodes marked, and everything else. Hold OK to remove; on a channel, hold OK for its guide (OK on a programme
  sets a reminder, hold OK records it when the plugin can record).
- **History** – what you watched together, who started it and where you stopped. Resume, start over, remove one,
  or clear it all.

The plugin comes with the server (`core-plugins/home` in [couchmate](https://github.com/valonia/couchmate)) and is
switched on by itself. It **can be switched off** in the admin panel – the three entries then disappear from the
menu – but not removed. Updates come with the server, or from this repository's releases like any plugin.

It uses `api.core` (only built-in plugins get it): the room's favourites, history and reminders, search across all
plugins, and other plugins' data. Older apps keep drawing these screens themselves.

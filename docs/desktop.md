# 🖥️ Desktop app

`bun run app` opens the Web UI in its own window, with four more sections beside it. It is the same server and Web UI as `bun run serve`, started for you and bound to this computer.

```bash
bun run app
```

The first run installs the Web UI's packages and builds it, which takes a minute. Later runs rebuild only when the Web UI's files changed.

Finish the [installation](installation.md) first (`bun start --login`), so the server has its accounts.

## 🪟 A shortcut on the Windows desktop

```powershell
bun run app:shortcut
```

This puts an **sc-gate-dl** shortcut on your desktop. Double-click it to open the app. Its console window starts minimized and shows the server's log.

## 🧭 Sections

| Section | What it does |
| --- | --- |
| Download | The Web UI: search or paste one track, unlock it, check the tags, save it. |
| Queue | Paste many links, one per line. Each track downloads by itself into the library folder. A playlist link adds every track. When no gate is found, paste its link in the row and press Start. |
| Playlist | Load a playlist or album, tick the tracks you want and add them to the queue. |
| History | Every finished download, saved or failed, with search. Show a file in its folder, or try a failed one again. |
| Settings | The library folder, and the format and browser for queue downloads. |

Queue downloads go to the library folder. It starts as `Music/sc-gate-dl` in your home folder. A folder you pick in Settings is saved in `.env` as `SC_GATE_DL_LIBRARY_DIR`, so the CLI uses it too.

## 🪟 The window

The app opens in Microsoft Edge (installed with Windows) or Google Chrome, as an app window with no tabs or address bar. It uses its own profile, so your own browser, sign-ins and extensions are left alone. Without either browser, it opens in your default browser.

Closing the window stops the server and its browsers. If Bun crashes while a gate runs, the app starts the server again.

## 🔒 Safety

The extra sections use API routes that only exist in the app (`SC_GATE_DL_DESKTOP=1`). They answer only this computer, and in a browser only the app's own pages, so a website cannot read your history or open folders.

| Variable | Meaning |
| --- | --- |
| `SC_GATE_DL_DESKTOP` | Set by `bun run app`. Turns on the app's routes: queue list, playlists, history, settings and opening folders. |
| `SC_GATE_DL_HISTORY_FILE` | Where the history is kept (default `data/download-history.json`). |

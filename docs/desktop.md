# 🖥️ Desktop app

`bun run app` opens the Web UI in its own window, with four more sections beside it. It is the same server and Web UI as `bun run serve`, started for you and bound to this computer.

```bash
bun run app
```

![The Download tab in the desktop app, with the sidebar and the step line](images/desktop-download.jpg)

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
| Settings | The library folder, the format and bitrate for queue downloads, whether the browser window shows, and whether history is kept. |

Queue downloads go to the library folder. It starts as `Music/sc-gate-dl` in your home folder. A folder you pick in Settings is saved in `.env` as `SC_GATE_DL_LIBRARY_DIR`, so the CLI uses it too.

## 🖼️ What it looks like

| | |
| --- | --- |
| ![Queue with the + menu open](images/desktop-queue.jpg) | ![Playlist tracks as cards to swipe](images/desktop-playlist-cards.jpg) |
| **Queue.** The + button in the corner opens shortcuts: add links, load a playlist, history, library folder. | **Playlist, Cards view.** Swipe right or press → to add a track, left or ← to skip. |
| ![History while holding to clear](images/desktop-history.jpg) | ![Settings with the format picker, bitrate slider and switches](images/desktop-settings.jpg) |
| **History.** Filter by status, copy a track's SoundCloud link, or hold *Hold to clear* for a moment to forget every entry. Letting go early cancels. | **Settings.** Drag the format pill, slide the bitrate, flip the switches. These are kept as soon as you change them; a new folder needs Save. |
| ![Playlist tracks as a list with checkboxes](images/desktop-playlist.jpg) | ![Search opened with Ctrl+K](images/desktop-search.jpg) |
| **Playlist, List view.** Tick the tracks you want; the count on the button rolls as you go. | **Search.** Ctrl+K from any section opens it and searches in the Download tab. |
| ![The sidebar folded to icons](images/desktop-collapsed.jpg) | |
| **Folded sidebar.** The arrow at the top folds it to icons; the app remembers your choice. | |

## ✨ Motion

The moving parts are rebuilt from [DesignBookmark's Motion Studies](https://designbookmark.com/motion) (MIT), with the same spring stiffness and damping, in the app's colors and font: sidebar collapse, weight wave title, command button, goo menu, springy input, loading to success, copy button, jelly slider, swipe deck, rubber dock, toggle switch, step progress, tab pill, segmented control, checkbox, hold button and odometer. They share one small spring engine in `webui/src/components/motion/springs.ts`. With *reduce motion* turned on in the system, every spring settles without bouncing.

The last five were checked with [reanimate](https://github.com/niazmorshed2007/reanimate): each original and its rebuild were recorded on the same virtual clock and compared frame by frame, until position, overshoot, settle time and stagger matched.

## 🪟 The window

The app opens in Microsoft Edge (installed with Windows) or Google Chrome, as an app window with no tabs or address bar. It uses its own profile, so your own browser, sign-ins and extensions are left alone. Without either browser, it opens in your default browser.

Closing the window stops the server and its browsers. If Bun crashes while a gate runs, the app starts the server again.

## 🔒 Safety

The extra sections use API routes that only exist in the app (`SC_GATE_DL_DESKTOP=1`). They answer only this computer, and in a browser only the app's own pages, so a website cannot read your history or open folders.

| Variable | Meaning |
| --- | --- |
| `SC_GATE_DL_DESKTOP` | Set by `bun run app`. Turns on the app's routes: queue list, playlists, history, settings and opening folders. |
| `SC_GATE_DL_HISTORY_FILE` | Where the history is kept (default `data/download-history.json`). |
| `SC_GATE_DL_KEEP_HISTORY` | `0` stops adding finished downloads to the history. Set by the *Keep download history* switch. |

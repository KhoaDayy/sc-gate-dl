# 🖥️ Desktop app

`bun run app` opens the Web UI in its own window, with a downloads list, history and settings beside it. It is the same server and Web UI as `bun run serve`, started for you and bound to this computer.

```bash
bun run app
```

![Downloads in the desktop app: a link pasted, the download running through its steps, then the island asking to clean up](images/desktop-download.gif)

The first run installs the Web UI's packages and builds it, which takes a minute. Later runs rebuild only when the Web UI's files changed.

Finish the [installation](installation.md) first (`bun start --login`), so the server has its accounts.

## 🪟 A shortcut on the Windows desktop

```powershell
bun run app:shortcut
```

This puts an **sc-gate-dl** shortcut on your desktop. Double-click it to open the app. Its console window starts minimized and shows the server's log.

## 👋 First run

The first time you open the app, a short setup takes you through three steps:

1. **Account.** Sign in to SoundCloud in the browser window that opens. Gates follow, like, repost and comment with this account, so use a spare one.
2. **Gate details.** The comment gates post for you, and optionally the email and name they ask for.
3. **Folder.** Where downloads are saved.

*Sign in later* and *Skip setup* let you go on without it. If you close the app halfway, the setup is back the next time. Afterwards everything is in Settings, and *Run setup again* at the top of Settings opens it again.

![The first run: signing in, the gate details](images/desktop-welcome.jpg)

## 🧭 Sections

| Section | What it does |
| --- | --- |
| Downloads | One link bar in the middle of the page. Paste track or playlist links and press Enter: the bar rides up to the top and each track rises in under it as a card, downloading by itself into the library folder. A playlist link on its own opens its tracks, so you tick the ones you want. Cards that need you (a missing gate link, tags to check, a failed download) come first; then what is running, what waits its turn and what is done. Each card names the step it is on, and a failed one says why. Click a card to open its details and actions. With **Check tags before saving** on, each track waits with its title, artist, album and genre open for you; promo text like `[FREE DL]` is already cleaned up, and one click puts it back. |
| History | Every finished download, saved or failed, grouped by day, with search. Show a file in its folder, or try a failed one again. |
| Settings | In a wide window, an index beside the cards jumps to each section. The library folder, the format and bitrate for downloads, **Browser while downloading**: *Hidden (headless)* or *Visible* (some gates only work visible; a download that failed hidden has *Try with the window shown*), whether downloads wait for a tag check, and whether history is kept. **Accounts** shows whether SoundCloud and Spotify are signed in; *Sign in* opens a browser window on this computer, and the app uses the new login as soon as you finish, with no restart. **Offer to clean up each track** makes the island ask, after each download, whether to undo what that track's gate did. **Gate details** holds what used to be set in `.env`: the comment the gates post, your name and email, your Instagram, TikTok, X and YouTube names, the proxies and the GPU switch. Saving writes `.env` and applies at once. **Clean up SoundCloud** (hold the button) unfollows, unlikes and deletes the comments and reposts the gates left on the whole account; what SoundCloud refuses is listed in a message, not skipped silently. |
| Search | Search SoundCloud, or paste a track link. **Add** next to a result sends it to Downloads, with the format from Settings, and you stay on the results. Click a track's title to go through it here instead: unlock it, check the tags, save it. Open it with the search box at the top of the sidebar or Ctrl+K. |

Downloads go to the library folder. It starts as `Music/sc-gate-dl` in your home folder. A folder you pick in Settings is saved in `.env` as `SC_GATE_DL_LIBRARY_DIR`, so the CLI uses it too.

## 🖼️ What it looks like

![Adding a link: the bar in the middle, the bar riding up, the download under it](images/desktop-add-motion.jpg)

**Adding a link.** The headline folds away, the bar rides up and the download rises in under it. The black island at the top follows your downloads from any section: the step a download is on (*Reading the track*, *Getting the link*, *Downloading* with its percent, *Converting*), a track that needs a gate link (click it to go there), and how many were saved.

| | |
| --- | --- |
| ![Downloads: what needs you, what is running and what is done](images/desktop-download.jpg) | ![The status island](images/desktop-island-compare.jpg) |
| **Downloads.** A track that needs a gate link opens by itself, with the field to paste it. | **The island, next to the reference it was measured against** (left), frame by frame. |
| ![A playlist's tracks with checkboxes](images/desktop-playlist.jpg) | ![Playlist tracks as cards to swipe](images/desktop-playlist-cards.jpg) |
| **A playlist, List view.** Tick the tracks you want; the count on the button rolls as you go. | **A playlist, Cards view.** Swipe right or press → to add a track, left or ← to skip. |
| ![History](images/desktop-history.jpg) | ![Settings with the format picker, bitrate slider and switches](images/desktop-settings.jpg) |
| **History.** Filter by status, copy a track's SoundCloud link, or hold *Hold to clear* for a moment to forget every entry. Letting go early cancels. | **Settings.** Drag the format pill, slide the bitrate, flip the switches. These are kept as soon as you change them; a new folder needs Save. |
| ![A download waiting for its tags, cleaned up](images/desktop-tags.jpg) | ![Settings: the tag check switch and Clean up SoundCloud](images/desktop-settings-cleanup.jpg) |
| **Checking tags.** The promo text is already gone; *Undo cleanup* puts it back, *Save* writes the tags and moves the file into the library. | **Tags and account cleanup in Settings.** Turn the tag check off to save straight away. Hold *Hold to clean up* to clean the gates' SoundCloud account. |
| ![Accounts: signed out, waiting for the browser window, signed in](images/desktop-accounts.jpg) | ![The island after a download: Clean up this track?](images/desktop-island-cleanup.jpg) |
| **Accounts.** Signed out, then waiting while you sign in in the browser window, then signed in. | **Cleaning up one track.** When a download finishes, the island asks. *Clean up* unfollows the artist (and anyone else that gate followed), unlikes the track and deletes its repost and your comment on it; *Keep* leaves them. |
| ![The island naming each step: reading the track, getting the link, downloading, converting](images/desktop-island-steps.jpg) | |
| **Each step.** While a download runs, the island says which step it is on and morphs to the next one. | |
| ![Browser while downloading: Hidden (headless) or Visible](images/desktop-browser-setting.jpg) | ![A download that failed hidden, with Try with the window shown](images/desktop-retry-visible.jpg) |
| **Headless or visible.** Pick how the gates' browser runs. | **When a gate refuses a hidden browser.** Try it again with the window shown, once, without changing the setting. |
| ![Settings: Gate details, other accounts and network](images/desktop-gate-details.jpg) | ![Downloads saying what is left to set up](images/desktop-setup-banner.jpg) |
| **Gate details.** Everything `.env` held, set here. A saved proxy is never shown again; type to replace it or *Clear* it. | **What is left to set up.** Downloads only start once you are signed in to SoundCloud: until then, *Sign in* sits under the link bar and links you add stay in the bar. It also says when the gates' comment is missing. |
| ![The island: Track cleaned up](images/desktop-island-cleaned.jpg) | ![A message after the server restarted](images/desktop-crash-notice.jpg) |
| **Done.** The island says what was undone, then goes back to the downloads. | **After a crash.** The app restarts the server by itself and says why it stopped; while it is gone, a message says it is reconnecting. |
| ![Search results, one added to Downloads](images/desktop-search.jpg) | ![The sidebar folded to icons](images/desktop-collapsed.jpg) |
| **Search.** Results as a list, each with its source and length. *Add* downloads one in the background. *Downloads* at the top goes back. | **Folded sidebar.** The sidebar starts folded to icons. The arrow at the top opens or folds it; the app remembers your choice. Folded, the search icon jumps to the link bar in the middle of Downloads; Ctrl+K still opens Search. |
| ![Settings, Updates: downloading the new release, with its notes](images/desktop-update-downloading.jpg) | ![Settings, Updates: the new release ready, with Restart to update](images/desktop-update-ready.jpg) |
| **Updating.** The installed app downloads a new release in the background and shows what changed in each release since yours. | **Ready.** *Restart to update* installs it and opens the app again; closing the app installs it too. Settings and logins stay. |

## 🎨 Look

Warm paper: white cards on an off-white page, black pill buttons, and orange only where something moves forward (progress and the record). Behind the content, a soft orange light comes in from the top right and a paler peach from the bottom left; it stays put while the page scrolls.

![Downloads on the warm page, lit orange from the top right](images/desktop-background.jpg)
 Corners come from one scale: 8px for tags, 12px for fields and rows, 20px for cards, 24px for dialogs, and full pills for buttons, chips and switches. A row inside a card is rounded by the card's radius minus its padding, so the corners line up.

## ✨ Motion

The moving parts are rebuilt from [DesignBookmark's Motion Studies](https://designbookmark.com/motion) (MIT), with the same spring stiffness, in the app's colors and font: prompt box (the link bar), word roll (the headline), expand card (each download), dynamic menu (cards and sections rising in one after another), scramble text (status words and messages), roll links (the sidebar labels on hover), sidebar collapse, weight wave title, command button, springy input, loading to success, copy button, jelly slider, swipe deck, rubber dock, toggle switch, step progress, tab pill, segmented control, checkbox, hold button and odometer. The status island remakes their *Morph island*, whose source is not public: its sizes and timing were measured from the preview video frame by frame, and it reaches each size within one frame (33 ms) of the original. They share one small spring engine in `webui/src/components/motion/springs.ts`. No spring is damped below a ratio of 0.7, so things overshoot by a few percent at most instead of bouncing. With *reduce motion* turned on in the system, every spring settles without any overshoot.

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

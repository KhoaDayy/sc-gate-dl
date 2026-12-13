<div align="center">

<img src="webui/public/favicon.svg" alt="" height="64" />

# sc-gate-dl

**Download SoundCloud tracks that sit behind a download gate, tagged and ready to play.**

[![Latest release](https://img.shields.io/github/v/release/KhoaDayy/sc-gate-dl?style=flat-square&color=ff6b35)](https://github.com/KhoaDayy/sc-gate-dl/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/KhoaDayy/sc-gate-dl/total?style=flat-square&color=1c1b19)](https://github.com/KhoaDayy/sc-gate-dl/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/KhoaDayy/sc-gate-dl/ci.yml?branch=master&style=flat-square&label=CI)](https://github.com/KhoaDayy/sc-gate-dl/actions/workflows/ci.yml)
![Bun](https://img.shields.io/badge/runtime-Bun-f4f2ee?style=flat-square&logo=bun&logoColor=1c1b19)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)
[![License](https://img.shields.io/badge/license-AGPL--3.0-1c1b19?style=flat-square)](LICENSE)

[Features](#features) • [Getting started](#getting-started) • [Desktop app](#desktop-app) • [Other ways to use it](#other-ways-to-use-it) • [Documentation](#documentation) • [Contributing](#contributing)

![The desktop app: a link pasted in the bar, the download running through its steps, then the island asking to clean up](docs/images/desktop-download.gif)

</div>

Paste a SoundCloud link and sc-gate-dl finds the gate behind its free download, unlocks it, converts the file and tags it with the track's SoundCloud metadata and artwork. It runs as a desktop app, a command line tool, a Web UI, or a userscript on soundcloud.com.

This is a fork of [D3SOX/sc-gate-dl](https://github.com/D3SOX/sc-gate-dl) by [D3SOX](https://github.com/D3SOX), maintained by [KhoaDayy](https://github.com/KhoaDayy), with a redesigned desktop app. See [Credits](#credits).

Supported gates and sources: Hypeddit, Droploud, GateRush, DownloadGater, StillHype, PumpYourSound, MyPressKit, Fangate, Backyard Mix, Bandcamp, and direct file links such as Dropbox and Google Drive.

## Features

**Downloads**

- Uses a creator-enabled SoundCloud download when there is one. Otherwise it finds the gate in the purchase link, the track description or SoundCloud's Free download box.
- Skips the browser for gates that are only checked in the browser. This covers most Hypeddit gates and makes them much faster.
- Unpacks ZIP downloads, prefers the lossless file, and converts it to MP3, M4A/AAC or FLAC at the bitrate you pick.
- Tags MP3, M4A and FLAC files with SoundCloud's title, artist, album, genre and artwork, after cleaning promo text like `[FREE DL]` out of them.

**Desktop app**

- One link bar: paste track or playlist links and press Enter. Each track downloads by itself into your library folder.
- Pick a playlist's tracks from a list, or swipe through them as cards.
- Check each download's tags before it is saved, with the promo text already cleaned up and an undo.
- A status island at the top follows your downloads from every section.
- History of every download, with search, *Show in folder* and *Try again*.
- Sign in to SoundCloud and Spotify from Settings. No restart needed.
- Undo what the gates did on your SoundCloud account (follows, likes, comments, reposts) with one held button.

**Everywhere else**

- A CLI for single tracks, lists of tracks, scripts and agents (`--json`, `--dry-run`).
- A Web UI with SoundCloud search, and an HTTP API for other clients such as [Nevumi](https://github.com/D3SOX/Nevumi).
- A userscript that adds a download button next to SoundCloud's buy links.

## Getting started

### Windows app

Download `sc-gate-dl-Setup-<version>.exe` from the [latest release](https://github.com/KhoaDayy/sc-gate-dl/releases/latest) and run it. The app has its own window and brings its own browser engine, so it needs neither Edge nor Chrome. It also comes with [ffmpeg](https://ffmpeg.org), [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [curl-impersonate](https://github.com/lexiforest/curl-impersonate), so you install nothing else. A yt-dlp on your `PATH` is used instead of its own, so you can keep yours up to date.

Everything is set up inside the app: **Settings → Accounts** signs in to SoundCloud and Spotify, and **Settings → Gate details** holds your comment, name, email and proxies. Until that is done, Downloads says what is missing. The app keeps `.env`, its logins and its log (`sc-gate-dl.log`) in `%APPDATA%\sc-gate-dl`. The app updates itself: it downloads a new release in the background, shows what changed in **Settings → Updates**, and installs it when you restart it. Your settings and logins stay. (0.2.0 and earlier cannot do this yet: install the next release by hand once.)

Coming from the zip of v0.1.x? Copy everything in its folder except `sc-gate-dl.exe` and `webui` (that is `.env`, `browser-data` and the `.json` files) into `%APPDATA%\sc-gate-dl` to keep your settings, logins and history.

> [!NOTE]
> Windows may warn about an unknown publisher the first time, since the installer is not signed. Choose **More info → Run anyway**.

### From source

You need [Bun](https://bun.sh), [ffmpeg](https://ffmpeg.org) and [yt-dlp](https://github.com/yt-dlp/yt-dlp) on your `PATH`, and a SoundCloud account. [Firefox](https://www.mozilla.org/firefox/) is recommended for signing in. [Installation](docs/installation.md) lists every requirement.

> [!WARNING]
> Use a throwaway SoundCloud account, and a throwaway Spotify account if you add one. Most gates make you repost, like, follow or comment, and some Spotify gates follow artists or save music to your library.

```bash
git clone https://github.com/KhoaDayy/sc-gate-dl
cd sc-gate-dl
bun install
```

Then open the desktop app and set it up in Settings, as above:

```bash
bun run app
```

On Windows, `bun run app:shortcut` adds an **sc-gate-dl** shortcut to your desktop.

> [!NOTE]
> The first `bun run app` installs and builds the Web UI, which takes a minute. After a `git pull`, run it again: it rebuilds what changed and replaces an older copy of the app that is still running.

## Desktop app

The app opens in its own window. Downloads are saved to `Music/sc-gate-dl` in your home folder until you pick another folder in Settings.

| | |
| --- | --- |
| ![A download waiting for its tags: the genre changed, then saved](docs/images/desktop-tags.gif) | ![Settings, from the library folder down to Gate details](docs/images/desktop-settings.gif) |
| **Checking tags.** The promo text is already gone. *Undo cleanup* puts it back, *Save* writes the tags and moves the file into your library. Turn **Check tags before saving** off in Settings to skip this step. | **Settings.** Library folder, format and bitrate, then the accounts: each shows whether it is signed in, and *Sign in* opens a browser window on your computer. Gate details, proxies and updates are further down. |
| ![A playlist: its tracks in a list, then as cards to add or skip](docs/images/desktop-playlist.gif) | ![History: searching, then the Failed filter](docs/images/desktop-history.gif) |
| **Playlists.** A playlist link on its own opens its tracks. Tick them in a list, or swipe right to add and left to skip. | **History.** Every saved or failed download. Show a file in its folder, copy its SoundCloud link, or try it again. |

The sidebar starts folded to icons. Its search icon takes you to the link bar, and **Ctrl+K** opens SoundCloud search. [Desktop app](docs/desktop.md) covers every section and setting.

## Other ways to use it

```bash
bun start https://soundcloud.com/artist/track   # one track from the command line
bun start -i tracks.txt -f flac -o ~/Music      # a list of tracks, as FLAC, into a folder
bun start                                       # the interactive menu
bun run serve                                   # the Web UI and API, for a browser or another machine
```

The [userscript](docs/usage.md#-userscript) adds a download icon next to the store and buy links on soundcloud.com. It opens the Web UI in a floating panel and queues the tracks you click.

> [!TIP]
> Running sc-gate-dl on a home server? [Running on a server](docs/server.md) sets up a remote browser view for captchas and sign-ins, and access over Tailscale.

## Documentation

| Page | Read it when |
| --- | --- |
| [Installation](docs/installation.md) | You set up sc-gate-dl: requirements, accounts, the `.env` file and signing in. |
| [Desktop app](docs/desktop.md) | You use the app: downloads, playlists, tags, history, settings and accounts. |
| [Usage](docs/usage.md) | You use the CLI, the Web UI or the userscript. |
| [Configuration](docs/configuration.md) | You change the format, the folder or a proxy, or look up an `.env` variable. |
| [How it works](docs/how-it-works.md) | You want to know how gates are found, unlocked, converted and tagged. |
| [Running on a server](docs/server.md) | You run sc-gate-dl on another machine. |
| [HTTP API](docs/api.md) | You write a client for the API. |
| [Releasing](docs/releasing.md) | You publish a new version of the Windows app. |

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up, run the checks and open a pull request. Use the [issue forms](https://github.com/KhoaDayy/sc-gate-dl/issues/new/choose) for bugs and ideas, and report security problems privately as [SECURITY.md](SECURITY.md) describes. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Credits

sc-gate-dl was created by [D3SOX](https://github.com/D3SOX): the gate handling, the CLI, the Web UI, the HTTP API and the userscript come from [D3SOX/sc-gate-dl](https://github.com/D3SOX/sc-gate-dl). This fork, maintained by [KhoaDayy](https://github.com/KhoaDayy), adds the redesigned desktop app, the Windows installer with in-app updates, and the release workflow. Changes made here are in this repository's history.

Like the original, it is licensed under the [GNU AGPL v3.0 or later](LICENSE). If you like the project, consider [supporting D3SOX](https://github.com/sponsors/D3SOX).

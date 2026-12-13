# Security policy

## Supported versions

Only the [latest release](https://github.com/KhoaDayy/sc-gate-dl/releases/latest) gets security fixes. The Windows app updates itself; other installs update with `git pull`.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through [GitHub's private vulnerability reporting](https://github.com/KhoaDayy/sc-gate-dl/security/advisories/new) instead. Include what is affected, how to reproduce it, and what an attacker could do.

You can expect a first answer within a week. Once a fix is released, the advisory is published with credit to you, unless you prefer otherwise.

## What matters here

sc-gate-dl handles your SoundCloud and Spotify logins, an email address and proxies, and runs a local server. Things worth reporting include:

- A way for a website or another user on the network to reach the local API or the desktop routes, which only answer on loopback with `SC_GATE_DL_DESKTOP=1`.
- Tokens, cookies or proxy passwords showing up in logs, API answers, the Web UI or release builds.
- An update or download that could be swapped for something else, such as the installer or `latest.yml`.
- The userscript leaking data to pages other than soundcloud.com and the local server.

Problems with the gate sites themselves, or SoundCloud changing its site, are ordinary bugs: use the [bug form](https://github.com/KhoaDayy/sc-gate-dl/issues/new/choose).

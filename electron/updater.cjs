/**
 * The installed app's updates. electron-updater reads latest.yml from the
 * newest GitHub release, downloads the installer in the background, and runs
 * it when the app restarts. The page sees one state and can ask to check or to
 * restart into a downloaded update.
 *
 * States: unsupported (run from source), idle, checking, current,
 * downloading (with percent), ready (downloaded, waits for a restart), error.
 */

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

function tag(version) {
	if (!version) return null;
	return version.startsWith('v') ? version : `v${version}`;
}

/**
 * @param {object} options
 * @param {import('electron-updater').AppUpdater | null} options.updater
 * @param {(state: object) => void} options.send
 * @param {() => Promise<void>} options.beforeInstall stops the server first
 * @param {(text: string) => void} options.log
 */
function createUpdates({ updater, send, beforeInstall, log }) {
	let state = {
		status: updater ? 'idle' : 'unsupported',
		version: null,
		percent: 0,
		error: null,
	};
	const set = (patch) => {
		state = { ...state, ...patch };
		send(state);
	};

	if (updater) {
		updater.autoDownload = true;
		// Closing the app after a download installs it too.
		updater.autoInstallOnAppQuit = true;
		updater.on('checking-for-update', () => {
			if (state.status !== 'ready') set({ status: 'checking', error: null });
		});
		updater.on('update-not-available', () => set({ status: 'current' }));
		updater.on('update-available', (info) =>
			set({ status: 'downloading', version: tag(info?.version), percent: 0 }),
		);
		updater.on('download-progress', (progress) =>
			set({
				status: 'downloading',
				percent: Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0))),
			}),
		);
		updater.on('update-downloaded', (info) =>
			set({ status: 'ready', version: tag(info?.version), percent: 100 }),
		);
		updater.on('error', (error) => {
			const message = error?.message ?? String(error);
			log(`Update: ${message}\n`);
			// A failed later check does not undo a finished download.
			if (state.status === 'ready') return;
			set({ status: 'error', error: message.split('\n')[0] });
		});
	}

	const busy = () =>
		['checking', 'downloading', 'ready'].includes(state.status);

	return {
		state: () => state,
		async check() {
			if (!updater || busy()) return state;
			try {
				await updater.checkForUpdates();
			} catch (error) {
				// The error event has said it already.
				if (state.status === 'checking') {
					set({ status: 'error', error: error?.message ?? String(error) });
				}
			}
			return state;
		},
		async install() {
			if (!updater || state.status !== 'ready') return false;
			await beforeInstall();
			// Silent, and starts the app again once installed.
			updater.quitAndInstall(true, true);
			return true;
		},
		/** Checks soon after the start, then every few hours. */
		schedule(setTimer = setTimeout, setRepeat = setInterval) {
			if (!updater) return;
			setTimer(() => void this.check(), 10_000);
			setRepeat(() => void this.check(), CHECK_EVERY_MS);
		},
	};
}

module.exports = { createUpdates, tag, CHECK_EVERY_MS };

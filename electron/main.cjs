/**
 * The installed app's window. Electron brings its own Chromium, so the app
 * needs no Edge or Chrome. It starts the packaged server with `--host`
 * (src/desktop.ts), which serves the API and the Web UI without a window,
 * loads the page once the server says it is up, and stops the server when
 * the window closes.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const { createUpdates } = require('./updater.cjs');

/** Printed by src/desktop.ts once the app is up, followed by its URL. */
const READY = 'SC_GATE_DL_READY';
const BACKGROUND = '#f4f2ee';

// .env, logins and the browser profile: AppData, never the install folder.
const DATA_DIR =
	process.env.SC_GATE_DL_DATA_DIR ||
	path.join(app.getPath('appData'), 'sc-gate-dl');
app.setPath('userData', path.join(DATA_DIR, 'window'));
const LOG_FILE = path.join(DATA_DIR, 'sc-gate-dl.log');

/** The server to start: the packaged executable, or the source checkout. */
function serverCommand() {
	if (process.env.SC_GATE_DL_SERVER_EXE) {
		return [process.env.SC_GATE_DL_SERVER_EXE, ['--host']];
	}
	if (app.isPackaged) {
		const exe = process.platform === 'win32' ? 'sc-gate-dl.exe' : 'sc-gate-dl';
		return [path.join(process.resourcesPath, 'server', exe), ['--host']];
	}
	return ['bun', [path.join(__dirname, '..', 'src', 'desktop.ts'), '--host']];
}

let window = null;
let server = null;
let ready = false;
let stopping = false;
const recent = [];

function log(text) {
	fs.appendFileSync(LOG_FILE, text);
	for (const line of text.split(/\r?\n/)) {
		if (!line) continue;
		recent.push(line);
		if (recent.length > 30) recent.shift();
	}
}

function escapeHtml(text) {
	return text.replace(
		/[&<>"]/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
	);
}

function page(body) {
	const html = `<!doctype html><meta charset="utf-8"><title>sc-gate-dl</title>
<style>
body{margin:0;height:100vh;display:grid;place-items:center;background:${BACKGROUND};
color:#1c1b19;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:720px;padding:32px}
h1{font-size:22px;font-weight:500;margin:0 0 8px}
p{color:#6b675f;margin:0 0 16px}
pre{background:#fff;border-radius:12px;padding:16px;font:12px/1.5 ui-monospace,Consolas,monospace;
white-space:pre-wrap;max-height:50vh;overflow:auto}
</style><main>${body}</main>`;
	return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function showError(title, hint) {
	if (!window || window.isDestroyed()) return;
	window.loadURL(
		page(`<h1>${escapeHtml(title)}</h1><p>${escapeHtml(hint)}</p>
<pre>${escapeHtml(recent.join('\n'))}</pre>`),
	);
}

function startServer() {
	fs.mkdirSync(DATA_DIR, { recursive: true });
	try {
		fs.renameSync(LOG_FILE, `${LOG_FILE}.old`);
	} catch {
		// No log from an earlier run.
	}
	const [command, args] = serverCommand();
	log(`Starting ${command} ${args.join(' ')} in ${DATA_DIR}\n`);
	server = spawn(command, args, {
		cwd: DATA_DIR,
		env: { ...process.env, SC_GATE_DL_DATA_DIR: DATA_DIR },
		stdio: ['pipe', 'pipe', 'pipe'],
		windowsHide: true,
	});
	let pending = '';
	server.stdout.setEncoding('utf8');
	server.stdout.on('data', (chunk) => {
		log(chunk);
		pending += chunk;
		const lines = pending.split(/\r?\n/);
		pending = lines.pop() ?? '';
		for (const line of lines) {
			if (!ready && line.startsWith(`${READY} `)) {
				ready = true;
				window?.loadURL(line.slice(READY.length + 1).trim());
			}
		}
	});
	server.stderr.setEncoding('utf8');
	server.stderr.on('data', log);
	server.on('error', (error) => {
		log(`${error.message}\n`);
		// It never started, so no exit will follow.
		if (server && !server.pid) server = null;
		showError('sc-gate-dl could not start', error.message);
	});
	server.on('exit', (code) => {
		log(`The server exited (code ${code}).\n`);
		server = null;
		if (stopping) return;
		showError(
			ready ? 'sc-gate-dl stopped' : 'sc-gate-dl could not start',
			`Close this window and open sc-gate-dl again. The full log is in ${LOG_FILE}.`,
		);
	});
}

/** Lets the server close its browsers, then ends it if it does not. */
async function stopServer() {
	const child = server;
	if (!child) return;
	const exited = new Promise((resolve) => child.once('exit', resolve));
	child.stdin.end();
	const timer = new Promise((resolve) => setTimeout(resolve, 20_000));
	if ((await Promise.race([exited.then(() => true), timer])) === true) return;
	if (process.platform === 'win32') {
		spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
	} else {
		child.kill('SIGKILL');
	}
}

function isAppUrl(url) {
	return /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(url);
}

function createWindow() {
	window = new BrowserWindow({
		width: 1280,
		height: 860,
		minWidth: 900,
		minHeight: 600,
		title: 'sc-gate-dl',
		backgroundColor: BACKGROUND,
		icon: path.join(__dirname, 'build', 'icon.png'),
		webPreferences: {
			contextIsolation: true,
			sandbox: true,
			preload: path.join(__dirname, 'preload.cjs'),
		},
	});
	// Links to SoundCloud, releases and the like open in the default browser.
	window.webContents.setWindowOpenHandler(({ url }) => {
		if (/^https?:/.test(url)) void shell.openExternal(url);
		return { action: 'deny' };
	});
	window.webContents.on('will-navigate', (event, url) => {
		if (isAppUrl(url) || url.startsWith('data:')) return;
		event.preventDefault();
		if (/^https?:/.test(url)) void shell.openExternal(url);
	});
	window.on('closed', () => {
		window = null;
	});
	window.loadURL(page('<h1>Starting sc-gate-dl</h1><p>One moment.</p>'));
}

/** Updates only for the installed app, never for a source checkout. */
function loadUpdater() {
	if (!app.isPackaged || process.env.SC_GATE_DL_NO_UPDATES) return null;
	try {
		const { autoUpdater } = require('electron-updater');
		autoUpdater.logger = null;
		return autoUpdater;
	} catch (error) {
		// Too early for the log file: the data folder may not exist yet.
		console.error(`Update: ${error.message}`);
		return null;
	}
}

const updates = createUpdates({
	updater: loadUpdater(),
	send: (state) => {
		if (window && !window.isDestroyed()) {
			window.webContents.send('updates:changed', state);
		}
	},
	beforeInstall: async () => {
		stopping = true;
		await stopServer();
	},
	log: (text) => log(text),
});

/** Only the app's own page may ask about updates. */
function fromApp(event) {
	return isAppUrl(event.senderFrame?.url ?? '');
}

ipcMain.handle('updates:state', (event) =>
	fromApp(event) ? updates.state() : null,
);
ipcMain.handle('updates:check', (event) =>
	fromApp(event) ? updates.check() : null,
);
ipcMain.handle('updates:install', (event) =>
	fromApp(event) ? updates.install() : false,
);

if (!app.requestSingleInstanceLock()) {
	app.quit();
} else {
	app.on('second-instance', () => {
		if (!window) return;
		if (window.isMinimized()) window.restore();
		window.focus();
	});
	app.whenReady().then(() => {
		Menu.setApplicationMenu(null);
		createWindow();
		startServer();
		updates.schedule();
	});
	app.on('window-all-closed', () => app.quit());
	app.on('before-quit', (event) => {
		if (stopping || !server) return;
		event.preventDefault();
		stopping = true;
		// Quit again once the server is gone, so a downloaded update installs.
		void stopServer().finally(() => app.quit());
	});
}

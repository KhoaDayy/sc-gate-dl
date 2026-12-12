/**
 * The packaged app's entry point (`sc-gate-dl.exe`):
 *
 *   sc-gate-dl.exe            opens the desktop app
 *   sc-gate-dl.exe cli [...]  the command line, like `bun start` (setup too)
 *   sc-gate-dl.exe --server   the API server the desktop app starts itself
 *   sc-gate-dl.exe --host     the server and Web UI without a window, for the
 *                             installed app's own window (electron/main.cjs)
 */
import { mkdirSync } from 'node:fs';
import { dataDir } from './appPaths';

// .env, browser-data and logins live next to the executable, or in the data
// folder the installed app names, wherever it was started from (a shortcut
// can start it in another folder).
const DATA_DIR = dataDir();
mkdirSync(DATA_DIR, { recursive: true });
process.chdir(DATA_DIR);

const [command, ...rest] = process.argv.slice(2);

if (command === '--server') {
	await import('./server');
} else if (command === 'cli' || command === 'setup') {
	// The CLI reads its options from argv: drop the subcommand.
	process.argv.splice(2, 1);
	await import('./index');
} else if (command === '--host') {
	const { main } = await import('./desktop');
	await main({ host: true });
} else {
	if (command !== undefined) process.argv.splice(2, 1 + rest.length);
	const { main } = await import('./desktop');
	await main();
}

/**
 * The packaged app's entry point (`sc-gate-dl.exe`):
 *
 *   sc-gate-dl.exe            opens the desktop app
 *   sc-gate-dl.exe cli [...]  the command line, like `bun start` (setup too)
 *   sc-gate-dl.exe --server   the API server the desktop app starts itself
 */
import { dirname } from 'node:path';

// .env, browser-data and downloads live next to the executable, wherever it
// was started from (a shortcut can start it in another folder).
process.chdir(dirname(process.execPath));

const [command, ...rest] = process.argv.slice(2);

if (command === '--server') {
	await import('./server');
} else if (command === 'cli' || command === 'setup') {
	// The CLI reads its options from argv: drop the subcommand.
	process.argv.splice(2, 1);
	await import('./index');
} else {
	if (command !== undefined) process.argv.splice(2, 1 + rest.length);
	const { main } = await import('./desktop');
	await main();
}

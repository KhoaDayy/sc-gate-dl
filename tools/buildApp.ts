/**
 * `bun run build:app [target]`: builds the packaged app into
 * `release/sc-gate-dl-<target>/` — one executable (Bun, the server, the CLI
 * and the launcher together), the built Web UI next to it, and `.env.example`.
 * Bun must be able to fetch the target's runtime when cross-compiling.
 *
 * target: a Bun compile target (default: this machine's), e.g. bun-windows-x64.
 */
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const target =
	process.argv[2] ??
	`bun-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;
const windows = target.includes('windows');
const name = `sc-gate-dl-${target.replace(/^bun-/, '')}`;
const out = join(ROOT, 'release', name);

async function run(command: string[], cwd = ROOT): Promise<string> {
	const proc = Bun.spawn(command, {
		cwd,
		stdout: 'pipe',
		stderr: 'inherit',
	});
	const [text, code] = await Promise.all([
		new Response(proc.stdout).text(),
		proc.exited,
	]);
	if (code !== 0) throw new Error(`"${command.join(' ')}" failed`);
	return text.trim();
}

const commit = await run(['git', 'rev-parse', 'HEAD']).catch(() => '');
// The release tag, set by the release workflow; the app checks GitHub for a
// newer one. A local build has none and does not check.
const version = process.env.SC_GATE_DL_VERSION?.trim() ?? '';

console.log('Building the Web UI...');
await run([process.execPath, 'run', 'build'], join(ROOT, 'webui'));

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

console.log(`Compiling for ${target}...`);
const exe = join(out, windows ? 'sc-gate-dl.exe' : 'sc-gate-dl');
await run([
	process.execPath,
	'build',
	'--compile',
	`--target=${target}`,
	'--minify-syntax',
	// Only reached by a soundcloud.ts helper this app never calls.
	'--external',
	'ffmpeg-static',
	'--define',
	`SC_GATE_DL_BUILD_COMMIT=${JSON.stringify(commit || 'unknown')}`,
	'--define',
	`SC_GATE_DL_BUILD_VERSION=${JSON.stringify(version)}`,
	...(windows ? ['--windows-title=sc-gate-dl'] : []),
	join(ROOT, 'src', 'app.ts'),
	'--outfile',
	exe,
]);

await cp(join(ROOT, 'webui', 'dist'), join(out, 'webui', 'dist'), {
	recursive: true,
});
await cp(join(ROOT, '.env.example'), join(out, '.env.example'));
const app = windows ? 'sc-gate-dl.exe' : './sc-gate-dl';
await writeFile(
	join(out, 'README.txt'),
	`sc-gate-dl ${version || commit.slice(0, 7)}

Needs FFmpeg (ffmpeg and ffprobe) and yt-dlp on your PATH.

Open the app (double-click it, or run ${app}), then sign in under
Settings > Accounts and fill in Settings > Gate details.

Everything it keeps (.env, browser-data) stays in this folder. To update,
unzip a newer release over this folder: your settings and logins stay.
Docs: https://github.com/KhoaDayy/sc-gate-dl
`.replace(/\n/g, windows ? '\r\n' : '\n'),
);

console.log(`Built ${out}`);

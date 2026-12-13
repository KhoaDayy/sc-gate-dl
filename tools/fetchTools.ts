/**
 * Puts the tools the Windows app ships with into `<dir>/bin`, where the
 * server looks before `PATH` (src/toolBins.ts):
 *
 * - ffmpeg.exe and ffprobe.exe with their DLLs: BtbN's LGPL build of the
 *   newest FFmpeg release series, with shared libraries so the two share
 *   one copy of them.
 * - yt-dlp.exe: the newest yt-dlp release.
 * - curl-impersonate/: curl-impersonate.exe and the wrapper for its newest
 *   Chrome target (src/chromeCurl.ts reads the target from its name).
 *
 * FFmpeg and yt-dlp are checked against the checksums their releases
 * publish. curl-impersonate publishes none, so its version and checksum are
 * pinned here: to update, change both.
 *
 * Usage: bun run ./tools/fetchTools.ts <dir>
 */
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FFMPEG_RELEASE =
	'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest';
const YT_DLP_REPO = 'https://github.com/yt-dlp/yt-dlp';
const CURL_IMPERSONATE_REPO = 'https://github.com/lexiforest/curl-impersonate';
const CURL_IMPERSONATE_VERSION = 'v2.4.2';
const CURL_IMPERSONATE_SHA256 =
	'298626c1a8658012e3c33941dca5602a2ea544677f505e349c5777693ea8425c';

async function download(url: string): Promise<Uint8Array> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	return new Uint8Array(await response.arrayBuffer());
}

async function downloadText(url: string): Promise<string> {
	return new TextDecoder().decode(await download(url));
}

/** `sha256  name` lines, as `sha256sum` writes them. */
export function parseChecksums(text: string): Map<string, string> {
	const sums = new Map<string, string>();
	for (const line of text.split(/\r?\n/)) {
		const match = line.trim().match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
		if (match?.[1] && match[2]) sums.set(match[2], match[1].toLowerCase());
	}
	return sums;
}

/** The LGPL shared Windows build of the newest release series in the list. */
export function pickFfmpegBuild(names: Iterable<string>): string {
	let best: { name: string; version: number } | undefined;
	for (const name of names) {
		const match = name.match(
			/^ffmpeg-n(\d+)\.(\d+)-latest-win64-lgpl-shared-\d+\.\d+\.zip$/,
		);
		if (!match) continue;
		const version = Number(match[1]) * 1000 + Number(match[2]);
		if (!best || version > best.version) best = { name, version };
	}
	if (!best) throw new Error('No LGPL shared Windows build of FFmpeg found');
	return best.name;
}

function checked(
	bytes: Uint8Array,
	expected: string | undefined,
	name: string,
) {
	if (!expected) throw new Error(`No checksum published for ${name}`);
	const actual = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
	if (actual !== expected) {
		throw new Error(`${name}: checksum ${actual}, expected ${expected}`);
	}
	return bytes;
}

/** The wrapper for the newest plain Chrome target, such as curl_chrome154.bat. */
export function pickChromeWrapper(names: Iterable<string>): string {
	let best: { name: string; version: number } | undefined;
	for (const name of names) {
		const version = Number(name.match(/^curl_chrome(\d+)\.bat$/)?.[1]);
		if (version > (best?.version ?? 0)) best = { name, version };
	}
	if (!best) throw new Error('No Chrome wrapper in curl-impersonate');
	return best.name;
}

async function untar(archive: string, into: string): Promise<void> {
	const proc = Bun.spawn(['tar', '-xzf', archive, '-C', into], {
		stdout: 'inherit',
		stderr: 'inherit',
	});
	if ((await proc.exited) !== 0)
		throw new Error(`Could not extract ${archive}`);
}

async function unzip(zip: string, into: string): Promise<void> {
	// Windows' tar is bsdtar, which reads zip files.
	const command =
		process.platform === 'win32'
			? ['tar', '-xf', zip, '-C', into]
			: ['unzip', '-q', zip, '-d', into];
	const proc = Bun.spawn(command, { stdout: 'inherit', stderr: 'inherit' });
	if ((await proc.exited) !== 0) throw new Error(`Could not extract ${zip}`);
}

export async function fetchTools(dir: string): Promise<void> {
	const bin = join(dir, 'bin');
	await rm(bin, { recursive: true, force: true });
	await mkdir(bin, { recursive: true });
	const work = await mkdtemp(join(tmpdir(), 'sc-gate-dl-tools-'));
	try {
		const ffmpegSums = parseChecksums(
			await downloadText(`${FFMPEG_RELEASE}/checksums.sha256`),
		);
		const ffmpegZip = pickFfmpegBuild(ffmpegSums.keys());
		console.log(`Downloading ${ffmpegZip}...`);
		const zipPath = join(work, ffmpegZip);
		await Bun.write(
			zipPath,
			checked(
				await download(`${FFMPEG_RELEASE}/${ffmpegZip}`),
				ffmpegSums.get(ffmpegZip),
				ffmpegZip,
			),
		);
		await unzip(zipPath, work);
		const ffmpegDir = join(work, ffmpegZip.replace(/\.zip$/, ''));
		for (const file of await readdir(join(ffmpegDir, 'bin'))) {
			// ffplay is a player; the app never starts it.
			if (
				file === 'ffmpeg.exe' ||
				file === 'ffprobe.exe' ||
				/\.dll$/i.test(file)
			) {
				await copyFile(join(ffmpegDir, 'bin', file), join(bin, file));
			}
		}
		await copyFile(
			join(ffmpegDir, 'LICENSE.txt'),
			join(bin, 'FFMPEG-LICENSE.txt'),
		);

		// The checksums and the program both come from the latest release; a
		// release made in between fails the check rather than shipping.
		const ytDlpRelease = `${YT_DLP_REPO}/releases/latest/download`;
		console.log('Downloading yt-dlp...');
		const ytDlpSums = parseChecksums(
			await downloadText(`${ytDlpRelease}/SHA2-256SUMS`),
		);
		await Bun.write(
			join(bin, 'yt-dlp.exe'),
			checked(
				await download(`${ytDlpRelease}/yt-dlp.exe`),
				ytDlpSums.get('yt-dlp.exe'),
				'yt-dlp.exe',
			),
		);

		const curlArchive = `curl-impersonate-${CURL_IMPERSONATE_VERSION}.x86_64-win32.tar.gz`;
		console.log(`Downloading ${curlArchive}...`);
		const curlArchivePath = join(work, curlArchive);
		await Bun.write(
			curlArchivePath,
			checked(
				await download(
					`${CURL_IMPERSONATE_REPO}/releases/download/${CURL_IMPERSONATE_VERSION}/${curlArchive}`,
				),
				CURL_IMPERSONATE_SHA256,
				curlArchive,
			),
		);
		const curlWork = join(work, 'curl-impersonate');
		await mkdir(curlWork);
		await untar(curlArchivePath, curlWork);
		const curlFiles = await readdir(curlWork);
		const curlDir = join(bin, 'curl-impersonate');
		await mkdir(curlDir);
		for (const file of [
			'curl-impersonate.exe',
			pickChromeWrapper(curlFiles),
			...curlFiles.filter((file) => file.startsWith('LICENSE')),
		]) {
			await copyFile(join(curlWork, file), join(curlDir, file));
		}

		await Bun.write(
			join(bin, 'SOURCES.txt'),
			`These tools ship with sc-gate-dl. The app uses them from this folder;
a yt-dlp on your PATH is used first, so you can keep it up to date.

ffmpeg.exe, ffprobe.exe and the DLLs: FFmpeg, LGPL (see FFMPEG-LICENSE.txt).
  Build: ${ffmpegZip} from https://github.com/BtbN/FFmpeg-Builds
  Source: https://github.com/FFmpeg/FFmpeg and the build scripts above.

yt-dlp.exe: the latest yt-dlp release on ${new Date().toISOString().slice(0, 10)}, Unlicense.
  ${YT_DLP_REPO}

curl-impersonate: curl-impersonate ${CURL_IMPERSONATE_VERSION}, MIT and the
licenses of the libraries it includes (curl-impersonate/LICENSE*).
  ${CURL_IMPERSONATE_REPO}
`.replace(/\n/g, '\r\n'),
		);
	} finally {
		await rm(work, { recursive: true, force: true });
	}
	console.log(`Tools are in ${bin}`);
}

if (import.meta.main) {
	const dir = process.argv[2];
	if (!dir) {
		console.error('Usage: bun run ./tools/fetchTools.ts <dir>');
		process.exit(1);
	}
	await fetchTools(resolve(dir));
}

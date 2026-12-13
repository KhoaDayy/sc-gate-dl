import { afterAll, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findTool } from './toolBins';

const root = await mkdtemp(join(tmpdir(), 'tool-bins-'));
const bundled = join(root, 'bin');
const onPath = join(root, 'path');
const missing = join(root, 'missing');
const exe = process.platform === 'win32' ? '.exe' : '';

await mkdir(bundled);
await mkdir(onPath);
async function tool(dir: string, name: string): Promise<string> {
	const file = join(dir, `${name}${exe}`);
	await writeFile(file, '');
	await chmod(file, 0o755);
	return file;
}
const bundledFfmpeg = await tool(bundled, 'ffmpeg');
const pathFfmpeg = await tool(onPath, 'ffmpeg');
const bundledYtDlp = await tool(bundled, 'yt-dlp');
const pathYtDlp = await tool(onPath, 'yt-dlp');

afterAll(() => rm(root, { recursive: true, force: true }));

test('the copy the app ships with wins over PATH', () => {
	expect(findTool('ffmpeg', { bundledDir: bundled, path: onPath })).toBe(
		bundledFfmpeg,
	);
});

test('without a bundled copy, PATH is used', () => {
	expect(findTool('ffmpeg', { bundledDir: missing, path: onPath })).toBe(
		pathFfmpeg,
	);
});

test('preferPath looks on PATH first and falls back to the bundled copy', () => {
	const options = { bundledDir: bundled, preferPath: true };
	expect(findTool('yt-dlp', { ...options, path: onPath })).toBe(pathYtDlp);
	expect(findTool('yt-dlp', { ...options, path: missing })).toBe(bundledYtDlp);
});

test('a tool found nowhere is null', () => {
	expect(findTool('ffprobe', { bundledDir: bundled, path: onPath })).toBeNull();
});

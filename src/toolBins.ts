import { join } from 'node:path';
import { APP_ROOT } from './appPaths';

/**
 * Where the packaged app keeps the tools it ships with (ffmpeg, ffprobe and
 * yt-dlp on Windows): `bin` beside the executable. From source there is
 * usually none, and the tools come from `PATH`.
 */
export const BUNDLED_BIN_DIR = join(APP_ROOT, 'bin');

export type FindToolOptions = {
	/**
	 * Look on `PATH` before the bundled copy. For yt-dlp, which sites break
	 * often: a copy the user keeps up to date wins over the one we shipped.
	 */
	preferPath?: boolean;
	bundledDir?: string;
	path?: string;
};

/** The full path of a tool, from the app's own `bin` or `PATH`; else null. */
export function findTool(
	name: string,
	{
		preferPath = false,
		bundledDir = BUNDLED_BIN_DIR,
		path = process.env.PATH ?? '',
	}: FindToolOptions = {},
): string | null {
	const bundled = () => Bun.which(name, { PATH: bundledDir });
	const onPath = () => Bun.which(name, { PATH: path });
	return preferPath ? (onPath() ?? bundled()) : (bundled() ?? onPath());
}

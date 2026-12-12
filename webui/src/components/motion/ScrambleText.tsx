import { useLayoutEffect, useRef } from 'react';
import { prefersReducedMotion } from './springs';
import { useMotion } from './useMotion';

const GLYPHS =
	'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#%&*+=/<>';
const FLICKER = 0.055;

interface Cell {
	to: string;
	at: number;
	tick: number;
	done: boolean;
}

/**
 * Text that decodes when it changes: each letter flickers through random
 * glyphs every .055 s and settles on the right one, left to right (.035 s
 * apart plus up to .28 s of chance). A longer old text scrambles away at its
 * end. Rebuilt from DesignBookmark's Motion Studies "Scramble text" (MIT).
 */
export function ScrambleText({
	text,
	className,
}: {
	text: string;
	className?: string;
}) {
	const el = useRef<HTMLSpanElement>(null);
	const st = useRef({ clock: 0, cells: [] as Cell[], shown: '' });

	const poke = useMotion(
		(dt) => {
			st.current.clock += dt;
		},
		() => {
			const s = st.current;
			if (!s.cells.length) return true;
			let left = 0;
			let out = '';
			for (const c of s.cells) {
				if (c.done || s.clock >= c.at) {
					c.done = true;
					out += c.to;
					continue;
				}
				left++;
				if (c.to === ' ') out += ' ';
				else out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? '';
			}
			if (el.current && s.clock >= (s.cells[0]?.tick ?? 0)) {
				el.current.textContent = out;
				for (const c of s.cells) c.tick = s.clock + FLICKER;
			}
			if (!left) {
				s.cells = [];
				if (el.current) el.current.textContent = text;
				return true;
			}
			return false;
		},
	);

	useLayoutEffect(() => {
		const s = st.current;
		if (s.shown === text) return;
		const first = s.shown === '';
		s.shown = text;
		if (first || prefersReducedMotion()) {
			s.cells = [];
			if (el.current) el.current.textContent = text;
			return;
		}
		const n = Math.max(text.length, el.current?.textContent?.length ?? 0);
		s.cells = Array.from({ length: n }, (_, i) => ({
			to: text[i] ?? '',
			at: s.clock + 0.18 + i * 0.035 + Math.random() * 0.28,
			tick: 0,
			done: false,
		}));
		poke();
	}, [text, poke]);

	return (
		<span className={className}>
			<span className="visually-hidden">{text}</span>
			<span ref={el} aria-hidden="true" className="scr" />
		</span>
	);
}

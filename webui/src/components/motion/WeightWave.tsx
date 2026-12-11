import { useRef } from 'react';
import { clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * Weight wave, after DesignBookmark's (MIT). Each letter's weight is a spring
 * (260/22) pulled toward a bell curve around the pointer, so a swell of bold
 * rolls through the word; the swell itself follows on 150/22. Here the swell
 * sweeps through once when the page opens, then waits for the pointer, since
 * the word sits in a sidebar that is always on screen.
 */

const SPREAD = 0.13; // width of the swell, as a share of the word

type Props = {
	text: string;
	light?: number;
	bold?: number;
	className?: string;
};

export function WeightWave({
	text,
	light = 400,
	bold = 800,
	className = '',
}: Props) {
	const root = useRef<HTMLSpanElement>(null);
	const s = useRef({
		focus: S(-0.2, 150, 22),
		letters: [...text].map(() => S(light, 260, 22)),
		intro: 0 as number | null,
	});

	const poke = useMotion(
		(dt) => {
			const st = s.current;
			if (st.intro !== null) {
				// One sweep from left to right, then park past the end.
				st.intro += dt;
				st.focus.t = -0.2 + 1.5 * clamp(st.intro / 1.6, 0, 1);
				if (st.intro > 1.6) st.intro = null;
			}
			step(st.focus, dt);
			for (const l of st.letters) step(l, dt);
		},
		() => {
			const el = root.current;
			if (!el) return true;
			const st = s.current;
			const spans = [...el.children] as HTMLElement[];
			const total = el.offsetWidth || 1;
			// Read every centre first, then write, so the line lays out once a frame.
			const centres = spans.map(
				(sp) => (sp.offsetLeft - el.offsetLeft + sp.offsetWidth / 2) / total,
			);
			spans.forEach((sp, k) => {
				const l = st.letters[k];
				if (!l) return;
				const d = ((centres[k] ?? 0) - st.focus.x) / SPREAD;
				l.t = light + (bold - light) * Math.exp(-d * d);
				sp.style.fontWeight = clamp(l.x, 100, 900).toFixed(1);
			});
			return (
				st.intro === null &&
				[st.focus, ...st.letters].map((sp) => settle(sp, 0.05)).every(Boolean)
			);
		},
	);

	return (
		<span
			ref={root}
			className={`wave ${className}`}
			role="img"
			aria-label={text}
			onPointerMove={(e) => {
				const r = e.currentTarget.getBoundingClientRect();
				s.current.intro = null;
				s.current.focus.t = (e.clientX - r.left) / r.width;
				poke();
			}}
			onPointerLeave={() => {
				s.current.focus.t = -0.2;
				poke();
			}}
		>
			{[...text].map((ch, i) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: letters of a fixed word.
					key={i}
					className="wave-ch"
					aria-hidden="true"
				>
					{ch}
				</span>
			))}
		</span>
	);
}

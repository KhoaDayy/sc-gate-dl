import { useEffect, useRef } from 'react';
import { after, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * A word whose letters are little drums with the letter on them twice. When
 * the pointer enters the nearest button or link, the drums turn one after
 * another (.03 s apart, 380/24 each), so the word rolls over left to right,
 * and turn back the same way on leave. Rebuilt from DesignBookmark's Motion
 * Studies "Roll links" (MIT).
 */
export function RollText({ text }: { text: string }) {
	const root = useRef<HTMLSpanElement>(null);
	const letters = useRef<ReturnType<typeof S>[]>([]);
	if (letters.current.length !== text.length)
		letters.current = [...text].map(() => S(0, 380, 24));

	const poke = useMotion(
		(dt) => {
			for (const l of letters.current) step(l, dt);
		},
		() => {
			const drums = root.current
				? [...root.current.querySelectorAll<HTMLElement>('.roll-in')]
				: [];
			let still = true;
			letters.current.forEach((l, k) => {
				const d = drums[k];
				if (d) d.style.transform = `translateY(${(-l.x * 50).toFixed(2)}%)`;
				still = settle(l, 0.002) && still;
			});
			return still;
		},
	);

	useEffect(() => {
		const host = root.current?.closest<HTMLElement>('button, a');
		if (!host) return;
		let on = false;
		const turn = (to: number) => {
			on = to === 1;
			letters.current.forEach((l, k) => {
				after(k * 0.03, () => {
					if (on !== (to === 1)) return;
					l.t = to;
					poke();
				});
			});
		};
		const enter = () => turn(1);
		const leave = () => turn(0);
		host.addEventListener('pointerenter', enter);
		host.addEventListener('pointerleave', leave);
		return () => {
			host.removeEventListener('pointerenter', enter);
			host.removeEventListener('pointerleave', leave);
		};
	}, [poke]);

	return (
		<span ref={root} className="roll">
			<span className="visually-hidden">{text}</span>
			{[...text].map((ch, k) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: letters of one word never move.
				<span key={k} className="roll-ch" aria-hidden="true">
					<span className="roll-in">
						<i>{ch}</i>
						<i>{ch}</i>
					</span>
				</span>
			))}
		</span>
	);
}

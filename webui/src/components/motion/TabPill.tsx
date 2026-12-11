import type { ReactNode } from 'react';
import { useLayoutEffect, useRef } from 'react';
import { S, settle, step, tune } from './springs';
import { useMotion } from './useMotion';

export interface TabPillOption<T extends string> {
	value: T;
	label: string;
	icon?: ReactNode;
}

/**
 * Tabs with a pill under the active one. The edge in the direction of travel
 * is stiff (620/40) and the other soft (170/19), so the pill stretches toward
 * the new tab and then pulls its tail in. Rebuilt from DesignBookmark's
 * Motion Studies "Tab pill" (MIT).
 */
export function TabPill<T extends string>({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: TabPillOption<T>[];
	value: T;
	onChange: (value: T) => void;
}) {
	const pill = useRef<HTMLSpanElement>(null);
	const tabs = useRef<(HTMLButtonElement | null)[]>([]);
	const st = useRef({ A: S(0), B: S(0), cur: -1 });

	const poke = useMotion(
		(dt) => {
			step(st.current.A, dt);
			step(st.current.B, dt);
		},
		() => {
			const { A, B } = st.current;
			if (pill.current) {
				pill.current.style.transform = `translateX(${A.x.toFixed(2)}px)`;
				pill.current.style.width = `${Math.max(0, B.x - A.x).toFixed(2)}px`;
			}
			return settle(A, 0.05) && settle(B, 0.05);
		},
	);

	const index = Math.max(
		0,
		options.findIndex((o) => o.value === value),
	);

	useLayoutEffect(() => {
		const s = st.current;
		const el = tabs.current[index];
		if (!el) return;
		const snap = s.cur === -1;
		const dir = index > s.cur ? 1 : -1;
		s.cur = index;
		s.A.t = el.offsetLeft;
		s.B.t = el.offsetLeft + el.offsetWidth;
		if (dir > 0) {
			tune(s.B, 620, 40);
			tune(s.A, 170, 19);
		} else {
			tune(s.A, 620, 40);
			tune(s.B, 170, 19);
		}
		if (snap) {
			s.A.x = s.A.t;
			s.B.x = s.B.t;
		}
		poke();
	}, [index, poke]);

	const move = (to: number) => {
		const next = options[(to + options.length) % options.length];
		if (!next) return;
		onChange(next.value);
		tabs.current[(to + options.length) % options.length]?.focus();
	};

	return (
		<div className="tabp" role="tablist" aria-label={label}>
			<span ref={pill} className="tabp-pill" aria-hidden="true" />
			{options.map((o, i) => (
				<button
					key={o.value}
					ref={(el) => {
						tabs.current[i] = el;
					}}
					type="button"
					className="tabp-tab"
					role="tab"
					aria-selected={i === index}
					tabIndex={i === index ? 0 : -1}
					onClick={() => onChange(o.value)}
					onKeyDown={(e) => {
						if (e.key === 'ArrowRight') move(i + 1);
						else if (e.key === 'ArrowLeft') move(i - 1);
						else return;
						e.preventDefault();
					}}
				>
					{o.icon}
					{o.label}
				</button>
			))}
		</div>
	);
}

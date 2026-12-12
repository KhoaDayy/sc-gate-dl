import type { ReactNode, RefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * The detail part of an expand card. Opening, the height grows on a soft
 * spring (240/21) and the content fades and slides up 10px .16 s later
 * (260/28); closing, both go back at once. Rebuilt from DesignBookmark's
 * Motion Studies "Expand card" (MIT).
 */
export function Expand({
	open,
	children,
	id,
}: {
	open: boolean;
	children: ReactNode;
	id?: string;
}) {
	const outer = useRef<HTMLDivElement>(null);
	const openAtMount = useRef(open).current;
	const inner = useRef<HTMLDivElement>(null);
	const st = useRef({
		p: S(open ? 1 : 0, 240, 21),
		a: S(open ? 1 : 0, 260, 28),
		h: 0,
	});

	const poke = useMotion(
		(dt) => {
			step(st.current.p, dt);
			step(st.current.a, dt);
		},
		() => {
			const { p, a, h } = st.current;
			const o = outer.current;
			const i = inner.current;
			const still = settle(p, 0.002) && settle(a, 0.002);
			if (o) {
				o.style.height =
					still && p.x === 1
						? 'auto'
						: `${(Math.max(0, p.x) * h).toFixed(2)}px`;
				o.style.visibility = still && p.x === 0 ? 'hidden' : '';
			}
			if (i) {
				i.style.opacity = clamp(a.x, 0, 1).toFixed(3);
				i.style.transform = `translateY(${((1 - a.x) * 10).toFixed(2)}px)`;
			}
			return still;
		},
	);

	useLayoutEffect(() => {
		const i = inner.current;
		if (!i) return;
		const measure = () => {
			st.current.h = i.offsetHeight;
			poke();
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(i);
		return () => ro.disconnect();
	}, [poke]);

	useLayoutEffect(() => {
		const { p, a } = st.current;
		p.t = open ? 1 : 0;
		let timer: ReturnType<typeof after> | null = null;
		if (open)
			timer = after(0.16, () => {
				a.t = 1;
				poke();
			});
		else a.t = 0;
		poke();
		return () => cancel(timer);
	}, [open, poke]);

	return (
		<div
			ref={outer}
			id={id}
			className="xpand"
			style={{
				height: openAtMount ? 'auto' : 0,
				visibility: openAtMount ? undefined : 'hidden',
			}}
		>
			<div ref={inner} className="xpand-in">
				{children}
			</div>
		</div>
	);
}

/**
 * Rises in when mounted: fades in and comes up 18px on its own spring
 * (260/22), [index] steps of .05 s after .08 s, as the links of
 * DesignBookmark's "Dynamic menu" do. With [leaving] it drops back and then
 * calls [onGone].
 */
export function Rise({
	index = 0,
	leaving = false,
	onGone,
	as: Tag = 'div',
	className,
	children,
	...rest
}: {
	index?: number;
	leaving?: boolean;
	onGone?: () => void;
	as?: 'div' | 'li' | 'section' | 'p';
	className?: string;
	children: ReactNode;
} & Record<`data-${string}` | `aria-${string}`, string | undefined>) {
	const el = useRef<HTMLElement>(null);
	const s = useRef(S(0, 260, 22));
	const gone = useRef(onGone);
	gone.current = onGone;
	const left = useRef(leaving);
	left.current = leaving;

	const poke = useMotion(
		(dt) => step(s.current, dt),
		() => {
			const x = s.current.x;
			const node = el.current;
			const still = settle(s.current, 0.002);
			if (node) {
				node.style.opacity = clamp(x, 0, 1).toFixed(3);
				node.style.transform =
					still && x === 1 ? '' : `translateY(${((1 - x) * 18).toFixed(2)}px)`;
			}
			if (still && x === 0 && left.current) gone.current?.();
			return still;
		},
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the delay is read on mount.
	useLayoutEffect(() => {
		const timer = after(0.08 + Math.min(index, 12) * 0.05, () => {
			if (!leaving) s.current.t = 1;
			poke();
		});
		return () => cancel(timer);
	}, []);

	useLayoutEffect(() => {
		if (!leaving) return;
		s.current.t = 0;
		s.current.k = 420;
		poke();
	}, [leaving, poke]);

	return (
		<Tag
			ref={el as never}
			className={className}
			style={{ opacity: 0, transform: 'translateY(18px)' }}
			{...rest}
		>
			{children}
		</Tag>
	);
}

/**
 * Raises the children of [ref] in on mount, one after another, the same way
 * {@link Rise} does: for a whole view arriving.
 */
export function useStaggerIn(ref: RefObject<HTMLElement | null>): void {
	const springs = useRef<{ el: HTMLElement; s: ReturnType<typeof S> }[]>([]);
	const poke = useMotion(
		(dt) => {
			for (const it of springs.current) step(it.s, dt);
		},
		() => {
			let still = true;
			for (const { el, s } of springs.current) {
				const done = settle(s, 0.002);
				el.style.opacity = done ? '' : clamp(s.x, 0, 1).toFixed(3);
				el.style.transform = done
					? ''
					: `translateY(${((1 - s.x) * 18).toFixed(2)}px)`;
				still = done && still;
			}
			if (still) springs.current = [];
			return still;
		},
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on mount.
	useLayoutEffect(() => {
		const kids = ref.current ? [...ref.current.children] : [];
		springs.current = kids.map((el, i) => {
			const s = S(0, 260, 22);
			after(0.04 + Math.min(i, 8) * 0.05, () => {
				s.t = 1;
				poke();
			});
			const node = el as HTMLElement;
			node.style.opacity = '0';
			node.style.transform = 'translateY(18px)';
			return { el: node, s };
		});
		poke();
	}, []);
}

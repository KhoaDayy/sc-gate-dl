import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/** One state of the island: its content and the size it grows to. */
export interface IslandShape {
	/** Changing the key swaps the content; the same key only updates it. */
	key: string;
	width: number;
	height: number;
	content: ReactNode;
}

interface Layer {
	key: string;
	content: ReactNode;
	/** 0 = hidden and blurred, 1 = shown. */
	s: ReturnType<typeof S>;
}

/** Width and height: about 0.19 s to the peak, as the reference reaches it. */
const SIZE: [number, number] = [520, 27];
/** Content blurs out fast and the next fades in a frame later. */
const OUT: [number, number] = [900, 50];
const IN: [number, number] = [900, 50];
const IN_DELAY = 0.033;
const SIZE_DELAY = 0.033;
const BLUR = 8;

/**
 * A black pill that grows into whatever it has to show and shrinks back. The
 * width and height each ride a spring, the corner stays half the height, and
 * on a new key the old content blurs away while the new one sharpens in.
 * Rebuilt from DesignBookmark's Motion Studies "Morph island" by measuring its
 * preview frame by frame (see docs/desktop.md).
 */
export function MorphIsland({
	shape,
	label,
	onClick,
	hidden = false,
}: {
	shape: IslandShape;
	label: string;
	onClick?: () => void;
	/** Shrinks away; nothing to show. */
	hidden?: boolean;
}) {
	const box = useRef<HTMLButtonElement>(null);
	const layerEls = useRef(new Map<string, HTMLDivElement>());
	const st = useRef({
		W: S(shape.width, ...SIZE),
		H: S(shape.height, ...SIZE),
	});
	const [layers, setLayers] = useState<Layer[]>(() => [
		{ key: shape.key, content: shape.content, s: S(1, ...IN) },
	]);
	const live = useRef(layers);
	live.current = layers;

	const poke = useMotion(
		(dt) => {
			step(st.current.W, dt);
			step(st.current.H, dt);
			for (const l of live.current) step(l.s, dt);
		},
		() => {
			const { W, H } = st.current;
			const el = box.current;
			if (el) {
				el.style.width = `${Math.max(0, W.x).toFixed(2)}px`;
				el.style.height = `${Math.max(0, H.x).toFixed(2)}px`;
				el.style.borderRadius = `${(Math.max(0, H.x) / 2).toFixed(2)}px`;
			}
			let still = settle(W, 0.05) && settle(H, 0.05);
			for (const l of live.current) {
				const node = layerEls.current.get(l.key);
				const o = clamp(l.s.x, 0, 1);
				if (node) {
					node.style.opacity = o.toFixed(3);
					node.style.filter =
						o > 0.995 ? '' : `blur(${((1 - o) * BLUR).toFixed(2)}px)`;
				}
				still = settle(l.s, 0.005) && still;
			}
			return still;
		},
	);

	// A new key: the current layer leaves, the new one arrives a frame later.
	const pending = useRef<ReturnType<typeof after> | null>(null);
	const resize = useRef<ReturnType<typeof after> | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: content is read on a new key; later content goes through `shown`.
	useLayoutEffect(() => {
		const s = st.current;
		const top = live.current[live.current.length - 1];
		if (top?.key === shape.key) {
			s.W.t = shape.width;
			s.H.t = shape.height;
			poke();
			return;
		}
		// The size follows a frame after the content starts to blur away.
		cancel(resize.current);
		resize.current = after(SIZE_DELAY, () => {
			s.W.t = shape.width;
			s.H.t = shape.height;
			poke();
		});
		const incoming: Layer = {
			key: shape.key,
			content: shape.content,
			s: S(0, ...IN),
		};
		for (const l of live.current) {
			l.s.k = OUT[0];
			l.s.c = Math.max(l.s.c, OUT[1]);
			l.s.t = 0;
		}
		setLayers((current) => [
			...current.filter((l) => l.key !== shape.key),
			incoming,
		]);
		cancel(pending.current);
		pending.current = after(IN_DELAY, () => {
			incoming.s.t = 1;
			poke();
		});
		after(0.4, () =>
			setLayers((current) =>
				current.filter((l, i) => l.s.t === 1 || i === current.length - 1),
			),
		);
		poke();
	}, [shape.key, shape.width, shape.height, poke]);

	// The shown layer always has the latest content (a percent that ticks up).
	const shown = layers.map((l, i) =>
		i === layers.length - 1 && l.key === shape.key
			? { ...l, content: shape.content }
			: l,
	);

	const Tag = onClick ? 'button' : 'div';
	return (
		<Tag
			ref={box as never}
			type={onClick ? 'button' : undefined}
			className="isl"
			data-hidden={hidden || undefined}
			aria-hidden={hidden || undefined}
			tabIndex={hidden ? -1 : undefined}
			aria-label={label}
			onClick={onClick}
		>
			{shown.map((l) => (
				<div
					key={l.key}
					ref={(el) => {
						if (el) layerEls.current.set(l.key, el);
						else layerEls.current.delete(l.key);
					}}
					className="isl-layer"
					aria-hidden={l.key !== shape.key || undefined}
				>
					{l.content}
				</div>
			))}
		</Tag>
	);
}

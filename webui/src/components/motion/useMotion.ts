import { useCallback, useEffect, useRef } from 'react';
import { type MotionComponent, register, wake } from './springs';

/**
 * Registers a component with the spring loop for as long as it is mounted.
 * [frame] and [render] may change every render; the loop always calls the
 * latest. Returns `poke()`, to call after changing a target.
 */
export function useMotion(
	frame: (dt: number) => void,
	render: () => boolean | undefined,
): () => void {
	const latest = useRef({ frame, render });
	latest.current = { frame, render };
	const comp = useRef<MotionComponent | null>(null);

	useEffect(() => {
		const c: MotionComponent = {
			frame: (dt) => latest.current.frame(dt),
			render: () => latest.current.render(),
		};
		comp.current = c;
		const off = register(c);
		return () => {
			off();
			comp.current = null;
		};
	}, []);

	return useCallback(() => {
		if (comp.current) wake(comp.current);
	}, []);
}

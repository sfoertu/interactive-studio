import { useLayoutEffect, useState, type RefObject } from 'react';

/** Tracks an element's content-box size. */
export function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** Largest box with the given aspect ratio that fits inside `ref`. */
export function useFitBox(ref: RefObject<HTMLElement | null>, ratio: number) {
  const { width, height } = useElementSize(ref);
  if (!width || !height) return { width: 0, height: 0 };
  let w = width;
  let h = w / ratio;
  if (h > height) {
    h = height;
    w = h * ratio;
  }
  return { width: Math.floor(w), height: Math.floor(h) };
}

export const ratioOf = (aspect: '16:9' | '9:16') => (aspect === '16:9' ? 16 / 9 : 9 / 16);

/** Défilement natif vers le champ actif, dans la zone disponible au-dessus du pied. */
import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { Keyboard, ScrollView, TextInput, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

type Input = ComponentRef<typeof TextInput>;
const GAP = 16;

export function useInputScroll() {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const active = useRef<Input | null>(null);
  const offset = useRef(0);
  const frame = useRef<number | null>(null);

  const reveal = useCallback(() => {
    const input = active.current;
    const scroll = scrollRef.current;
    if (!input || !scroll) return;
    scroll.measureInWindow((_, top, __, viewportHeight) => {
      if (viewportHeight <= 0 || active.current !== input) return;
      input.measureInWindow((___, inputTop, ____, inputHeight) => {
        if (active.current !== input || scrollRef.current !== scroll) return;
        const bottom = top + viewportHeight - GAP;
        const visibleTop = top + GAP;
        // Un champ plus grand que la zone disponible garde son début accessible.
        const delta = inputTop < visibleTop || inputHeight > viewportHeight - 2 * GAP
          ? inputTop - visibleTop
          : Math.max(0, inputTop + inputHeight - bottom);
        if (Math.abs(delta) > 1) scroll.scrollTo({ y: Math.max(0, offset.current + delta), animated: true });
      });
    });
  }, []);

  const schedule = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => { frame.current = null; reveal(); });
  }, [reveal]);

  useEffect(() => {
    // Recalculer après l'ouverture effective du clavier et après ses changements de taille.
    const shown = Keyboard.addListener('keyboardDidShow', schedule);
    const changed = Keyboard.addListener('keyboardDidChangeFrame', schedule);
    return () => {
      shown.remove(); changed.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      active.current = null;
    };
  }, [schedule]);

  const focus = useCallback((input: Input | null) => { active.current = input; schedule(); }, [schedule]);
  const blur = useCallback((input: Input | null) => { if (active.current === input) active.current = null; }, []);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  return {
    focus, blur, reveal: schedule,
    scrollViewProps: { ref: scrollRef, onScroll, onLayout: schedule, scrollEventThrottle: 16 },
  };
}

import { useRef, type MouseEvent, type PointerEvent } from 'react';

// Closes a <dialog> on a click that both starts and ends on its backdrop.
// A drag that begins inside the panel and is released outside does not count.
export function useBackdropClose(onClose: () => void) {
  const startedOnBackdrop = useRef(false);
  return {
    onPointerDown: (e: PointerEvent<HTMLDialogElement>) => {
      startedOnBackdrop.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent<HTMLDialogElement>) => {
      if (startedOnBackdrop.current && e.target === e.currentTarget) onClose();
      startedOnBackdrop.current = false;
    },
  };
}

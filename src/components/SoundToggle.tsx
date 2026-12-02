import { useSyncExternalStore } from 'react';
import { isSoundOn, setSoundOn, subscribeSound } from '../lib/sound';

// Header switch for the interface sounds. They start off on every visit.
export default function SoundToggle() {
  const on = useSyncExternalStore(subscribeSound, isSoundOn, () => false);
  return (
    <button
      type="button"
      className="site-nav__sound"
      aria-pressed={on}
      aria-label="Sound"
      data-on={on ? 'true' : 'false'}
      onClick={() => setSoundOn(!on)}
    >
      <span className="site-nav__label">Sound</span>
      <span className="site-nav__bars" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

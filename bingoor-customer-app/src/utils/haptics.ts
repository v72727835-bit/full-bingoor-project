import { Vibration } from 'react-native';

/**
 * Short vibration on important taps. Plain Vibration API, no extra native
 * module. Wrapped in try/catch since emulators or disabled motors can throw.
 */
function buzz(ms: number) {
  try {
    Vibration.vibrate(ms);
  } catch {
    /* no motor on this device */
  }
}

/** Tab switch. Pulses under ~30 ms are ignored by most phones. */
export const tapTab = () => buzz(40);

/** Confirming a choice, e.g. delivery time. */
export const tapConfirm = () => buzz(50);

/** Dropping an item into the cart - a short, Blinkit-style buzz on every ADD. */
export const tapAdd = () => buzz(45);

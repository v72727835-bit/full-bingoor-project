import { NativeModules, Platform, Vibration } from 'react-native';

/**
 * Loud new-job bell (native `BingoorRing`, Android). Loops on the alarm stream
 * so it's loud on silent. In the background the ring push plays the same bell
 * via the "ring" channel. Falls back to vibration without the native module.
 */
interface NativeRing {
  start: () => void;
  stop: () => void;
  allowBackgroundRinging: () => void;
}
const native: NativeRing | undefined = Platform.OS === 'android' ? (NativeModules.BingoorRing as NativeRing | undefined) : undefined;
const PATTERN = [0, 700, 700];

export const bell = {
  start() {
    if (native) native.start();
    else Vibration.vibrate(PATTERN, true);
  },
  stop() {
    if (native) native.stop();
    else Vibration.cancel();
  },
  allowBackgroundRinging() {
    try { native?.allowBackgroundRinging(); } catch { /* optional */ }
  },
};

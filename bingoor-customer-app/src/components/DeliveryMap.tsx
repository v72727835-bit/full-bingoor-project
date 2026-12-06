import React, { useEffect, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { WEB_URL } from '../config';

type Point = { lat: number; lng: number };
export type PickedPin = Point & {
  address?: { line1?: string; line2?: string; city?: string; state?: string; pincode?: string; formatted?: string };
};

const same = (a?: Point, b?: Point) => !!a && !!b && Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lng - b.lng) < 1e-7;

/**
 * Hosted map page so the domain-restricted Maps key works in the app.
 *
 * Pick mode (onPick set) loads once: when `destination` changes from outside
 * ("use my current location") the pin is moved inside the page instead of
 * reloading, and the page replies with pin + address. The WebView keeps
 * one-finger touches so the screen doesn't scroll instead.
 */
export function DeliveryMap({ destination, pickup, rider, onPick, focusKey = 0, height = 300, warehouse }: {
  destination?: Point; pickup?: Point; rider?: Point; onPick?: (pin: PickedPin) => void;
  /** Pick mode: nearest warehouse and the road route to the pin. */
  warehouse?: (Point & { route?: [number, number][] | null }) | null;
  /** Bump to move the pin to `destination` and re-geocode, even if unchanged. */
  focusKey?: number; height?: number;
}) {
  const ref = useRef<WebView<object>>(null);
  const initialRider = useRef(rider);
  const picking = !!onPick;
  const start = useRef(destination);
  const lastPin = useRef<Point | undefined>(destination);
  const loaded = useRef(false);
  const mapDestination = picking ? start.current : destination;

  const uri = useMemo(() => {
    const args = [`mode=${picking ? 'pick' : 'track'}`];
    for (const [name, value] of Object.entries({ destination: mapDestination, pickup, rider: initialRider.current })) {
      if (value) args.push(`${name}=${encodeURIComponent(JSON.stringify(value))}`);
    }
    return `${WEB_URL}/mobile-map.html?${args.join('&')}`;
  }, [mapDestination?.lat, mapDestination?.lng, pickup?.lat, pickup?.lng, picking]);

  const inject = (data: object) => ref.current?.injectJavaScript(`window.bingoorMapUpdate?.(${JSON.stringify(data)});true;`);
  const sendRider = () => inject({ type: 'positions', rider });
  useEffect(sendRider, [rider?.lat, rider?.lng]);
  const sendWarehouse = () => { if (picking) inject({ type: 'warehouse', lat: warehouse?.lat, lng: warehouse?.lng, route: warehouse?.route ?? null }); };
  useEffect(() => { if (loaded.current) sendWarehouse(); }, [warehouse?.lat, warehouse?.lng, warehouse?.route]);

  // A new point from outside the map (GPS, a pasted pin): move the pin there.
  const focused = useRef(0);
  const moveTo = () => {
    if (!picking || !destination) return;
    if (same(destination, lastPin.current) && focused.current === focusKey) return;
    focused.current = focusKey;
    lastPin.current = destination;
    inject({ type: 'moveTo', lat: destination.lat, lng: destination.lng });
  };
  useEffect(() => {
    if (loaded.current) moveTo();
    // moveTo reads the latest props; it runs when the point or focusKey changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination?.lat, destination?.lng, focusKey]);

  return (
    <WebView<object>
      ref={ref}
      source={{ uri }}
      style={{ height, flex: 0 }}
      javaScriptEnabled
      nestedScrollEnabled
      onLoadEnd={() => {
        loaded.current = true;
        sendRider();
        moveTo();
        sendWarehouse();
      }}
      onMessage={(event) => {
        try {
          // Only our own map page is ever loaded, so trust the message by content.
          // Some Android WebViews give an empty url for injected postMessage,
          // which dropped every pin.
          const data = JSON.parse(event.nativeEvent.data);
          if (data.type === 'pin' && Number.isFinite(data.lat) && Number.isFinite(data.lng)
            && Math.abs(data.lat) <= 90 && Math.abs(data.lng) <= 180) {
            lastPin.current = { lat: data.lat, lng: data.lng };
            onPick?.(data);
          }
        } catch { /* Ignore messages that are not a selected map pin. */ }
      }}
    />
  );
}

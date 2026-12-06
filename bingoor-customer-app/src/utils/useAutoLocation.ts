import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { deliveryPointParams, setDeliveryPoint } from '../store/deliveryPoint';
import { getPhoneLocation, problemFromError, setLocationProblem } from './location';

/**
 * No delivery pin on launch (guest or no pinned address): read the location
 * once so shops, ETA and charges match. Declining is fine.
 */
export function useAutoLocation() {
  const { user } = useAuth();
  const pinned = !!user?.addresses?.some((a) => a.location);

  useEffect(() => {
    if (pinned || deliveryPointParams()) return;
    let cancelled = false;
    getPhoneLocation()
      .then((point) => {
        if (!cancelled && !deliveryPointParams()) setDeliveryPoint(point);
        setLocationProblem(null);
      })
      .catch((err) => {
        // Not a popup: Home shows a small tappable hint that opens the phone's location settings.
        if (!cancelled) setLocationProblem(problemFromError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [pinned]);
}

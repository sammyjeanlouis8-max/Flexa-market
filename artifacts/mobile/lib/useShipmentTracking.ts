import { useCallback, useEffect, useRef, useState } from "react";
import {
  TrackingRequestError,
  type TrackingLookup,
  type TrackingShipment,
  normalizeTrackingNumber,
  validTrackingNumber,
} from "./shipmentTrackingModel";

export type { TrackingLookup, TrackingShipment };
export { TrackingRequestError };

export function useShipmentTracking(
  lookup: TrackingLookup,
  initialNumber?: string | null,
) {
  const [number, setNumber] = useState(() =>
    initialNumber ? normalizeTrackingNumber(initialNumber) : "",
  );
  const [shipment, setShipment] = useState<TrackingShipment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const autoStarted = useRef(false);

  useEffect(() => {
    return () => request.current?.abort();
  }, []);

  const clear = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setNumber("");
    setShipment(null);
    setError(null);
    setLoading(false);
  }, []);

  const search = useCallback(
    async (value = number) => {
      request.current?.abort();

      const normalized = normalizeTrackingNumber(value);
      setNumber(normalized);
      setError(null);
      setShipment(null);

      if (!validTrackingNumber(normalized)) {
        request.current = null;
        setLoading(false);
        setError("Enter a valid FM tracking number.");
        return;
      }

      const controller = new AbortController();
      request.current = controller;
      setLoading(true);

      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15000);

      try {
        const result = await lookup(normalized, controller.signal);
        if (request.current !== controller || controller.signal.aborted) return;
        setShipment(result);
      } catch (err) {
        if (request.current !== controller) return;
        if (timedOut) {
          setError("Request timed out. Please try again.");
        } else if (controller.signal.aborted) {
          return;
        } else if (err instanceof TrackingRequestError && err.status === 404) {
          setError("Tracking number not found.");
        } else if (err instanceof TrackingRequestError && err.status === 429) {
          setError("Too many requests. Please try again later.");
        } else if (err instanceof TrackingRequestError && err.status === 400) {
          setError("Enter a valid FM tracking number.");
        } else {
          setError("Unable to load tracking. Please try again.");
        }
      } finally {
        clearTimeout(timer);
        if (request.current === controller) {
          setLoading(false);
        }
      }
    },
    [lookup, number],
  );

  useEffect(() => {
    if (autoStarted.current) return;
    const seed = initialNumber ? normalizeTrackingNumber(initialNumber) : "";
    if (!seed || !validTrackingNumber(seed)) return;
    autoStarted.current = true;
    void search(seed);
  }, [initialNumber, search]);

  return {
    number,
    setNumber,
    shipment,
    loading,
    error,
    search,
    clear,
  };
}

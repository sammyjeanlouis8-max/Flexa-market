/**
 * Public Track Shipment — professional FM tracking (no auth).
 */
import { useRouter } from "expo-router";
import React, { useCallback } from "react";
import { NativeShipmentTracking } from "@/components/tracking/NativeShipmentTracking";
import { ApiError, apiRequest } from "@/lib/request";
import {
  TrackingRequestError,
  adaptPublicDeliveryToShipment,
  type TrackingLookup,
  type TrackingShipment,
} from "@/lib/shipmentTrackingModel";

async function lookupTracking(number: string, signal: AbortSignal): Promise<TrackingShipment> {
  try {
    const res = await apiRequest<{
      shipment?: TrackingShipment;
      delivery?: Parameters<typeof adaptPublicDeliveryToShipment>[0];
    }>(`/track/${encodeURIComponent(number)}`, { signal });

    if (res.shipment?.trackingNumber) {
      return {
        ...res.shipment,
        deliveryId: null,
        productName: null,
        productImage: null,
      };
    }
    if (res.delivery) {
      return adaptPublicDeliveryToShipment(res.delivery, { includeDeliveryId: false });
    }
    throw new TrackingRequestError(404);
  } catch (err) {
    if (err instanceof ApiError) {
      throw new TrackingRequestError(err.status, err.message);
    }
    throw err;
  }
}

export default function TrackScreen() {
  const router = useRouter();
  const lookup = useCallback<TrackingLookup>((n, signal) => lookupTracking(n, signal), []);

  return (
    <NativeShipmentTracking
      lookup={lookup}
      openOrders={() => router.push("/orders")}
      openSupport={() => router.push("/settings/help")}
    />
  );
}

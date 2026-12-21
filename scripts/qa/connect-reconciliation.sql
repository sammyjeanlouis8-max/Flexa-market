-- Run read-only against the verified webhook inbox. One row per provider
-- object and account. Never add these rows to sales or to each other.
WITH events AS (
  SELECT livemode, coalesce(event_payload->>'account', 'platform') AS origin,
         object_reference, event_type, provider_created_at,
         event_payload #> '{data,object}' AS obj
  FROM stripe_webhook_events
  WHERE processing_status = 'processed' AND object_reference IS NOT NULL
    AND event_type IN ('payout.paid','payout.failed','transfer.created','transfer.reversed')
), amounts AS (
  SELECT livemode, origin, object_reference,
         CASE WHEN event_type LIKE 'payout.%' THEN 'payout' ELSE 'transfer' END AS kind,
         upper(obj->>'currency') AS currency, (obj->>'amount')::bigint AS amount_minor,
         coalesce(obj #>> '{destination,id}', obj->>'destination') AS destination,
         (obj->>'amount_reversed')::bigint AS reversed_minor,
         event_type, provider_created_at
  FROM events
)
SELECT livemode, origin, object_reference, kind, currency, amount_minor,
       CASE WHEN kind = 'transfer' THEN destination END AS seller_account,
       -- Stripe reports the cumulative amount reversed on the transfer.
       max(reversed_minor) AS reversed_minor,
       CASE WHEN bool_or(event_type = 'payout.failed') THEN 'failed'
            WHEN kind = 'payout' THEN 'paid'
            WHEN max(reversed_minor) IS NULL OR max(reversed_minor) > amount_minor THEN 'review'
            WHEN max(reversed_minor) = amount_minor THEN 'reversed'
            WHEN max(reversed_minor) > 0 THEN 'partially_reversed'
            ELSE 'transferred' END AS observed_status,
       max(provider_created_at) AS observed_at
FROM amounts
GROUP BY livemode, origin, object_reference, kind, currency, amount_minor,
         CASE WHEN kind = 'transfer' THEN destination END
ORDER BY observed_at DESC, object_reference;

# Flexa Music suspension

Set the following on the API and all worker processes.

```dotenv
FLEXA_MUSIC_ENABLED=false
```

Only the literal lowercase string `true` enables Music. Restart all workers after changes so timer registration matches the setting. The web and native clients start closed and read the uncached `GET /api/features/music` response on launch, on focus or foreground and every 30 seconds while running. A failed read closes the module. Suspended mobile processes may only refresh on resume. Older installed versions cannot acquire the new UI guards through a server change.

## Verification before any future rollout

1. Check anonymous, signed-in and staff requests to public Music routes, including byte ranges and share previews. Expect HTTP 503, code `MUSIC_TEMPORARILY_DISABLED` and no redirect to a media origin. Check the marketplace root, voice notes, promo videos and private document delivery separately.
2. Verify the Admin and Super Admin read views, including copyright reports and earnings history. Confirm users, support staff and moderators cannot access the catalog. Confirm publish, import, delete, verification and rights changes fail during suspension. Existing Stripe completions remain available for settlement.
3. Verify a real iPhone and Android device while playing a track and during a sponsored break. Check foreground, background, headset controls and lock screen. Confirm an old deep link cannot resume a queue.
4. Check the storage and CDN inventory below before declaring previously issued links inaccessible.

## Origin and cache review

The API blocks new Music streaming, signing, upload tokens and access through the shared storage proxies. The dedicated key namespace is `music/`. Legacy uploads may use `uploads/audio/` alongside voice messages. Identify track keys individually. Do not block the entire audio folder or change a shared bucket policy. The following read-only inventory avoids printing URL credentials.

```sql
SELECT id, storage_key, cover_storage_key,
       CASE WHEN audio_url LIKE 'https://%' THEN split_part(audio_url, '/', 3)
            ELSE 'relative or other' END AS origin
FROM music_tracks
ORDER BY id;
```

Review previously issued Wasabi and legacy Cloudinary links, imports hosted elsewhere and CDN behavior. The default Wasabi signature lifetime is one hour. Public object URLs may remain valid indefinitely. The WASABI_PUBLIC application setting does not revoke object access. An API flag cannot recall downloaded files, revoke old origin signatures or purge cached responses.

For any authorized rollout, restrict anonymous origin reads only for verified Music objects, preserving access for the application identity. Invalidate only the affected CDN keys including cached range responses, redirects, encoded proxy links and share previews. Check previously issued links from an unauthenticated client after expiry and cache invalidation. Treat any remaining playable external origin as an open issue. Do not delete objects, change shared policies or rotate shared credentials.

## Reactivation and rollback

While suspended, startup does not execute the legacy historical purchase-to-earnings backfill or activate pending tracks. Schema creation and existing authorized Stripe settlements remain unchanged. Before any future Music reactivation, separately reconcile historical earnings and review the legacy `music_earnings.milestone` integer schema versus the purchase marker; do not run a financial backfill or change stored amounts as part of a non-Music release.

For reactivation, verify rights, monetization switches and outstanding artist balances first. Restore any separately restricted Music-only delivery rules as appropriate. Set `FLEXA_MUSIC_ENABLED=true` on all API and worker processes and restart them. Verify stream, upload, playback controls and moderation before announcing availability. Other commerce switches remain independent.

To cancel a reactivation, set the flag to false and restart workers. To roll back the code itself, revert the suspension commit in a separate reviewed PR. Previous versions ignore the flag and may reopen Music. Maintain a separate Music-only access restriction if rollback must preserve suspension. No data migration or recovery is required.

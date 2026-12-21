# Komisyon ak frè — PR #816

**Mizajou** — Gade [dènye rezilta ak prèv PR #816](pr816/README.md). Rès dokiman sa a konsève premye verifikasyon an.
**Pa fè merge oswa deplwaye.** Revizyon kòd 7be05fc, baz 4c5cc66. Tès lokal sou done izole. Pa gen lajan ki deplase.

## Odit entegrasyon an

- `stripeConnect.ts` te deja kreye kont Express ak lyen onboarding. Nou ajoute yon kle idempotans ki estab pou menm vandè a. Lyen onboarding yo rete tanporè. `account.updated` kontinye mete estati a ajou. Verifye evènman Connect yo ak sekrè endpoint ki koresponn nan Test Mode.
- `stripeCheckout.ts` ak `marketStripe.ts` kenbe pri, pousantaj, komisyon ak montan vandè sou tranzaksyon an. `transactions.ts` sèvi ak montan vandè sa a pou lage lajan an. Pa rekalkile tranzaksyon istorik yo. `settlementRecovery.ts` ak `adminStripeTransactions.ts` deja gen mekanis rekiperasyon ak jounal ranbousman. Odit sa a pa sètifye transfè oswa rekiperasyon lajan sou Stripe.
- Nou konsève kategori tarif Market Pro ak Gratis epi nou separe depo Beauty ak peman konplè. Nou kalkile komisyon sou depo pèsonalize a menm jan pou estimasyon ak rezèvasyon. Beauty sere règleman ak montan nan rezèvasyon an. Pa gen migrasyon ki chanje ansyen lavant yo.
- `commission_revisions` anrejistre chak vèsyon ak ID moun ki sove li. Yon vèsyon ki depase bay HTTP 409. Pa gen nouvo tarif pa defo nan migrasyon an. Yon ranplasman inaktif kite mekanis tarif ki te deja la fonksyone. Sa rete yon desizyon pou valide anvan pwodiksyon.
- `stripe_charge_fees` sere frè total tranzaksyon balans Stripe la. Li mande `charge.succeeded` ak `charge.updated` sou kont platfòm lan. Evènman ki poko gen tranzaksyon balans bezwen rekonsilyasyon si okenn mizajou pa vini. Pa gen estimasyon oswa ranplisaj istorik. Pa konvèti frè ant lajan.
- Toude kliyan yo itilize GET ak PUT sou `/api/admin/commissions`. Rapò a limite a Market ak Beauty an USD, 20 tranzaksyon pa paj. Rezime a kouvri paj aktyèl la. Montan vandè yo se montan orijinal anvan ranbousman. Tirè endike done ki manke. Pa gen chanjman nan aktivasyon Music, ni sekrè Stripe sou kliyan.

## Desizyon obligatwa anvan lansman

1. Konfime si dezaktivasyon vle di zewo oswa retounen nan tarif orijinal la. Valide priyorite tarif kategori, abònman, plafon, frè achtè, montan minimòm transfè ak tretman lavant kote vandè a resevwa zewo. Tarif istorik ki te fikse nan kòd la toujou la. Fòk yo valide migrasyon yo anvan ranplase yo.
2. Restaurant ak Services deklare lansman san komisyon. Auto Parts gen yon kalkil livrezon separe. Wholesale itilize destination charges sou sèten kont sèlman. Yo pa konekte ak nouvo règ sa yo. Konfime baz kalkil, kiyès ki peye frè Stripe, lajan, delè transfè ak sa pou fè lè kont lan poko pare pou chak modil.
3. Konfime politik ranbousman pasyèl ak total anvan oswa apre transfè, pati komisyon ak frè yo dwe remèt, ranvèsman transfè ak ka kote balans lan pa sifi. Pa ajoute nouvo mouvman lajan san desizyon sa yo.
4. Sou yon kont Stripe Test Mode izole, verifye onboarding, acha, webhook an doub ak an dezòd, chanjman tarif ant de acha, transfè, ranbousman ak rekonsilyasyon kont rejis la. Pa sèvi ak done oswa kle reyèl. Tès sa yo pa egzekite paske anviwònman an pa gen konfigirasyon Test Mode.

## Seri 1 — Kòd, migrasyon ak build

- `pnpm run typecheck` pase sou workspace la apre yon koreksyon yon sèl liy pou TS7030 nan DigitalServiceSell. Relansman typecheck bibliyotèk yo ak API a pase.
- `pnpm run build` ak `PORT=5173 pnpm --filter @workspace/marketplace run build --outDir /tmp/flex-web` pase. Vite te bay avètisman sou sourcemap ak gwosè fichye yo.
- Biome 2.6.11 sou 9 nouvo fichye TS/TSX yo fini ak 10 enfòmasyon estil, san erè. Lint estriktirèl ak 59 kle meni admin yo pase. `git diff --check` pase.
- Migrasyon an pase de fwa sou PostgreSQL izole. Tès adminCommissions repete DDL migrasyon an de fwa nan tab tanporè. Pa gen migrasyon sou baz pwodiksyon.
- `expo export --platform ios --platform android --max-workers 2` pase pou toude pakè Hermes yo. Pa gen binè siyen.

## Seri 2 — API ak sekirite

Kòmand nan artifacts/api-server ak DATABASE_URL lokal izole

```sh
pnpm exec vitest run --maxWorkers=2 commissionWebhook usSellerPayoutRoute adminCommissions stripe rbacGuards listingCheckoutOrder beautyPaymentPolicy restaurantStripeLifecycle
```

```text
Test Files  13 passed (13)
Tests       86 passed (86)
```

Tès HTTP gen ladan JWT ak itilizatè tès prechaje, 401, 403, done envalid, konfli 409, istorik, frè, ranbousman ak kalkil. Premye tès siyati lokal la te revele yon erè PostgreSQL sou plizyè referans. Apre koreksyon paramèt text[], siyati modifye a rejte epi de livrezon menm evènman siyen an bay yon sèl frè. Tout apèl Stripe sa yo itilize objè lokal oswa mock. Pa gen verifikasyon kont API Stripe ekstèn.

## Seri 3 — Koòdone, regresyon ak peman

Chromium san entèfas ak vrè konpozan web yo, sesyon ak API simile. React Test Renderer pou eta vid ak modifikasyon, avèk eleman natif simile. Ekstrè rezilta yo

```text
PASS staff denial
PASS Super Admin, error/retry, table, invalid rate, submit with decimal comma (mock API)
AdminCommissions.tsx PASS empty state, edit, decimal comma, PUT payload (mock hosts and API)
CommissionPanel.tsx PASS empty state, edit, decimal comma, PUT payload (mock hosts and API)
Mobile preflight tests passed (55 files).
```

Pa gen tès sou iPhone oswa Android fizik, ni similatè. Pa gen tès bout-an-bout Stripe. Chanjman mobil yo se JS/TS sèlman. OTA posib si anprent runtime yo matche ak binè ki deja distribye yo. `pnpm run ota:gate` pa pase. Li rapòte anprent undefined ak EXPO_TOKEN manke. Fè nouvo build si anprent yo pa matche. Pa gen piblikasyon OTA oswa soumèt Apple/Google.

Sèt verifikasyon GitHub sou 7be05fc pase. Gade [PR validation](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50622631452), [release gate](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50622631286) ak [mobile preflight](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50622631298). CI chwazi yon pati nan tès API yo.

Seri konplè lokal la echwe. Premye tantativ la te gen pwoblèm sokèt ak bazdone. Apre pwovizyònman PostgreSQL ak relansman sou 7be05fc, `pnpm exec vitest run --maxWorkers=4` bay

```text
Test Files  9 failed | 293 passed (302)
Tests       12 failed | 2176 passed | 6 skipped (2194)
```

Nou relanse nèf fichye sa yo sou 4c5cc66 nan yon worktree apa. Menm douz tès yo echwe epi authSendOtpEmailOnly pa gen suite Vitest. Tès ki echwe yo nan beautyProduction.hardening, geoPlaces, globalOgShare, homeMix, homePromoRotation, musicPersonalizedRouteOrder, promoVideoContact ak videoIngestion. Pa modifye konpòtman modil sa yo pou fòse tès yo pase.

**Konklizyon** — Kenbe PR la kòm bouyon jouk desizyon finansye yo fin valide, tout tès obligatwa yo pase epi Stripe verifye nan Test Mode.

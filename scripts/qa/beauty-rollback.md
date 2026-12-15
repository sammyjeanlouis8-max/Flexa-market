# Séduire Beauty

Baz Flexa-market main bee9b3143eb225133e36a538bb475bf152c3a824.
Pa gen migrasyon SQL. Pa gen deployment otomatik nan patch sa a.
Sou yon branch lokal pwòp ak Node 24, mete fichye a yon nivo pi wo pase repo a.

    git apply --check ../Flexa-Beauty.patch
    git apply --index ../Flexa-Beauty.patch
    git diff --cached --check
    node --test scripts/qa/beauty-booking.test.mjs

## Anvan lansman

Sèvi ak baz tès ak Stripe test mode sèlman. Apre enstalasyon depandans pwojè a, kouri

    pnpm run typecheck
    pnpm --filter @workspace/api-server exec vitest run src/tests/beautyPaymentPolicy.test.ts src/tests/beautyConcurrentBooking.test.ts src/tests/beautyRoutes.smoke.test.ts src/tests/beautyProduction.hardening.test.ts

1. Teste API anvan web ak mobil. Pa aktive varyasyon sou yon ansyen API. Sou yon sèvis $100 ak avans 20%, verifye $20 pou peye, $6 komisyon kalkile, $80 sou plas. Frè deplasman $5 bay $85 sou plas. Verifye tou peman total ak peman sou plas kote pwofesyonèl la aksepte yo.
2. Sou iOS, Android ak web, kreye modèl apati yon sèvis epi konpare foto, pri ak dire sèvis orijinal la. Verifye estati an revizyon, vizibilite apre apwobasyon ak chanjman sou yon modèl nan mòd edisyon.
3. Chwazi yon varyasyon $150 pou 55 minit. Konpare disponibilite, lè fen, pri ak detay randevou a. Teste de kliyan k ap pran menm lè a. Chanje pri a pandan yon kliyan sou ekran konfimasyon. Sèvè a dwe refize yon ansyen montan.
4. Teste echèk rezo, yon dezyèm tantativ ak menm demann lan, webhook repete, peman an tretman, anilasyon ak ekspirasyon. Verifye yon sèl debi ak bon estati. Apre avans lan, rès la peye sou plas. Pa fè yon lòt peman Stripe sou menm randevou a.
5. Konpare vèsyon mobil anvan ak apre patch la. Ansyen kliyan ka toujou montre move avans jiskaske yo mete aplikasyon an ajou. Pa lanse si gen diferans nan montan, erè TypeScript oswa yon tès ki echwe.

## Rollback

Si patch la toujou nan index epi pa gen lòt modifikasyon sou dosye li yo

    git apply --reverse --check --index ../Flexa-Beauty.patch
    git apply --reverse --index ../Flexa-Beauty.patch

Apre commit izole, itilize git revert ak SHA commit koreksyon an sou yon branch revizyon. Si gen yon lansman otorize pita, anrejistre vèsyon API, web ak mobil anvan. Bloke nouvo rezèvasyon ki afekte yo si montan yo pa dakò. Retire sipò varyasyon nan kliyan yo anvan retounen sou yon ansyen API ki ka inyore variationId. Kenbe API konpatib a jiskaske kliyan ki deja enstale yo an sekirite. Verifye randevou ak peman annatant kont Stripe anvan relouvri sèvis la. Pa efase randevou, pa rejwe debi epi pa retabli baz la pou retounen sou ansyen kòd.

# Flexa Wholesale | 13 desanm 2026

Baz GitHub main bee9b3143eb225133e36a538bb475bf152c3a824. Linux oswa WSL, Node 24, jq, pnpm repo a.
Fè travay la nan yon branch lokal pwòp. Pa pouse main. Mete patch la deyò repo a.

    git switch -c audit/wholesale
    git apply --check ../Flexa-Wholesale.patch
    git apply --index ../Flexa-Wholesale.patch
    git diff --cached --check
    node --test scripts/ops/wholesale-audit.test.mjs

Nan anviwònman tès izole ak baz tès sèlman, apre enstalasyon depandans yo, kouri

    pnpm --filter @workspace/api-server exec vitest run src/tests/wholesaleLaunch.test.ts src/tests/bridgeHmac.test.ts
    pnpm --filter @workspace/api-server run typecheck

Pou chak ekip DigitalOcean ki gen rapò ak pwojè a, itilize yon jeton Apps an lekti sèlman.
Pa kole jeton an nan chat, kòd oswa istwa kòmand. Nan Bash, san traçage shell, kouri

    ( set +x
      read -rsp "DO token " DO_API_TOKEN || exit 1
      export DO_API_TOKEN
      node scripts/ops/wholesale-audit.mjs
    )

Tcheke tout sous, branch, jobs, workers, imaj, domèn, ingress ak dènye deployment.
review se yon endis sou non yo sèlman. Yon app ki echwe ka toujou gen yon vèsyon aktif.
Konpare ID ak DO_APP_ID ak sa Billing montre. Tcheke déclencheur GitHub ak deploy_on_push.
Gad workflow la mande yon sèvis GitHub Market main. Li bloke tou si yon eleman make wholesale.
Si sous reyèl la diferan oswa melanje, verifye App Spec anvan fizyon. Gad la pa kontwole auto-deploy DO.
Konpare idantite cluster, database ak schema pou chak sèvis san pataje sekrè yo.
Verifye backup ak restorasyon sou kopi izole. Pa kreye MySQL. Pa chanje baz oswa efase sèvis.
Tcheke logs bridge ak operasyon pending nan toude sistèm yo anvan nenpòt chanjman.
Pa repete debit oswa kredi san matche idempotencyKey, destinatè, kantite ak estati sou toude bò.

Nan staging, teste web ak mobil /wholesale, depo, stock, devis, chat, kontwòl admin ak separasyon peyi yo.
Verifye /api/wholesale/launch?lang=ht san URL piblik, epi avèk URL piblik valide.
Pou mòd entegre kite FLEXA_WHOLESALE_PUBLIC_URL vid. Kenbe BASE_URL pou bridge si bezwen.
Si destinasyon an poko verifye, mete FLEXA_WHOLESALE_TRANSFERS_DISABLED=true nan staging.
Tcheke ke twa wout cross-app yo retounen 503 san debit. P2P Market dwe kontinye mache.
Avèk yon bridge HTTPS tès aktif, simile siksè, timeout ak repetisyon menm kle a.
Verifye yon sèl debit ak yon sèl kredi apre rekonsilyasyon. Yon URL valab pa garanti disponiblite.
Si gen diferans nan balans, sispann lansman. Pa itilize lajan reyèl.

## Rollback

Anvan commit, si patch la toujou nan index epi san lòt modifikasyon sou dosye sa yo

    git apply --reverse --check --index ../Flexa-Wholesale.patch
    git apply --reverse --index ../Flexa-Wholesale.patch

Apre commit izole, sèvi ak git revert sou SHA commit patch la nan yon branch revizyon.
Si gen yon lansman otorize pita, anrejistre ID deployment, App Spec ak referans sekrè yo anvan.
Sou erè 5xx, move routage oswa diferans balans, bloke nouvo transfè nan ingress anvan rollback si sa nesesè.
Retabli dènye vèsyon verifye ak anviwònman li. Ansyen kòd ka inyore drapo DISABLED la.
Verifye sante API, meni, stock ak balans ankò. Pa retabli baz pwodiksyon an pou rollback kòd sa a.

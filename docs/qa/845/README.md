# Flexa Market • Odit mobil #845

23 desanm 2026 • [PR #845](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/845) • Branch `qa/ios-simulator-844-20261223`

## Desizyon

Kenbe PR a an bouyon epi tann anvan piblikasyon. Kòd API ak mobil la pase tès ki endike anba a. Nou bezwen verifye pèfòmans apre anpil navigasyon, kont konekte, done ant peyi, peman sandbox ak telefòn fizik.

[Envantè 280 ekran](Flexa-845-Ekran.csv) · [312 fichye API](Flexa-845-API.csv) · [89 fichye kòd ak QA](Flexa-845-Fichye.csv) · [16 gwoup tès sou telefòn](Flexa-845-Telefon.txt) · [Prompt Codex API](Flexa-845-Codex.txt)

## Vèsyon ak deplwaman

Depa #844, `e19429a7d7e6f1dec6a4f5364a695e70fb41e935`. Pandan odit la, lòt operasyon mete #846, #849, #847, #850 ak #851 sou main. #850 reprann anpil koreksyon #845 yo, tankou Home, ansanm ak kèk aksyon sou anons nan #848. #851 mete enskripsyon Firebase Android ajou pou prebuild.

[DigitalOcean #851](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51403852080) te make ACTIVE ak HTTP 200 sou /healthz a 18 h 17 UTC pou main `9ff4edfe8dcdb60866f654ad5762e61c2302e61b`. Sa konfime eta sèvis la nan moman sa a. Odit sa a pa t lanse merge, deplwaman, OTA oswa soumèt nan magazen.

Sou QA `2c98696d`, 76 fichye aplikasyon ki chanje depi #844 te gen menm idantifyan Git ak #851. Chanjman apre sa sou QA pa touche 76 fichye sa yo. Gen 13 lòt fichye anvan dokimantasyon, 4 workflows, 4 scripts ak 5 fichye Angro. Konpare vèsyon yo dirèkteman anvan nenpòt entegrasyon. GitHub ka montre chanjman ki deja sou main paske PR a soti nan yon zansèt komen pi ansyen.

## Kouvèti ekran

| Mezi nan tout seri yo | Android | iPhone |
| --- | ---: | ---: |
| Fichye ekran | 280 | 280 |
| Music dezaktive | 13 | 13 |
| Lyen diferan eseye | 267 | 77 |
| Omwen yon kaptirekran pandan sondaj | 267 | 73 |
| Delè kaptirekran depase san lòt imaj | 0 | 4 |
| Pa eseye, apa Music | 0 | 190 |
| Valide bout an bout nan 4 lang ak tout eta kont yo | 0 | 0 |

Nan 289 fichye wout nan artifacts/mobile/app, nou retire 8 layout ak paj ki jere lyen ki pa egziste. Nan 267 fichye ki rete apre Music, 37 wout dinamik sèvi ak yon paramèt egzanp. Sa pa pwouve yon atik, yon magazen oswa yon kòmann reyèl te chaje. Plizyè ekran ka montre menm redireksyon koneksyon an. Kolòn SafeArea ak Scroll nan envantè a pa wè tout konpozan paran yo.

Sou [premye seri long iPhone](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51368839848), simctl depase 18 segonn pou pran imaj beauty/center-calendar, beauty/center-portfolio, beauty/center-revenue ak beauty/center-reviews. Nou limite seri apre yo a 27 lyen priyoritè sou chak gwosè pou konplete tès entèraksyon yo. Chak liy nan CSV a montre sa ki rete pou teste.

## Analiz kòd ak tès otomatik

| Suite | Pase | Echwe | Sote | Prèv ak limit |
| --- | ---: | ---: | ---: | --- |
| API Vitest ak PostgreSQL 16 izole | 2 263 | 0 | 0 | [312 fichye sou 2eb13d1a](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51403631734). Kat seri konplè pase. #851 ak koreksyon Angro yo pa chanje API a. |
| Mobil Node | 896 | 0 | 0 | [13bf9603](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51417829875). TypeScript pase. 894 anvan de dènye tès peyi yo. |
| Web | 21 | 0 | 0 | Menm CI. Lis moun bloke, Auto Parts ak tradiksyon vandè. |
| CalcAI lokal | 16 | 0 | 0 | Fonksyon ekstrè, dyalòg ak rezo simile. Aksepte, refize, fèmen ak dekonekte nan kat lang. |
| Pri Video Boost lokal | 3 | 0 | 0 | Lojik pri, enpòtasyon adapte pou Node. Pa gen acha. |

Tès API yo kouvri ka peyi, wòl, chanjman kont, envantè, restoran, AI, medya ak evènman peman simile. App sou aparèy yo te sèvi ak qa.invalid pou izole tès envite yo. Yo pa t konekte ak baz PostgreSQL lokal tès yo. Yon mesaj erè koneksyon nan kaptirekran sa yo pa pwouve yon pann pwodiksyon. Pa adisyone tès ki repete sou diferan vèsyon.

## Similatè iPhone ak emilatè Android

GitHub Actions te enstale epi lanse app la sou iPhone 16 Pro Max, SE 3 ak Pixel 5 Android API 34 x86_64. Sou macOS ak Xcode, pou modifikasyon JavaScript sèlman, workflow la verifye sous natif yo ak idantifyan [build iOS la](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51351039230) epi mete JavaScript aktyèl la lokalman nan app tès la. Android pase tou sou 720 × 1280, dansite 320, ekivalan 360 × 640 dp.

Maestro tcheke lang, retou, Checkout, Sant èd ak Swivi nan HT, FR, EN ak ES, klavye imèl, modpas bliye, koneksyon telefòn, aksè Restaurant piblik ak espas pwopriyetè, Angro piblik, vandè prive ak retou sou Lang. Nevyèm ka a ouvri lyen peyi Angro, peze bouton an epi egzije rechèch katalòg la.

| Vèsyon ak prèv | Pase | Echwe | Limit |
| --- | ---: | ---: | --- |
| [Android 9b35310d](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51416057767), [APK 8e18176d](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51412744619) | 8 | 0 | Maestro anvan chanjman paj peyi a. 267 sondaj ak 27 ti ekran anplis. |
| [iPhone 16 Pro Max 18.5 sou menm kòd mobil](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51415213248) | 8 | 0 | Maestro sou Pro Max. 27 sondaj sou Pro Max ak 27 sou SE 3. Chak gwosè gen 26 imaj diferan, zewo erè sondaj. |
| Android, menm pwosesis apre 267 lyen | 1 | 0 | Apre chanjman gwosè ak dansite, peze sou lang epi rive sou Checkout san relanse. |
| Android, ti ekran apre relansman | 6 | 0 | 4 pè lang ak Checkout avèk UIAutomator ak 2 lyen koneksyon nan yon sèl senaryo Maestro. |
| [Dènye Android 8578c064](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51421066127), [APK 13bf9603](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51417829640) | 9 | 0 | Nouvo ka Angro a pase. 27 sondaj sou chak gwosè, 26 imaj diferan chak, zewo erè. 4 chanjman lang ak 2 lyen koneksyon pase ankò sou ti ekran. |

[Premye esè sou SE](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51418216062) ak [dezyèm esè vize](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51422563377) apre koreksyon 13bf9603 te anile nan fil atant macOS. De travay bloke, zewo etap egzekite. Nou pa gen prèv pou nouvo bouton peyi a sou iOS. Pa transfere rezilta Android lan sou iPhone.

### Kaptirekran anonim

| Android #851, Angro rete vizib lè Lang te dwe parèt | Android 8e18176d, koneksyon an reta nan sondaj Lang | Android 13bf9603, selektè a vizib |
| --- | --- | --- |
| ![Angro ak lang melanje](android-anvan.jpg) | ![Koneksyon nan moman sondaj la](android-apre.jpg) | ![Lang sou Android](android-final.jpg) |

| iPhone 16 Pro Max, 8e18176d | iPhone SE 3, 8e18176d |
| --- | --- |
| ![Espanyòl](ios-max.jpg) | ![Anglè](ios-se.jpg) |

### Pèfòmans ak echèk anvan yo

- [SE 18.6 sou 19609c63](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51385697803) te pase 5 sou 6. Nan senaryo EN, Checkout te rete vizib lè Sant èd te dwe parèt. Lòt esè iOS te rete sou konfimasyon sistèm nan. [Pro Max](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51386890137) ak [Android](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51389879814) te pase 7 sou 7 chak sou 3455eda7. Android te gen 4 imaj prèske vid ak 12 vid sou ti ekran.
- [Android sou baz #851](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51407462734) te pase 7 sou 7. Apre 267 lyen, services/center ak services/my-quotes te prèske vid. Seleksyon lang san relansman te echwe. Apre relansman li te mache. Premye lansman 2,639 segonn, PSS 153 737 rive 492 204 kB, 91,67 % imaj anreta selon gfxinfo, P90 150 ms.
- Nan seri long 8e18176d, 225 imaj diferan sou 267, 26 sou 27 sou ti ekran. Zewo erè kaptirekran, zewo imaj konplètman inifòm, okenn crash oswa ANR Flexa nan dyagnostik seri a. Gen 18 imaj ki gen ti kontras, sitou siy chajman. CSV a make yo. Yon sondaj ka pran yon ekran anvan destinasyon an rive.
- Menm seri Android sa a pran 2,309 segonn pou lanse selon am start -W. PSS pase soti 158 585 a 522 653 kB apre 267 sondaj. Sou 12 079 imaj, 10 477 anreta, 86,74 %, P90 125 ms. Apre relansman ak tès kout yo, PSS 197 743 kB ak P90 73 ms. Sa mande retès fizik, li pa pwouve yon fuit memwa.

## Pwoblèm ak koreksyon

| Priyorite | Sa nou jwenn | Sa nou fè ak sa ki rete |
| --- | --- | --- |
| P0 | Okenn konfime nan ka ki te egzekite yo. | Bloke piblikasyon si yon kont wè done yon lòt, si gen doub chaj oswa aksè san dwa. Tès aparèy konekte yo poko fèt. |
| P1 | Home te retounen 3 enterè, 0 popilè, 7 resan nan [tès HTTP ki te echwe a](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51351571849). Nouvo pwodwi te deplase lòt yo apre melanj lan. | personalizedFeed.ts ak listings.ts aplike divèsite ak priyorite anvan melanj ak pagination. homePage.integration.test.ts tcheke 2 paj ak 20 ID diferan, 7/2/1 chak paj lè gen ase kandida, peyi, stock ak piblikasyon. Dènye pwòp anons vandè ki kalifye a ka toujou antre nan gwoup resan an san yon plas siplemantè. Sa rete pou konfime si objektif la se eskli tout pwòp anons. |
| P1 | CalcAI te kapab transfere mesaj san dyalòg sou ekran sa a. | calculator.tsx ak aiConsent.ts mande konfimasyon pou chak demann, konsève bouyon epi evite retounen yon repons apre dekoneksyon. Verifye sou ansyen build. |
| P1 | Modpas bliye ak koneksyon telefòn te voye itilizatè a sou sit entènèt. | LoginScreen.tsx konekte ekran natif yo. Resepsyon OTP rete. |
| P1 | Ekran ki te rete nan pil navigasyon an te ka redirije itilizatè a nan move moman. | BeautyGate, RestaurantGate, ServicesGate ak WholesaleGate limite redireksyon sou ekran aktif la. wholesaleFocus.test.js simile 20 ekran ki rete nan memwa. Pwoteksyon vandè ak admin rete. |
| P1 | Sou wholesale/country/[code], fonksyon an te sòti san jeton pandan loading te rete aktive. Lang yo te melanje. | 13bf9603 ajoute yon lyen lokalize pou envite tounen nan katalòg la. Lis prive a monte sèlman avèk jeton ak peyi kont lan. Paramèt lyen an pa chwazi peyi API a. Chanjman kont oswa peyi rekreye lis la. De tès nan wholesaleCountry.test.js te echwe anvan epi pase apre. Android konfime lyen an. iOS bloke. |
| P1 | Apre anpil navigasyon, ti ekran te montre paj anreta oswa prèske vid. Sou iOS yon lyen te konn rete dèyè konfimasyon sistèm nan. | withAndroidAdaptiveLayout.js adapte chanjman gwosè ak dansite. Workflow iOS tann konfimasyon epi egzije bon paj la. Repete ak app fèmen sou aparèy reyèl. |
| P2 | 7 kle tradiksyon te manke. Tit te konn rete anglè. Tèks anlè koneksyon te koupe. | LanguageContext, extraHt/Fr/En/Es, guest.ts, Checkout, Sant èd, Swivi ak AuthShell korije. 209 fichye gen kle literal t(). Okenn mank detekte pou kat lang yo. Tèks dinamik, gwo polis ak sipèpozisyon mande enspeksyon. |
| P3 | Plizyè wout bay menm imaj. | Ajoute yon kontwòl diferan sou chak ekran anvan ogmante kantite paj valide. |

## Ki sa ki rete pa modil

| Zòn | Pou teste sou anviwònman izole |
| --- | --- |
| Market, vandè, panier, kòmann | De achtè nan de peyi, vandè ak admin. Konpare rechèch, Home, detay, pri, stock, moderasyon, adrès, livrezon, peman, konfimasyon, anilasyon ak swivi. |
| Restaurant ak Angro | Vizitè ak pwopriyetè, meni ak lè ouvèti, galri ak retou, livrezon restoran, stock depo, chat Angro san panier, kont vandè ak admin. |
| Séduire Beauty ak Services | Orè reyèl, disponiblite, rezèvasyon an menm tan, anilasyon, ranbousman, verifikasyon pou vizit lakay, sèvis lokal ak dijital. |
| Auto Parts | Rechèch pa foto ak kòd, konpatibilite, konsantman AI, detay ak mesaj. |
| Abònman ak Boost | Pou magazen USD, Basic 5, Business 7.99, Professional 14.99 chak mwa. Video Boost yon sèl acha 5 pou 1 jou oswa 15 pou 7 jou. Chanje dire. Boost pwodwi sèlman pa dwe egzije videyo. Pri kòd yo pa pwouve pri magazen yo. |
| Mesaj, notifikasyon, pwofil | Foto, videyo, vwa, klavye, koupe rezo epi retounen. Dekonekte A, konekte B, verifye revokasyon sou sèvè, ansyen notifikasyon ak deep links. |
| Idantite, Support, FlexaBot ak admin | Evite verifye menm idantite a de fwa, Support tèks sèlman, refi AI, efasman kont, wòl, peyi ak ka entèdi 401/403. Pa gen kont admin tès nan sesyon aparèy yo. |

## Risk Apple ak Google ak telefòn reyèl

Kat revizyon manyèl rete pou deklarasyon vi prive Apple, Data Safety Google, règleman aktyèl yo ak premye ouvèti. Verifye kont demonstrasyon, efasman kont, konsantman AI, itilite natif, konpatibilite ansyen vèsyon, absans Music ak Wallet natif ak diferans ant acha dijital ak pwodwi fizik. Pa gen desizyon Apple oswa Google nan odit sa a.

Kat entegrasyon bloke sou aparèy, Stripe test, RevenueCat, StoreKit sandbox ak Google Play Billing. Yo bezwen kont ak konfigirasyon sandbox epi yon API tès aksesib sou aparèy yo. Verifye resi, doub peman, renouvèlman, anilasyon, restorasyon, ekspirasyon ak chanjman kont. Pa gen tranzaksyon reyèl. Zewo tès sou telefòn fizik. [16 gwoup tès](Flexa-845-Telefon.txt) bay bouton, rezilta atandi ak sa pou rapòte.

## #835 ak #837, diferans sou 11 echèk yo

Premye deskripsyon #835 sou 2be6411a te rapòte 2 179 pase ak 11 echèk. e0515cb8 te di li korije yo pita. #837 te site chanjman sa a. Sou 445bcb81 li pa t pote sèt fichye tès modifye yo ni fichye Beauty a. [Premye CI #835](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51012831330), [dezyèm CI #835](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51026574315) ak [CI #837](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51033692919) te chak pase 247 tès nan 11 fichye. Okenn nan sèt fichye modifye yo pa t nan lis sa a. Nou pa gen rapò orijinal ki nonmen 11 echèk yo youn pa youn.

dc5f08d2 te ogmante priyorite nouvo anons yo. e0515cb8 te fè rezilta atandi nan homeMix ak musicPersonalizedRouteOrder suiv 5/2/3. Sa te kontredi kondisyon 7/2/1 la. Nou verifye rezilta kliyan an resevwa sou de paj anplis tès melanj lan. Pa garanti menm kota si sous yo pa gen ase pwodwi diferan ki kalifye. Suite aktyèl la bay prèv pou nouvo vèsyon an sèlman.

| Fichye nan #835 | Konparezon ak kondisyon yo | Pase sou QA |
| --- | --- | ---: |
| authSendOtpEmailOnly | Vitest anrejistre tès yo. Pa febli otantifikasyon. SMS ak imèl reyèl rete. | 3 |
| globalOgShare | Wout la sèvi ak PremiumListingDetail. Tcheke adrès pataj sou konpozan an tou. | 4 |
| homeMix | Rejte 5/2/3. Verifye 7/2/1 jiska repons API a. | 6 |
| homePromoRotation | Tcheke afich natif expo-av. Autoplay, son, wotasyon ak dire enpresyon rete. | 5 |
| musicPersonalizedRouteOrder | Melanj pataje konsève 7/2/1 san aktive Music. | 2 |
| promoVideoContact | Lyen piblik /api/og/video/:id. Konfime redireksyon sou telefòn. | 5 |
| videoIngestion | purpose=boost pou Boost. San purpose oswa avèk listing, kont san plan dwe resevwa 403. Tès QA simile hasRole=false. Ka pozitif admin mande plis verifikasyon. | 6 |
| beauty/onboarding.tsx | Kòd aktyèl la deja pran peyi chwazi a oswa peyi kont lan san fòse Ayiti. Tcheke ansyen bouyon sou aparèy. | Analiz kòd |

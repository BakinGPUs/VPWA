# YAP!

Progresívna webová chatovacia aplikácia v štýle IRC / Slack (semestrálny projekt z predmetu VPWA, FIIT STU).

## Štruktúra projektu

**`yap-server`** – backend (AdonisJS 7, Lucid ORM + SQLite, `@adonisjs/auth`, VineJS, `@rlanz/socket`)
**`yap-client`** – frontend (Quasar 2 SPA/PWA, Vue 3 Options API, Pinia, Vue Router, Workbox)
**`docs/`** – dokumentácia a dátový model

## Požiadavky

**Node.js 24+** a **npm**

## Spustenie projektu

### 1. Server (`yap-server`)

```bash
cd yap-server
npm install
cp .env.example .env
node ace generate:key
node ace migration:fresh --seed
npm run dev
```

*(Na Windows PowerShell namiesto `cp` použite `Copy-Item .env.example .env`.)*

Server beží predvolene na `http://localhost:3333` (WebSocket na `/socket`).

### 2. Klient (`yap-client`)

```bash
cd yap-client
npm install
npm run dev
```

Pre spustenie alebo zostavenie v režime **PWA**:

```bash
npm run dev:pwa
# alebo produkčný build:
npm run build:pwa
```

Klient očakáva server na `http://localhost:3333` (možno prepísať premennou prostredia `API_URL`).

## Testovacie účty (seeder)

Heslo pre všetky účty zo seedera (`yap-server/database/seeders/main_seeder.ts`) je **`heslo123`**. Prihlásiť sa dá emailom aj nickom:

`jozko@stuba.sk` / nick `jozko`<br>
`ed@stuba.sk` / nick `peterbondra`<br>
`lucia@stuba.sk` / nick `lucia` (predvolene DND)<br>
`marek@stuba.sk` / nick `ludovahudbastanabalaza`<br>
`peto@stuba.sk` / nick `peto` (predvolene offline, má ban v `#linux`)<br>
`trollko@stuba.sk` / nick `trollko` (má 2/3 hlasov na kick v `#vseobecne`)<br>

## Podporované príkazy v príkazovom riadku

`/join channelName [private]` – pripojenie do existujúceho verejného kanála alebo vytvorenie nového (verejný/súkromný)<br>
`/invite nickName` – pozvanie používateľa do kanála (v súkromnom kanáli iba správca; správca vie týmto príkazom aj zrušiť ban)<br>
`/revoke nickName` – odobratie používateľa zo súkromného kanála (iba správca)<br>
`/kick nickName` – vyhodenie z verejného kanála (správca udelí trvalý ban ihneď, bežní členovia hlasujú: 3 unikátne hlasy = trvalý ban)<br>
`/list` – zoznam členov aktuálneho kanála (zobrazí sa aj v bočnom paneli)<br>
`/cancel` – zrušenie členstva v kanáli (ak odíde správca, kanál zaniká)<br>
`/quit` – zrušenie kanála správcom<br>

## Funkcionality

**Autentifikácia**: Registrácia, prihlásenie (email alebo nick) a odhlásenie pomocou prístupových tokenov (`Authorization: Bearer <token>`), obnovenie relácie po refreshi stránky.<br>
**Kanály a pozvánky**: Verejné a súkromné kanály, zvýraznené pozvánky navrchu zoznamu (prijatie/odmietnutie), automatický zánik kanálov neaktívnych viac ako 30 dní.<br>
**Používateľské stavy**: `Online`, `DND` (nerušiť – bez notifikácií), `Offline` (správy a písanie sa nedoručujú; po prepnutí do online sa kanály a správy automaticky aktualizujú). Pri zatvorení poslednej karty prehliadača sa používateľ po 3 sekundách prepne do `offline`.<br>
**Notifikácie**: Vystavujú sa iba keď aplikácia nie je v stave visible (`$q.appVisible`), používateľ je `online` a má povolené notifikácie v prehliadači; voliteľne iba pre správy s `@nick`.<br>
**História a zmienky**: Reverzný infinite scroll po 20 správach a vizuálne zvýraznenie správ adresovaných používateľovi (`@nickname`).<br>
**Písanie v reálnom čase**: Stavová lišta zobrazuje, kto aktuálne píše správu v kanáli; po kliknutí na nick sa otvorí živý náhľad rozpísaného textu cez WebSocket.<br>
**PWA**: Manifest a service worker (Workbox `generateSW`) s podporou inštalácie aplikácie.<br>

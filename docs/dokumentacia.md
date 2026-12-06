# YAP! - dokumentácia k 2. fáze

Predmet: Vývoj progresívnych webových aplikácií (VPWA), FIIT STU
Projekt: YAP! - webová chatovacia aplikácia v štýle IRC/Slack

## 1. Zadanie

Cieľom bolo navrhnúť a implementovať webovú aplikáciu na textovú komunikáciu cez kanály. Klient je Quasar SPA/PWA, server je AdonisJS s databázou. Požiadavky zo zadania:

1. Registrácia, prihlásenie a odhlásenie používateľa. Používateľ má meno, priezvisko, email a unikátny nickname.
2. Používateľ vidí zoznam kanálov, v ktorých je členom. Pozvánky sú zvýraznené a zobrazujú sa navrchu. Kanál má jedného správcu. Kanál, v ktorom 30 dní nepribudla správa, zaniká.
3. Správy a príkazy sa zadávajú cez príkazový riadok.
4. Vytvorenie kanála a správa členov príkazmi:
   - `/join channelName [private]` - pripojenie do verejného kanála alebo vytvorenie nového,
   - `/invite nickName` - pozvanie (v súkromnom kanáli iba správca, správca tým zruší aj ban),
   - `/revoke nickName` - odobratie zo súkromného kanála (iba správca),
   - `/kick nickName` - vo verejnom kanáli; správca dá ban hneď, bežní členovia hlasujú (3 hlasy = trvalý ban).
5. `/cancel` - odchod z kanála (ak odíde správca, kanál zanikne), `/quit` - zrušenie kanála správcom.
6. Správa adresovaná používateľovi (`@nickname`) je zvýraznená.
7. História správ sa načítava postupne (infinite scroll).
8. Notifikácie o nových správach, keď aplikácia nie je viditeľná. Dajú sa obmedziť iba na správy adresované mne.
9. Stav používateľa online / DND / offline. Pri DND nechodia notifikácie, pri offline sa nezobrazujú nové správy a po prepnutí do online sa kanály aktualizujú.
10. `/list` - zoznam členov kanála.
11. Živý náhlad - ostatní členovia vidia, kto práve píše, a po kliknutí na meno aj rozpísaný text.

## 2. Fyzický dátový model

![Dátový model](datovy-model.png)

Zdroj: `docs/datovy-model.puml`, model zodpovedá migráciám v `yap-server/database/migrations`.

| Tabulka | Popis |
|---|---|
| `users` | používatelia, `status` (online/dnd/offline) a nastavenie `notify_only_mentions` |
| `auth_access_tokens` | prihlasovacie tokeny (AdonisJS access tokens) |
| `channels` | kanály, `type` (public/private), správca `admin_id`, `last_message_at` |
| `channel_members` | členstvo v kanáli, `state` (joined/invited/banned) |
| `messages` | správy v kanáli |
| `kick_votes` | hlasy za vyhodenie (`user_id` koho, `voter_id` kto hlasoval) |

### Zmeny oproti 1. fáze



- Názvy tabuliek a stĺpcov sú podľa konvencie Lucid (`snake_case`, množné číslo), napr. `Member` -> `channel_members`, `Kick` -> `kick_votes`.
- Pribudla tabuľka `auth_access_tokens`, lebo prihlásenie je cez access tokeny (Bearer).
- `users` má navyše `notify_only_mentions` (nastavenie notifikácie sa ukladá na serveri) a `full_name` zo šablóny AdonisJS (`npm init adonisjs@latest yap-server`).
- `Channel.lastMessage` je teraz `last_message_at` (timestamp). Podľa neho sa mažú kanály neaktívne viac ako 30 dní.
- `Member.state` má hodnoty `joined`, `invited` a `banned`. Ban sa teda neukladá zvlášť ale ako stav. Dvojica `(channel_id, user_id)` je unique.
- `Kick.by` je teraz `voter_id`. Trojica `(channel_id, user_id, voter_id)` je unique, ošetruje že člen môže za vyhodenie hlasovať iba raz.
- `Message.time` nahradil `created_at`. Každá tabuľka má `created_at` a `updated_at`.
- `messages` má index `(channel_id, id)` kvôli stránkovaniu histórie.

## 3. Architektúra aplikácie

![Architektúra](architektura.png)

Zdroj: `docs/architektura.puml`.

**Klient (`yap-client`)** - Quasar 2 SPA/PWA, Vue 3, Options API.

- `layouts/MainLayout.vue` obsahuje hlavičku, zoznam kanálov, príkazový riadok a notifikácie. Obsah kanála sa zobrazuje cez `<router-view />`.
- `pages/ChannelPage.vue` zobrazuje správy, infinite scroll a kartu pozvánky. `pages/LoginPage.vue` slúži na prihlásenie a registráciu.
- `components/` obsahuje `MembersDrawer`, `CreateChannelDialog` a `TypingPreviewDialog`.
- Pinia stores: `auth` (prihlásený používateľ, stav, nastavenia) a `channels` (kanály, členovia, správy, príkazy, typing).
- Boot súbory: `auth.js` (router guard, obnovenie session) a `socket.js` (pripojenie WebSocketu a prepojenie eventov so store).
- `api.js` posiela REST požiadavky cez `fetch` s Bearer tokenom, `socket.js` je jednoduchý WebSocket klient.

**Server (`yap-server`)** - AdonisJS 7.

- `start/routes.ts` - REST API pod `/api/v1`, chránené `auth` middlewarom.
- Controllers: `AccessTokens`, `NewAccount`, `Profile`, `Channels`, `Messages`, `Settings`.
- VineJS validátory kontrolujú vstupy (nick, názov kanála, text správy, stav).
- Repositories (`ChannelRepository`, `MessageRepository`) obsahujú databázové dotazy
- `@rlanz/socket` a `app/channels/user_channel.ts` tvoria WebSocket kanál `users/:id`. `services/notify.ts` posiela eventy členom kanála.
- Databáza je SQLite (`tmp/db.sqlite3`).

**Komunikácia:**

```
klient REST (Bearer token) -> server : prihlásenie, príkazy, odoslanie správy, história
klient WS message 'typing' -> server : rozpísaný text
server WS event            -> klient : message:new, typing, channels:changed, status:changed
```

## 4. Návrhové rozhodnutia

**Knižnice**

- **@rlanz/socket** - WebSocket integrácia pre AdonisJS 7. Ponúka kanály s (`users/:id`) parametrom a handlery`@onMessage` pre správy od klienta. Na klientovi stačil klasický `WebSocket`.
- **better-sqlite3** - DB v v 1 subore na disku, netreba zvlášt server, vytvorenie cez `migration:fresh --seed`. Na windows potrebuje pri inštalácii build tools modul.
- **Pinia** - stav aplikácie (kanály, správy, používateľ) zdieľajú layout
- **VineJS** - validácia požiadaviek na serveri
- **Quasar PWA** (workbox `generateSW`) - manifest a service worker, aplikácia sa dá nainštalovať.

**Autentifikácia**

- Prihlásenie vráti access token (`DbAccessTokensProvider`). Klient ho uloží a posiela v headri `Authorization: Bearer <token>`.
- WebSocket v prehliadači nevie poslať vlastný header, preto sa token posiela v URL (`/socket?token=...`). Server ho overí v `config/socket.ts` (`authenticate`). Bez platného tokenu sa spojenie odmietne.
- Prihlásiť sa dá emailom aj nickom.

**REST + WebSocket, kanál `users/:id`**

- Každý používateľ sa po pripojení prihlási iba na svoj kanál `users/:id`. Funkcia `onlyMe` zabráni prihláseniu na cudzí kanál.
- Akcie (správa, príkaz, zmena stavu) idú cez REST. Server zmenu uloží a cez `notify.ts` pošle event každému členovi kanála do jeho `users/:id`. Výhodou je to že jedno spojenie stačí na všetky kanály a server presne vie, komu čo posiela (napr. offline používateľovi neposiela nič).
- Živý náhľad písania ide naopak z klienta cez WebSocket (`message` s eventom `typing`), lebo sa posiela často (cooldown 300 ms) a HTTP requesy by spamovali server. Server overí, či je odosielateľ členom kanála.
- Keď používateľ zatvorí poslednú kartu, server ho po 3 s prepne do offline. Po výpadku sa klient pripojí znova a natiahne zmeškané správy.

**Ostatné**

- Kanály neaktívne viac ako 30 dní sa mažú pri načítaní zoznamu kanálov a pri `/join` (`Channel.deleteExpired`), nie je na to samostatný job.
- História sa načítava po 20 správach od najnovších.

## 5. Snímky obrazovky

**Prihlásenie**

![Prihlásenie](screenshots/1.png)

**Kanál so správami** - správa s `@jozko` je zvýraznená, pozvánka do kanála `hry` je navrchu zoznamu.

![Kanál so správami](screenshots/2.png)

**Príkaz `/list`** - pravý panel so zoznamom členov a ich stavom.

![Zoznam členov](screenshots/3.png)

**Živý náhľad** - v spodnej lište je vidieť, kto píše, po kliknutí na meno sa zobrazí rozpísaný text.

![Živý náhľad](screenshots/4.png)

**Vytvorenie kanála cez UI** (alternatíva k `/join nazov private`)

![Nový kanál](screenshots/5.png)

**Pozvánka** - pozvaný používateľ ju môže prijať alebo odmietnuť.

![Pozvánka](screenshots/6.png)

**Príkaz `/kick`** - tretí hlas znamená trvalý ban.

![Kick](screenshots/7.png)

**Stav offline** - nové správy sa nezobrazujú, výber stavu je v hlavičke.

![Offline](screenshots/8.png)

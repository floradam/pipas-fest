# Pipas Fest — sito del matrimonio-festival

Sito statico, zero dipendenze: `index.html` + `css/styles.css` + `js/main.js`.
Si pubblica caricando la cartella così com'è su Netlify, Vercel, GitHub Pages o qualunque hosting statico.

## Anteprima in locale

```bash
node .claude/server.js
```

poi apri http://localhost:4195 (oppure qualunque altro server statico, es. `python3 -m http.server`).

## Cose da sostituire prima di andare online

| Cosa | Dove |
|------|------|
| **Icone delle carte "Quattro"** (6) | `assets/icons/icon-01.svg` … `icon-06.svg`: le icone disegnate da voi, colorate di bianco crema (`fill="#fbf8f3"` sul tag `svg`). Per cambiarne una sostituisci il file e rimetti quel `fill`. |
| **Foto delle carte** (6) | `assets/photos/deck-01.jpg` … `deck-06.jpg`: la carta N mostra la foto N. La 1 è la foto da bambine; la 5 (divano) è ritagliata intorno a voi due; la 1, la 2 e la 6 hanno un'inquadratura spostata (`object-position` nell'`index.html`). |
| **Foto della Cina** | `assets/photos/cina.jpg`: la vostra foto in Cina. Su telefono è ritagliata in verticale e centrata sui visi (`object-position` nell'`index.html`). |
| **Lista invitati** | `js/guests.js`: un nome per riga, come deve apparire nei suggerimenti del campo "Chi sei?" e sul biglietto. Il file è pubblico: chi ha il link del sito può leggere i nomi. |
| **IBAN e intestatario** | `index.html`, il blocco `.iban-box` (`data-iban`, `data-iban-holder`). |
| **Numeri WhatsApp** | `index.html`, sotto il campo "Chi sei?" e nel footer: "Scrivi su WhatsApp a Flora o Francesca", un link per ciascuna. Flora `https://wa.me/393934526890`, Francesca `https://wa.me/393339583476` (prefisso 39, senza `+` né spazi). Il messaggio già scritto resta. |
| **Data** | se cambia: cerca `29` in `index.html`, aggiorna `data-countdown`, il file `.ics` e il link Google Calendar. |
| **Orari nel calendario** | `assets/pipas-fest.ics` (bottone "Salva nel calendario") e il link Google Calendar nella card Data usano 16:00–02:00 del 21–22 maggio 2027, ora italiana (in UTC: `20270521T140000Z` / `20270522T000000Z`). Se cambia l'orario aggiorna entrambi e il `data-countdown`. Il file include un promemoria una settimana prima. |
| **Link del banner line-up** | `index.html`, `<a class="banner" href="#lineup">` → quando la scaletta è pronta puntalo alla pagina/PDF della line-up. |
| **Anteprima del link** | `assets/og-image.jpg` (1200×630): l'immagine che appare quando il link viene condiviso su WhatsApp, Telegram e social. Nell'`index.html` i tag `og:image` usano l'indirizzo completo `https://pipasfest.netlify.app/…`: se cambia il dominio, aggiornali. WhatsApp tiene in memoria le anteprime già viste, quindi un cambio d'immagine può comparire in ritardo. |

## Font

Broadsheet (Regular + Italic) e DM Sans (variabile) sono in `assets/fonts/` e caricati via `@font-face`. Verifica la licenza web di Broadsheet prima della pubblicazione.

## Gradiente lava

`js/main.js` → classe `Lava`. Gli stop colore e le posizioni (.124 / .36 / .507 / .771) vengono dal file di blend fornito; la velocità è `this.speed`, la grana è il layer CSS `.grain`. Con `prefers-reduced-motion` il gradiente resta fermo.

## RSVP su Notion

Il form RSVP manda ogni risposta a `/api/rsvp`. In produzione quell'indirizzo è la funzione `netlify/functions/rsvp.mjs`, che crea una riga nel tuo database Notion. In locale lo stesso indirizzo è un ricevitore di prova che scrive le risposte in `.claude/rsvp-dev-log.jsonl`.

1. **Database Notion**: è il database "Invitati" ([link](https://app.notion.com/p/b23285eb0acc82eb8ecf81f2b024eccb?v=0b1285eb0acc834bb443883c2590e2d8), id già impostato nella funzione). Contiene già una riga per invitato: quando qualcuno risponde, la funzione aggiorna la riga con lo stesso Nome; se il nome non c'è, ne crea una nuova. Le colonne vengono riconosciute dal tipo e dal nome, maiuscole e accenti non contano:

   | Colonna | Tipo |
   |---|---|
   | Nome | Titolo |
   | Partecipa | Selezione (opzioni `Sì`, `No`, `In attesa`) |
   | Email | Email |
   | Restrizioni alimentari | Testo |
   | Necessità | Testo |
   | Risposto il | Data |

   La colonna Gruppo non viene toccata. Perché l'aggiornamento trovi la riga giusta, i nomi in `js/guests.js` devono essere scritti come in Notion.

2. **Integrazione**: su notion.so/my-integrations crea un'integrazione interna e copia la chiave. Poi, dal database, menu `•••` → Connessioni → aggiungi l'integrazione.
3. **Netlify**: pubblica la cartella su Netlify e in Site settings → Environment variables imposta `NOTION_TOKEN` (la chiave). `NOTION_DATABASE_ID` serve solo se un giorno cambi database.

**Provare in locale con Notion vero**: esegui `zsh .claude/set-notion-token-clipboard.sh` dopo aver copiato il token. Da quel momento l'anteprima locale salva su Notion con la stessa funzione di Netlify. Il token resta in `.claude/notion.env`, che non va mai pubblicato. Cancellando quel file si torna al ricevitore di prova.

Se il salvataggio non riesce, l'invitato vede un messaggio di errore e il biglietto non viene generato, così nessuna risposta va persa senza che lui lo sappia. Per provare il sito senza salvare nulla, svuota `data-endpoint` nel form: verrà generato solo il biglietto.

Il biglietto è un JPG 1080×1920 disegnato nel browser con il nome scelto. Su Android e computer si scarica subito. Su iPhone il bottone "Salva il biglietto" apre il menu di condivisione, da cui si sceglie "Salva immagine".


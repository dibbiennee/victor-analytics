# Victor Analytics — Guida di integrazione

Sistema di tracciamento leggero e multi-sito. Per integrare un sito basta **una riga**.
Nessun cookie (usa solo `sessionStorage`), nessuna dipendenza, asincrono: non rallenta il sito.

**Endpoint:** `https://victoranalytics-live.vercel.app`

---

## 0. Installer automatico (consigliato)

Strumento **generico, senza argomenti**. Dalla cartella del progetto lancia:

```bash
node "/percorso/VICTOR ANALYTICS/install.mjs"
```

Rileva da solo **HTML statico** o **Next.js**, ricava il `data-site` dal **nome del progetto**
(package.json `name` o cartella) e inietta lo snippet nel punto giusto.
È **idempotente** (se c'è già non duplica) e **non deploya**: controlli `git diff` e committi/deployi tu.

Opzioni:
- `--site NOME` — forza il `data-site` (default: dal nome progetto)
- `--conversion grazie.html` — (HTML) segna quella pagina come conversione
- `--files index.html,prezzi.html` — (HTML) inietta solo in questi file
- `--all` — (HTML) includi anche preview/template (di default saltati)
- `--dry-run` — anteprima senza scrivere

> Per i Next.js l'installer mette lo snippet base; la **conversione** la incolli tu sulla pagina
> di acquisto riuscito (a fine run lo script stampa l'`useEffect` esatto).

---

## 1. Installazione base (ogni sito)

Incollare nel `<head>` di **tutte le pagine** (cambia solo `data-site`):

```html
<script src="https://victoranalytics-live.vercel.app/t.js" data-site="NOME_SITO" defer></script>
```

Traccia automaticamente: visite, profondità di scroll (25/50/75/100%), tempo sulla pagina,
click sui pulsanti d'acquisto, e uscite (con quanto scroll/tempo).

### Variante Next.js / React

Carica lo snippet col componente `Script` nel layout principale (`app/layout.tsx`):

```tsx
import Script from "next/script";

// dentro il <body>:
<Script src="https://victoranalytics-live.vercel.app/t.js" data-site="NOME_SITO" strategy="afterInteractive" />
```

## 2. Conversione (pagina di "grazie" / pagamento riuscito)

Va segnalata la conversione quando l'acquisto è andato a buon fine. Due modi:

**a) Pagina dedicata di grazie** — aggiungi `data-conversion="1"` allo stesso script:
```html
<script src="https://victoranalytics-live.vercel.app/t.js" data-site="NOME_SITO" data-conversion="1" defer></script>
```

**b) Conversione via JavaScript** (es. dopo un pagamento andato a buon fine, senza cambio pagina):
```js
navigator.sendBeacon(
  "https://victoranalytics-live.vercel.app/api/track",
  new Blob([JSON.stringify({ site: "NOME_SITO", event: "conversion", page: location.pathname })], { type: "text/plain" })
);
```

## 3. Pulsanti d'acquisto (opzionale ma consigliato)

I link verso pagamenti (stripe/paypal/checkout) vengono rilevati da soli. Per forzare un
pulsante come "acquista", aggiungi l'attributo `data-track-buy`:
```html
<a href="..." data-track-buy>Acquista ora</a>
```

## 4. Note per siti SPA / Next.js
Lo script traccia la pagina d'ingresso. Per le navigazioni interne senza ricaricamento, si può
ri-emettere una "view" al cambio rotta (facoltativo) con:
```js
navigator.sendBeacon("https://victoranalytics-live.vercel.app/api/track",
  new Blob([JSON.stringify({ site:"NOME_SITO", event:"view", page:location.pathname })],{type:"text/plain"}));
```

---

## Slug assegnati (`data-site`)

| Sito | data-site |
|------|-----------|
| esamefacile.site | `esamefacile` *(già integrato)* |
| elitewebconsult (pagina pagamento) | `elitewebconsult` |
| satoshiweb.it | `satoshiweb` |
| patenteveloce.com | `patenteveloce` |
| ordify.vercel.app | `ordify` |

> Aggiungere un sito nuovo = usare lo snippet con un nuovo `data-site`. Compare da solo nei report, senza configurazione.

---

## Istruzioni specifiche per elitewebconsult (pay.html)

1. Nel `<head>` di `pay.html`:
   ```html
   <script src="https://victoranalytics-live.vercel.app/t.js" data-site="elitewebconsult" defer></script>
   ```
2. Nel punto del codice in cui **il pagamento è andato a buon fine** (prima del redirect a
   `esamefacile.site/checkout/success`), aggiungere:
   ```js
   try {
     navigator.sendBeacon("https://victoranalytics-live.vercel.app/api/track",
       new Blob([JSON.stringify({ site:"elitewebconsult", event:"conversion", page:location.pathname })],{type:"text/plain"}));
   } catch (e) {}
   ```

Tutto qui. Nessun dato sensibile viene inviato (solo evento, pagina, scroll/tempo anonimi).

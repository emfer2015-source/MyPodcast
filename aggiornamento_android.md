# Guida:  Aggiornamento App Android

Per aggiornare la tua applicazione Android con le nuove modifiche apportate al codice React, segui questi passaggi nel terminale (all'interno della cartella principale del progetto `MyPodcast`).

## Passaggi Necessari

### 1. Genera la Build del Progetto Web
Prima di tutto, devi trasformare il codice React in file statici pronti per l'app.
```bash
npm run build
```

### 2. Sincronizza i file con Android
Una volta generata la cartella `dist`, devi sincronizzarla con la cartella `android` di Capacitor.
```bash
npm run cap:sync
```
*Questo comando copierà i nuovi file e aggiornerà eventuali plugin.*

### 3. (Opzionale) Apri Android Studio
Se vuoi compilare l'APK o testare l'app su un emulatore/dispositivo fisico:
```bash
npm run cap:open
```
*Una volta aperto Android Studio, clicca sull'icona **"Play"** (triangolo verde) in alto a destra per avviare l'app.*

---

## Riassunto veloce (Comando unico)
Se vuoi fare tutto in un colpo solo, puoi copiare e incollare questo comando:
```bash
npm run build && npm run cap:sync
```

> [!TIP]
> Ricordati di aver collegato il tuo smartphone con il **Debug USB** attivo o di avere un emulatore configurato in Android Studio per vedere le modifiche.

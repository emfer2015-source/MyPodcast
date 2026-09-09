# MyPodcast by EmFer 🎙️

**MyPodcast** è un'applicazione moderna per l'ascolto, la gestione e il download offline di podcast su piattaforme **Web** e **Android**, realizzata con **React 19**, **Vite** e **Capacitor 8**.

---

## ✨ Funzionalità Principali

- 🔍 **Ricerca Podcast**: Esplora e trova i tuoi podcast preferiti tramite l'integrazione con le API di ricerca e i feed RSS.
- 📂 **Organizzazione in Cartelle**: Suddividi e archivia gli episodi in cartelle personalizzate per un ascolto su misura.
- 💾 **Ascolto Offline**: Scarica gli episodi direttamente sul dispositivo (tramite *Capacitor Filesystem*) per riprodurli senza connessione dati.
- 🔄 **Download Automatico Feed**: Possibilità di abilitare il download automatico per i feed seguiti.
- 🎵 **MiniPlayer & Riproduzione Continua**: Player audio fluido e intuitivo con controlli rapidi.
- 📱 **Supporto Android Nativo & Foreground Service**: Riproduzione in background garantita anche a schermo spento con servizio Android dedicato.

---

## 🛠️ Stack Tecnologico

- **Frontend**: [React 19](https://react.dev/), [Vite](https://vitejs.dev/)
- **Mobile Runtime**: [Capacitor 8](https://capacitorjs.com/) (Android, App, Filesystem, Haptics, StatusBar)
- **Styling**: CSS moderno e reattivo
- **Backend / Proxy Locale**: Node.js (`server.mjs`) per parsing RSS e gestione CORS

---

## 🚀 Guida Rapida

### 1. Prerequisiti
- [Node.js](https://nodejs.org/) (versione 18 o superiore consigliata)
- [Android Studio](https://developer.android.com/studio) (per compilare ed eseguire l'applicazione Android)

### 2. Installazione delle dipendenze
```bash
npm install
```

### 3. Avvio in modalità sviluppo (Web)
```bash
npm run dev
```
L'applicazione web sarà accessibile all'indirizzo locale (solitamente `http://localhost:5173`).

---

## 📱 Compilazione e Sincronizzazione Android

Per sincronizzare il codice dell'app con il progetto Android:

### Generazione build web
```bash
npm run build
```

### Sincronizzazione con Capacitor
```bash
npm run cap:sync
```

*(oppure in un unico passaggio: `npm run build && npm run cap:sync`)*

### Apertura in Android Studio
```bash
npm run cap:open
```
Una volta aperto Android Studio, seleziona il tuo dispositivo (fisico o emulatore) e premi **Run** (icona ▶️).

---

## 📄 Licenza

Progetto ad uso personale / distribuito sotto licenza privata.

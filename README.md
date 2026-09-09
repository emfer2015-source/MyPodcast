# MyPodcast by EmFer 🎙️

[![React](https://img.shields.io/badge/React-19.1.0-61dafb?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-7.3.3-646cff?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Capacitor](https://img.shields.io/badge/Capacitor-8.3.3-119EFF?logo=capacitor&logoColor=white)](https://capacitorjs.com/)
[![Android](https://img.shields.io/badge/Platform-Android%20%7C%20Web-3DDC84?logo=android&logoColor=white)](https://developer.android.com/)
[![Version](https://img.shields.io/badge/version-1.0.4-blue.svg)](package.json)

**MyPodcast** è un'applicazione ibrida moderna per l'ascolto, l'organizzazione e il download offline di podcast su **Android** e **Web**. Sviluppata con **React 19**, **Vite** e integrata nativamente tramite **Capacitor 8**, offre riproduzione continua in background con servizio foreground Android dedicato.

---

## 🌟 Caratteristiche Principali

- 🔍 **Ricerca Podcast & Esplorazione Feed**
  - Ricerca globale di podcast tramite iTunes Search API.
  - Analisi e parsing dettagliato dei feed RSS (titoli, copertine, date, durate ed allegati multimediali).
- 📁 **Organizzazione in Cartelle Personalizzate**
  - Creazione e gestione di raccolte/cartelle per suddividere gli episodi a piacere.
- 💾 **Download & Ascolto Offline**
  - Download degli episodi direttamente nella memoria locale del dispositivo tramite `@capacitor/filesystem`.
  - Riproduzione autonoma senza connessione internet attiva.
- 🔄 **Auto-Download dei Feed**
  - Possibilità di contrassegnare feed specifici per il download automatico dei nuovi episodi.
- 🎧 **Player Audio Avanzato (`useAudioPlayer`)**
  - MiniPlayer persistente con barra di avanzamento, controlli di salto (+15s / -15s), velocità di riproduzione e volume.
- 📱 **Supporto Nativo Android & Background Service**
  - Servizio dedicato `MyForegroundService` (`FOREGROUND_SERVICE_MEDIA_PLAYBACK`) con notifica permanente di controllo per impedire al sistema operativo di interrompere l'ascolto a schermo spento.
  - Feedback aptico integrato (`@capacitor/haptics`) e gestione della barra di stato (`@capacitor/status-bar`).

---

## 📂 Struttura del Progetto

```text
MyPodcast/
├── android/                   # Progetto nativo Android (Gradle, Java, Risorse)
│   ├── app/src/main/
│   │   ├── AndroidManifest.xml # Permessi (Foreground Service, Wake Lock, Internet)
│   │   └── java/com/mypodcast/app/
│   │       ├── MainActivity.java
│   │       └── MyForegroundService.java # Gestione riproduzione audio in background
├── assets/                    # Icone e splash screen sorgente per Capacitor Assets
├── icons/                     # Icone PWA / Web (webp a varie risoluzioni)
├── public/                    # Asset statici web (manifest, favicon, icone SVG)
├── src/
│   ├── App.jsx                # Componente radice e navigazione principale
│   ├── FeedDetail.jsx         # Vista dettaglio podcast e lista episodi
│   ├── LibraryPage.jsx        # Gestione cartelle, episodi salvati e download
│   ├── MiniPlayer.jsx         # Player compatto in sovrimpressione
│   ├── SearchPage.jsx         # Pagina di ricerca e scoperta podcast
│   ├── Icons.jsx              # Iconografia SVG dell'applicazione
│   ├── useAudioPlayer.js      # Hook personalizzato per la riproduzione audio
│   ├── useStore.jsx           # Store di stato (cartelle, preferiti, cache, download)
│   ├── index.css              # Stili CSS e variabili tema
│   ├── main.jsx               # Entrypoint applicazione React
│   └── main.ts                # Inizializzazioni native Capacitor
├── capacitor.config.json      # Configurazione Capacitor (App ID, permessi HTTP)
├── server.mjs                 # Proxy locale Node.js (bypass CORS e parser RSS)
├── vite.config.js             # Configurazione Vite
└── package.json               # Dipendenze e script npm
```

---

## 🛠️ Stack Tecnologico

| Componente | Tecnologia | Versione |
| :--- | :--- | :--- |
| **Linguaggio & UI** | React, JSX, JavaScript (ES Modules) | `^19.1.0` |
| **Bundler & Dev Server** | Vite | `^7.3.3` |
| **Mobile Core** | Capacitor CLI & Core | `^8.3.3` |
| **Piattaforma Nativa** | Capacitor Android | `^8.3.3` |
| **Plugin Nativi** | Filesystem, Haptics, StatusBar, App | `^8.x` |
| **Backend / Proxy** | Node.js nativo (HTTP/HTTPS) | `server.mjs` |

---

## 🚀 Guida all'Installazione e Sviluppo

### Prerequisiti
- **Node.js**: Versione 18 o superiore
- **Android Studio**: Con SDK Android installato (per la compilazione APK/AAB)
- **Dispositivo Android o Emulatore** (con opzioni sviluppatore e Debug USB abilitati)

### 1. Clona il repository
```bash
git clone https://github.com/emfer2015-source/MyPodcast.git
cd MyPodcast
```

### 2. Installa le dipendenze
```bash
npm install
```

### 3. Avvia il server di sviluppo (Web)
```bash
npm run dev
```
L'applicazione web sarà accessibile all'indirizzo `http://localhost:5173`.

### 4. (Opzionale) Avvia il Proxy RSS Locale
Se testi da browser desktop e riscontri blocchi CORS su alcuni feed RSS:
```bash
node server.mjs
```

---

## 📱 Flusso di Build e Aggiornamento Android

Ogni volta che effettui modifiche al codice frontend (React/CSS/JS) e desideri testarle sull'applicazione Android:

```bash
# 1. Compila i file statici di produzione (in /dist)
npm run build

# 2. Sincronizza i file web e i plugin nativi con la cartella Android
npm run cap:sync

# 3. Apri il progetto in Android Studio
npm run cap:open
```

> [!TIP]
> **Comando rapido per sincronizzare tutto:**
> ```bash
> npm run build && npm run cap:sync
> ```
> Una volta completato, ti basta premere il pulsante verde **Run ▶️** in Android Studio per installare l'app aggiornata sul tuo smartphone.

---

## 🔐 Permessi Android Richiesti

Nel file `AndroidManifest.xml` sono configurati i seguenti permessi essenziali:
- `android.permission.INTERNET`: Per il recupero dei feed RSS, la ricerca e lo streaming degli episodi.
- `android.permission.FOREGROUND_SERVICE`: Per consentire l'esecuzione del servizio di riproduzione audio in primo piano.
- `android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK`: Dichiarazione specifica per Android 14+ per la riproduzione multimediale continua.
- `android.permission.WAKE_LOCK`: Per evitare la sospensione della CPU durante la riproduzione.
- `android.permission.POST_NOTIFICATIONS`: Per mostrare la notifica multimediale interattiva su Android 13+.

---

## 👨‍💻 Autore

Sviluppato da **EmFer** ([@emfer2015-source](https://github.com/emfer2015-source)).

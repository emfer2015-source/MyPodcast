import React, { useState } from 'react';
import { useStore } from './useStore.jsx';
import SearchPage from './SearchPage.jsx';
import LibraryPage from './LibraryPage.jsx';
import FeedDetail from './FeedDetail.jsx';
import MiniPlayer from './MiniPlayer.jsx';
import { IconSearch, IconLibrary, IconPodcast } from './Icons.jsx';

const APP_VERSION = __APP_VERSION__; // from package.json (vite.config.js)

export default function App() {
  const store = useStore();
  const [tab, setTab] = useState('search');
  // Stack of opened feeds, so "Indietro" goes from an audiobook back to its programme.
  const [feedStack, setFeedStack] = useState([]);
  const feedUrl = feedStack[feedStack.length - 1] || null;

  const showFeedDetail = (url) => {
    setFeedStack([url]);
    setTab('feed');
  };

  const openFeed = (url, { replace = false } = {}) => {
    setFeedStack(prev => (replace ? [...prev.slice(0, -1), url] : [...prev, url]));
    setTab('feed');
  };

  const backFromFeed = () => {
    if (feedStack.length > 1) {
      setFeedStack(prev => prev.slice(0, -1));
      return;
    }
    setFeedStack([]);
    setTab('search');
  };

  return (
    <div className="app">
      {/* Header */}
      <div className="app-header">
        <div>
          <h1> EmFerPodcast </h1>
          <span className="app-version">v{APP_VERSION}</span>
        </div>
        {tab === 'feed' && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Dettaglio Feed</span>}
      </div>

      {/* Content */}
      <div className={`app-content ${store.currentEpisode ? 'has-player' : ''}`}>
        {tab === 'search' && (
          <SearchPage
            folders={store.folders}
            onAddEpisode={store.addEpisodeToFolder}
            onShowFeedDetail={showFeedDetail}
            showToast={store.showToast}
            searchQuery={store.searchQuery}
            setSearchQuery={store.setSearchQuery}
            searchResults={store.searchResults}
            setSearchResults={store.setSearchResults}
            searchLoading={store.searchLoading}
            searchPodcasts={store.searchPodcasts}
          />
        )}
        {tab === 'feed' && (
          <FeedDetail
            feedUrl={feedUrl}
            folders={store.folders}
            onAddEpisode={store.addEpisodeToFolder}
            onAddEpisodes={store.addEpisodesToFolder}
            autoDownloadFeeds={store.autoDownloadFeeds}
            onToggleAutoDownload={store.toggleAutoDownloadFeed}
            onAutoDownloadChecked={store.markAutoDownloadChecked}
            onPlayEpisode={store.playEpisode}
            onOpenFeed={openFeed}
            onBack={backFromFeed}
            showToast={store.showToast}
          />
        )}
        {tab === 'library' && (
          <LibraryPage
            folders={store.folders}
            episodes={store.episodes}
            currentEpisode={store.currentEpisode}
            addFolder={store.addFolder}
            deleteFolder={store.deleteFolder}
            renameFolder={store.renameFolder}
            deleteEpisodes={store.deleteEpisodes}
            moveEpisode={store.moveEpisode}
            playEpisode={store.playEpisode}
            folderPrefs={store.folderPrefs}
            setFolderPreference={store.setFolderPreference}
            addEpisodesToFolder={store.addEpisodesToFolder}
            showToast={store.showToast}
          />
        )}
      </div>

      {/* Mini Player */}
      <MiniPlayer
        currentEpisode={store.currentEpisode}
        isPlaying={store.isPlaying}
        progress={store.progress}
        duration={store.duration}
        playbackRate={store.playbackRate}
        onTogglePlay={store.togglePlay}
        onNext={store.playNext}
        onPrev={store.playPrev}
        onSeek={store.seekTo}
        onSkip={store.skip}
        onChangeSpeed={store.changePlaybackRate}
        onStop={store.stopPlayback}
      />

      {/* Bottom Navigation */}
      <nav className="bottom-nav">
        <button
          className={`nav-item ${tab === 'search' || tab === 'feed' ? 'active' : ''}`}
          onClick={() => { setTab('search'); setFeedStack([]); }}
          id="nav-search"
        >
          <IconSearch />
          <span>Cerca</span>
        </button>
        <button
          className={`nav-item ${tab === 'library' ? 'active' : ''}`}
          onClick={() => setTab('library')}
          id="nav-library"
        >
          <IconLibrary />
          <span>Libreria</span>
        </button>
      </nav>

      {/* Toast */}
      {store.toast && <div className="toast" id="toast-msg">{store.toast}</div>}

      {store.downloadQueue && (
        <div className="download-panel">
          <div className="download-panel-row">
            <div>
              <strong>
                {store.downloadQueue.isCancelling ? 'Annullamento...' : 'Download episodi'}
              </strong>
              <span>
                {store.downloadQueue.completed}/{store.downloadQueue.total}
                {store.downloadQueue.failed > 0 ? ` - errori ${store.downloadQueue.failed}` : ''}
              </span>
            </div>
            <button className="action-btn danger" onClick={store.cancelDownloadQueue}>
              Annulla
            </button>
          </div>
          <div className="download-progress">
            <div
              style={{ width: `${Math.round((store.downloadQueue.completed / store.downloadQueue.total) * 100)}%` }}
            />
          </div>
          <p>{store.downloadQueue.currentTitle}</p>
        </div>
      )}
    </div>
  );
}

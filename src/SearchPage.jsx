import React from 'react';
import { IconSearch, IconDownload, IconChevronRight } from './Icons.jsx';

export default function SearchPage({
  folders,
  onAddEpisode,
  onShowFeedDetail,
  showToast,
  searchQuery,
  setSearchQuery,
  searchResults,
  searchLoading,
  searchPodcasts,
}) {

  const handleSearch = () => {
    // If it looks like an RSS URL, navigate directly to FeedDetail
    if (searchQuery.trim().startsWith('http')) {
      onShowFeedDetail(searchQuery.trim());
      return;
    }
    searchPodcasts();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleSearch();
  };

  return (
    <div>
      <div className="search-bar">
        <IconSearch />
        <input
          id="search-input"
          type="text"
          placeholder="Cerca podcast o incolla URL RSS..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button onClick={handleSearch} disabled={searchLoading || !searchQuery.trim()} id="search-btn">
          {searchLoading ? '...' : 'Cerca'}
        </button>
      </div>

      {searchResults.length === 0 && !searchLoading && (
        <div className="empty-state">
          <IconSearch />
          <h3>Cerca un Podcast</h3>
          <p>Cerca per nome o incolla direttamente un link RSS per esplorare gli episodi</p>
        </div>
      )}

      {searchResults.map((podcast, i) => (
        <div
          key={i}
          className="card podcast-card"
          onClick={() => podcast.feedUrl && onShowFeedDetail(podcast.feedUrl)}
          id={`search-result-${i}`}
        >
          <div className="podcast-cover">
            {podcast.imageUrl ? (
              <img src={podcast.imageUrl} alt={podcast.title} loading="lazy" />
            ) : '🎙️'}
          </div>
          <div className="podcast-info">
            <h3>{podcast.title}</h3>
            <p>{podcast.author}</p>
            <span className="podcast-meta">{podcast.genre || ''}</span>
          </div>
          <div className="folder-arrow"><IconChevronRight /></div>
        </div>
      ))}
    </div>
  );
}

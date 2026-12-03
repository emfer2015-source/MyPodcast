import React from 'react';
import { IconSearch, IconChevronRight } from './Icons.jsx';
import { RECOMMENDED_GROUPS } from './recommended.js';
import { secureUrl } from './feeds.js';

function PodcastCard({ podcast, onClick, id }) {
  const img = secureUrl(podcast.imageUrl);
  return (
    <div className="card podcast-card" onClick={onClick} id={id}>
      <div className="podcast-cover">
        {img ? <img src={img} alt={podcast.title} loading="lazy" /> : '🎙️'}
      </div>
      <div className="podcast-info">
        <h3>{podcast.title}</h3>
        <p>{podcast.author}</p>
        {podcast.genre && <span className="podcast-meta">{podcast.genre}</span>}
      </div>
      <div className="folder-arrow"><IconChevronRight /></div>
    </div>
  );
}

export default function SearchPage({
  folders,
  onAddEpisode,
  onShowFeedDetail,
  showToast,
  searchQuery,
  setSearchQuery,
  searchResults,
  setSearchResults,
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
        <>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 8px' }}>
            Cerca per nome, incolla un link RSS o una pagina RaiPlay Sound, oppure scegli un canale consigliato.
          </p>
          {RECOMMENDED_GROUPS.map(group => (
            <div key={group.title}>
              <h3 className="section-title">{group.title}</h3>
              {group.channels.map(ch => (
                <PodcastCard key={ch.url} podcast={ch} onClick={() => onShowFeedDetail(ch.url)} />
              ))}
            </div>
          ))}
        </>
      )}

      {searchResults.length > 0 && (
        <button
          className="action-btn"
          onClick={() => setSearchResults([])}
          style={{ marginBottom: 12 }}
          id="show-recommended"
        >
          ★ Canali consigliati
        </button>
      )}

      {searchResults.map((podcast, i) => (
        <PodcastCard
          key={podcast.feedUrl || i}
          podcast={podcast}
          id={`search-result-${i}`}
          onClick={() => podcast.feedUrl && onShowFeedDetail(podcast.feedUrl)}
        />
      ))}
    </div>
  );
}

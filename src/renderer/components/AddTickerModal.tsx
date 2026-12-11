import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/appStore';
import type { SearchResult } from '../../shared/types';
import { displaySymbol } from '../../shared/cryptoMap';
import { refreshQuotes } from '../services/marketService';
import { isAllView } from '../../shared/watchlistOps';

export function AddTickerModal() {
  const setPanel = useAppStore((s) => s.setPanel);
  const addTicker = useAppStore((s) => s.addTicker);
  const watchlists = useAppStore((s) => s.watchlists);
  const activeId = useAppStore((s) => s.activeWatchlistId);
  const setActive = useAppStore((s) => s.setActiveWatchlist);
  // In the All tab there's no single list: default to the first one.
  const [targetId, setTargetId] = useState(isAllView(activeId) ? watchlists[0]?.id ?? activeId : activeId);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    const t = setTimeout(() => {
      setLoading(true);
      void window.marketOverlay.search(query).then((r) => {
        setResults((r as SearchResult[]) || []);
        setLoading(false);
      }).catch(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const pick = (r: SearchResult) => {
    addTicker({
      symbol: r.symbol,
      displaySymbol: displaySymbol(r.symbol),
      name: r.name,
      type: r.type,
      exchange: r.exchange,
    }, targetId);
    // Show the list the ticker went into (the All tab already shows every list).
    if (targetId !== activeId && !isAllView(activeId)) setActive(targetId);
    setPanel('none');
    void refreshQuotes(true);
  };

  return (
    <div className="modal-backdrop" onClick={() => setPanel('none')}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h3>Add ticker</h3>
          <button type="button" className="icon-btn" onClick={() => setPanel('none')}>×</button>
        </div>
        <input
          autoFocus
          placeholder="Search AAPL, BTC, ASML.AS…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {(watchlists.length > 1 || isAllView(activeId)) && (
          <label className="setting row add-target">
            <span>Add to</span>
            <select aria-label="Target watchlist" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {watchlists.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
        )}
        {loading && <div className="hint">Searching…</div>}
        <div>
          {results.map((r) => (
            <div key={r.symbol} className="search-hit" onClick={() => pick(r)}>
              <span><strong>{r.symbol}</strong> · {r.name}</span>
              <span className="badge">{r.type}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { useAppStore } from '../store/appStore';

/** Settings → Updates: automatic check toggle, manual check, install. */
export function UpdateSettings() {
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  const status = useAppStore((s) => s.updateStatus);
  const setStatus = useAppStore((s) => s.setUpdateStatus);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    try {
      setStatus(await window.marketOverlay.checkForUpdates());
    } catch (e) {
      setStatus({ state: 'error', message: String(e) });
    } finally {
      setBusy(false);
    }
  };

  let text = '';
  if (status) {
    switch (status.state) {
      case 'checking': text = 'Checking GitHub for a new version…'; break;
      case 'none': text = status.message ?? 'You have the latest version.'; break;
      case 'unsupported': text = status.message ?? 'Updates only work in the installed (Setup) version.'; break;
      case 'available': text = `Version ${status.version} found, downloading…`; break;
      case 'downloading': text = `Downloading ${status.version}… ${Math.round(status.percent ?? 0)}%`; break;
      case 'ready': text = `Version ${status.version} is ready.`; break;
      case 'error': text = `Update check failed: ${status.message}`; break;
      default: text = '';
    }
  }

  return (
    <>
      <h4 style={{ margin: '12px 0 6px', fontSize: 12 }}>Updates</h4>
      <label className="setting row">
        <span>Check for updates at start-up</span>
        <input type="checkbox" checked={settings.autoUpdate} onChange={(e) => update({ autoUpdate: e.target.checked })} />
      </label>
      <div className="btn-row">
        <button type="button" className="btn" disabled={busy || status?.state === 'downloading'} onClick={() => void check()}>
          {busy ? 'Checking…' : 'Check now'}
        </button>
        {status?.state === 'ready' && (
          <button type="button" className="btn" onClick={() => void window.marketOverlay.installUpdate()}>
            Restart and install {status.version}
          </button>
        )}
      </div>
      {text && <p className={`hint ${status?.state === 'error' ? 'test-result fail' : ''}`} role="status">{text}</p>}
      <p className="hint">
        New versions come from GitHub releases. They download in the background and install when you restart (or
        quit) the app. The portable .exe can't update itself.
      </p>
    </>
  );
}

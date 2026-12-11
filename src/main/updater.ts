/**
 * Auto-update from GitHub releases (electron-updater). Needs, per release:
 * the Setup .exe, its .blockmap and latest.yml (the release workflow uploads
 * them). Only the installed (NSIS) build can update itself; the portable exe,
 * dev runs and .deb installs report "unsupported".
 */
import { app, Notification } from 'electron';
import type { UpdateStatus } from '../shared/ipc';

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

let updater: any = null;
let status: UpdateStatus = { state: 'idle' };
let onStatus: (s: UpdateStatus) => void = () => {};
let timer: ReturnType<typeof setInterval> | null = null;
let notifiedVersion = '';

export function getUpdateStatus(): UpdateStatus {
  return status;
}

function set(s: UpdateStatus) {
  status = s;
  onStatus(s);
}

/** Why this build can't self-update, or null when it can. */
export function updateUnsupportedReason(): string | null {
  if (!app.isPackaged) return 'Updates only work in the installed app (not in development).';
  if (process.platform === 'win32' && process.env.PORTABLE_EXECUTABLE_DIR) {
    return 'The portable version can’t update itself. Download the new version from GitHub, or use the Setup installer.';
  }
  // The release workflow only publishes Windows files (latest.yml).
  if (process.platform === 'linux') return 'Auto-update is only published for Windows. Download the new Linux build from GitHub.';
  if (process.platform === 'darwin') return 'Auto-update needs a signed macOS build.';
  return null;
}

async function getUpdater(): Promise<any> {
  if (updater) return updater;
  const mod: any = await import('electron-updater');
  updater = mod.autoUpdater ?? mod.default?.autoUpdater;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowPrerelease = false;
  updater.logger = console;
  updater.on('checking-for-update', () => set({ state: 'checking' }));
  updater.on('update-not-available', () => set({ state: 'none' }));
  updater.on('update-available', (info: any) => set({ state: 'available', version: String(info?.version ?? '') }));
  updater.on('download-progress', (p: any) => {
    const version = status.state === 'available' || status.state === 'downloading' ? status.version : '';
    set({ state: 'downloading', version, percent: Number(p?.percent ?? 0) });
  });
  updater.on('update-downloaded', (info: any) => {
    const version = String(info?.version ?? '');
    set({ state: 'ready', version });
    if (notifiedVersion !== version && Notification.isSupported()) {
      notifiedVersion = version;
      new Notification({
        title: `Market Overlay ${version} is ready`,
        body: 'It installs when you restart or quit the app. Tray → "Restart to update" does it now.',
      }).show();
    }
  });
  updater.on('error', (err: unknown) => set(classifyError(err)));
  return updater;
}

/**
 * A new GitHub release exists before the workflow has uploaded latest.yml
 * (~10 min). That is "no update yet", not an error: retry in 30 min.
 */
function classifyError(err: unknown): UpdateStatus {
  const message = err instanceof Error ? err.message : String(err);
  if (/latest\.yml|404|Cannot find .*\.yml|HttpError: 404/i.test(message)) {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void checkForUpdates(), 30 * 60 * 1000);
    return { state: 'none', message: 'The newest release is still being built; will check again in 30 min.' };
  }
  return { state: 'error', message };
}
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export async function checkForUpdates(): Promise<UpdateStatus> {
  const reason = updateUnsupportedReason();
  if (reason) {
    set({ state: 'unsupported', message: reason });
    return status;
  }
  if (status.state === 'ready' || status.state === 'downloading') return status;
  try {
    const u = await getUpdater();
    const res = await u.checkForUpdates();
    const latest = res?.updateInfo?.version;
    // Events fire as well; this covers the synchronous answer for the UI.
    if (latest && latest === app.getVersion() && status.state === 'checking') set({ state: 'none' });
  } catch (err) {
    set(classifyError(err));
  }
  return status;
}

export async function installUpdate(): Promise<void> {
  if (status.state !== 'ready' || !updater) return;
  (app as any).isQuitting = true;
  // isSilent=false (show installer progress), isForceRunAfter=true (restart app).
  updater.quitAndInstall(false, true);
}

/** Start-up check (after 15 s) and every 6 h, when enabled in settings. */
export function initAutoUpdate(enabled: () => boolean, statusListener: (s: UpdateStatus) => void): void {
  onStatus = statusListener;
  if (updateUnsupportedReason()) {
    status = { state: 'unsupported', message: updateUnsupportedReason()! };
    return;
  }
  const run = () => {
    if (enabled()) void checkForUpdates();
  };
  setTimeout(run, 15_000);
  if (timer) clearInterval(timer);
  timer = setInterval(run, CHECK_EVERY_MS);
}

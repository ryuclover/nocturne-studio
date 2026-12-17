import { useCallback, useEffect, useState } from 'react';
import { Cloud, Film, Kanban, Lock, LogOut, Moon, Scissors, Tv, Youtube } from 'lucide-react';
import { api } from './api';
import { ChannelsView } from './components/ChannelsView';
import { KanbanBoard } from './components/KanbanBoard';
import { MediaLibraryView } from './components/MediaLibraryView';
import { SystemDeployView } from './components/SystemDeployView';
import { TrackSlicerView } from './components/TrackSlicerView';
import { YoutubeImportView } from './components/YoutubeImportView';
import type {
  AppVersionInfo,
  Channel,
  JobInfo,
  MediaAsset,
  StylePreset,
  SystemStatus,
  Track,
  VideoCard,
} from './types';

type Tab = 'kanban' | 'slicer' | 'media' | 'import' | 'channels' | 'system';

export function App() {
  const [tab, setTab] = useState<Tab>('kanban');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [presets, setPresets] = useState<StylePreset[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [mediaList, setMediaList] = useState<MediaAsset[]>([]);
  const [videos, setVideos] = useState<VideoCard[]>([]);
  const [sysStatus, setSysStatus] = useState<SystemStatus | null>(null);
  const [latestJob, setLatestJob] = useState<JobInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [authChecked, setAuthChecked] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const refreshAll = useCallback(async () => {
    const [pRes, cRes, tRes, mRes, vRes, sRes] = await Promise.all([
      api.getPresets(),
      api.getChannels(),
      api.getTracks(),
      api.getMedia(),
      api.getVideos(),
      api.getSystemStatus(),
    ]);
    setPresets(pRes.presets);
    setChannels(cRes.channels);
    setTracks(tRes.tracks);
    setMediaList(mRes.media);
    setVideos(vRes.videos);
    setSysStatus(sRes);
  }, []);

  useEffect(() => {
    api
      .getAuthMe()
      .then((res) => {
        setAuthRequired(res.authRequired);
        setAuthenticated(res.authenticated);
        if (res.version) setVersionInfo(res.version);
      })
      .catch(() => {
        setAuthRequired(false);
        setAuthenticated(true);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    if (authRequired && !authenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void refreshAll().finally(() => setLoading(false));
  }, [authChecked, authRequired, authenticated, refreshAll]);

  // Listen to SSE job updates for live render/slice progress only after auth
  useEffect(() => {
    if (!authChecked || (authRequired && !authenticated)) return;
    const es = new EventSource('/api/jobs/events');
    es.addEventListener('job', (ev) => {
      try {
        const job = JSON.parse((ev as MessageEvent).data) as JobInfo;
        setLatestJob(job);
        if (job.type === 'render') {
          setVideos((prev) =>
            prev.map((v) =>
              v.id === job.target_id ? { ...v, renderProgress: job.progress } : v
            )
          );
        }
        if (job.status === 'completed' || job.status === 'failed') {
          void refreshAll();
        }
      } catch {
        // ignore parse errors
      }
    });
    return () => es.close();
  }, [authChecked, authRequired, authenticated, refreshAll]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setAuthError(null);
    try {
      await api.login(passwordInput);
      setPasswordInput('');
      setAuthenticated(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Senha incorreta.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthenticated(false);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center text-sm">
        Verificando sessão...
      </div>
    );
  }

  const versionLabel = versionInfo
    ? `v#${versionInfo.commitCount} • ${versionInfo.commit}`
    : sysStatus?.version
      ? `v#${sysStatus.version.commitCount} • ${sysStatus.version.commit}`
      : '';

  if (authRequired && !authenticated) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4 relative">
        <form
          onSubmit={handleLoginSubmit}
          className="w-full max-w-sm bg-zinc-900/70 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
              <Lock className="w-5 h-5 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Nocturne Studio</h1>
              <p className="text-xs text-zinc-400">Acesso Restrito</p>
            </div>
          </div>

          <label className="block space-y-1.5 text-xs">
            <span className="text-zinc-400">Senha do Painel</span>
            <input
              type="password"
              required
              autoFocus
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Digite sua senha..."
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-xl px-3 py-2.5 text-sm text-zinc-100 outline-none"
            />
          </label>

          {authError && (
            <div className="text-xs text-red-400 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            {loggingIn ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
        {versionLabel && (
          <span className="fixed bottom-3 right-4 text-[11px] font-mono text-zinc-500 bg-zinc-900/80 border border-zinc-800 px-2.5 py-1 rounded-full">
            {versionLabel}
          </span>
        )}
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof Kanban }> = [
    { id: 'kanban', label: 'Kanban de Postagem', icon: Kanban },
    { id: 'slicer', label: 'Fatiador & Músicas', icon: Scissors },
    { id: 'media', label: 'Mídias & Loops', icon: Film },
    { id: 'import', label: 'Importar YouTube', icon: Youtube },
    { id: 'channels', label: 'Canais & Presets', icon: Tv },
    { id: 'system', label: 'Nuvem & Sistema', icon: Cloud },
  ];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800 bg-zinc-950 p-4 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
              <Moon className="w-5 h-5 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">Nocturne Studio</h1>
              <p className="text-[11px] text-zinc-500">Estação Dark Music</p>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap transition ${
                    active
                      ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950/50'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer quick stats */}
        <div className="hidden lg:block pt-4 border-t border-zinc-900 text-[11px] text-zinc-500 space-y-2 px-2">
          <div className="space-y-1">
            <div className="flex justify-between">
              <span>Canais:</span>
              <span className="text-zinc-300">{channels.length}</span>
            </div>
            <div className="flex justify-between">
              <span>Faixas no Banco:</span>
              <span className="text-zinc-300">{tracks.length}</span>
            </div>
            <div className="flex justify-between">
              <span>Vídeos no Kanban:</span>
              <span className="text-zinc-300">{videos.length}</span>
            </div>
          </div>
          {authRequired && (
            <button
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs transition"
            >
              <LogOut className="w-3.5 h-3.5" /> Sair
            </button>
          )}
          {versionLabel && (
            <div className="pt-1 flex justify-between items-center text-[10px] font-mono text-zinc-500">
              <span>Versão:</span>
              <span className="text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-md">
                {versionLabel}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 lg:p-6 overflow-y-auto flex flex-col">
        {loading ? (
          <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
            Carregando Nocturne Studio...
          </div>
        ) : (
          <>
            {tab === 'kanban' && (
              <KanbanBoard
                channels={channels}
                selectedChannelId={selectedChannelId}
                onSelectChannel={setSelectedChannelId}
                videos={videos}
                mediaList={mediaList}
                onRefresh={refreshAll}
              />
            )}
            {tab === 'slicer' && (
              <TrackSlicerView
                channels={channels}
                selectedChannelId={selectedChannelId}
                tracks={tracks}
                latestJob={latestJob}
                onRefresh={refreshAll}
              />
            )}
            {tab === 'media' && (
              <MediaLibraryView
                channels={channels}
                selectedChannelId={selectedChannelId}
                mediaList={mediaList}
                onRefresh={refreshAll}
              />
            )}
            {tab === 'import' && (
              <YoutubeImportView
                channels={channels}
                selectedChannelId={selectedChannelId}
                latestJob={latestJob}
                onRefresh={refreshAll}
                onNavigateTab={setTab}
              />
            )}
            {tab === 'channels' && (
              <ChannelsView channels={channels} presets={presets} onRefresh={refreshAll} />
            )}
            {tab === 'system' && (
              <SystemDeployView status={sysStatus} onRefresh={refreshAll} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
export default App;

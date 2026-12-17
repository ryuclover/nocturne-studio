import { useEffect, useState } from 'react';
import { Film, Image, Layers, Trash2, Upload, Volume2 } from 'lucide-react';
import { api } from '../api';
import { fileUrl, formatDuration, type Channel, type MediaAsset, type MediaKind } from '../types';

interface Props {
  channels: Channel[];
  selectedChannelId: string;
  mediaList: MediaAsset[];
  onRefresh: () => Promise<void>;
}

const TABS: Array<{ kind: MediaKind; label: string; accept: string; icon: typeof Image }> = [
  { kind: 'image', label: 'Imagens / Capas', accept: 'image/*', icon: Image },
  { kind: 'video_loop', label: 'Loops de Vídeo', accept: 'video/*', icon: Film },
  { kind: 'overlay', label: 'Overlays (Chuva/Poeira)', accept: 'video/*,image/*', icon: Layers },
  { kind: 'ambient', label: 'Sons Ambiente', accept: 'audio/*', icon: Volume2 },
];

export function MediaLibraryView({ channels, selectedChannelId, mediaList, onRefresh }: Props) {
  const [kind, setKind] = useState<MediaKind>('image');
  const [channelId, setChannelId] = useState(
    selectedChannelId !== 'all' ? selectedChannelId : channels[0]?.id || ''
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (selectedChannelId !== 'all') setChannelId(selectedChannelId);
  }, [selectedChannelId]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !channelId) return;
    setBusy(true);
    try {
      await api.uploadMedia(channelId, kind, files);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteMedia(id);
    await onRefresh();
  };

  const filtered = mediaList.filter(
    (m) => m.kind === kind && (selectedChannelId === 'all' || m.channelId === selectedChannelId)
  );
  const channelMap = new Map(channels.map((c) => [c.id, c]));
  const currentTab = TABS.find((t) => t.kind === kind)!;

  return (
    <div className="space-y-5">
      {/* Tabs & Upload Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = kind === t.kind;
            return (
              <button
                key={t.kind}
                onClick={() => setKind(t.kind)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition ${
                  active ? 'bg-indigo-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100"
          >
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer">
            <Upload className="w-4 h-4" />
            {busy ? 'Enviando...' : `Enviar ${currentTab.label}`}
            <input
              type="file"
              multiple
              accept={currentTab.accept}
              className="hidden"
              onChange={(e) => handleUpload(e.target.files)}
            />
          </label>
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="border border-dashed border-zinc-800 rounded-2xl p-12 text-center text-sm text-zinc-500">
          Nenhum item em "{currentTab.label}". Envie suas imagens, loops ou overlays para usar nos vídeos!
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((m) => {
            const ch = channelMap.get(m.channelId);
            return (
              <div key={m.id} className="bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-video bg-zinc-900 flex items-center justify-center overflow-hidden">
                  {m.kind === 'image' ? (
                    <img src={fileUrl(m.filePath)} alt={m.name} className="w-full h-full object-cover" />
                  ) : m.kind === 'ambient' ? (
                    <div className="p-4 w-full">
                      <Volume2 className="w-8 h-8 text-indigo-400 mx-auto mb-3" />
                      <audio controls src={fileUrl(m.filePath)} className="w-full h-8" />
                    </div>
                  ) : (
                    <video src={fileUrl(m.filePath)} controls muted loop className="w-full h-full object-cover" />
                  )}
                </div>

                <div className="p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-100 truncate">{m.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      {ch?.name} {m.width > 0 ? `• ${m.width}x${m.height}` : ''}{' '}
                      {m.durationSec > 0 ? `• ${formatDuration(m.durationSec)}` : ''}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDelete(m.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/40 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

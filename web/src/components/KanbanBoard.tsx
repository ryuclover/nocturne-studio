import { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  Music,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import {
  fileUrl,
  formatBytes,
  formatDuration,
  type Channel,
  type MediaAsset,
  type VideoCard,
  type VideoStatus,
} from '../types';
import { VideoReviewModal } from './VideoReviewModal';

interface Props {
  channels: Channel[];
  selectedChannelId: string;
  onSelectChannel: (id: string) => void;
  videos: VideoCard[];
  mediaList: MediaAsset[];
  onRefresh: () => Promise<void>;
}

const COLUMNS: Array<{ id: VideoStatus; title: string; accent: string }> = [
  { id: 'queue', title: 'Fila', accent: 'border-zinc-700' },
  { id: 'rendering', title: 'Renderizando', accent: 'border-indigo-500/60' },
  { id: 'review', title: 'Revisão', accent: 'border-amber-500/60' },
  { id: 'ready', title: 'Pronto p/ Postar', accent: 'border-emerald-500/60' },
  { id: 'published', title: 'Publicado', accent: 'border-zinc-600' },
];

export function KanbanBoard({
  channels,
  selectedChannelId,
  onSelectChannel,
  videos,
  mediaList,
  onRefresh,
}: Props) {
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newChannelId, setNewChannelId] = useState(
    selectedChannelId !== 'all' ? selectedChannelId : channels[0]?.id || ''
  );
  const [newDurationMin, setNewDurationMin] = useState(90);
  const [newMediaId, setNewMediaId] = useState('');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const channelMap = new Map(channels.map((c) => [c.id, c]));
  const filteredVideos =
    selectedChannelId === 'all' ? videos : videos.filter((v) => v.channelId === selectedChannelId);
  const activeVideo = videos.find((v) => v.id === activeVideoId) || null;

  const openNewModal = () => {
    const targetChanId = selectedChannelId !== 'all' ? selectedChannelId : channels[0]?.id || '';
    const ch = channelMap.get(targetChanId);
    setNewChannelId(targetChanId);
    setNewDurationMin(ch?.targetDurationMin ?? 90);
    const firstMedia = mediaList.find(
      (m) => m.channelId === targetChanId && (m.kind === 'image' || m.kind === 'video_loop')
    );
    setNewMediaId(firstMedia?.id ?? '');
    setErrorMsg(null);
    setShowNewModal(true);
  };

  const handleCreateCard = async () => {
    if (!newChannelId) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await api.createVideo({
        channelId: newChannelId,
        targetDurationSec: newDurationMin * 60,
        mediaAssetId: newMediaId || null,
        autoPickTracks: true,
        autoGenerateSeo: true,
      });
      await onRefresh();
      setShowNewModal(false);
      setActiveVideoId(res.video.id);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Erro ao criar card.');
    } finally {
      setCreating(false);
    }
  };

  const movePostingPosition = async (card: VideoCard, dir: -1 | 1) => {
    const sameChannelCol = filteredVideos
      .filter((v) => v.channelId === card.channelId && v.status === card.status)
      .sort((a, b) => a.position - b.position);
    const idx = sameChannelCol.findIndex((v) => v.id === card.id);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= sameChannelCol.length) return;

    const swapped = [...sameChannelCol];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];
    const items = swapped.map((v, i) => ({ id: v.id, position: i + 1 }));
    await api.reorderVideos(items);
    await onRefresh();
  };

  const quickChangeStatus = async (card: VideoCard, nextStatus: VideoStatus) => {
    await api.updateVideo(card.id, { status: nextStatus, cleanMp4: nextStatus === 'published' });
    await onRefresh();
  };

  const quickRender = async (card: VideoCard) => {
    try {
      await api.renderVideo(card.id);
      await onRefresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erro ao renderizar');
    }
  };

  const modalVisualOptions = mediaList.filter(
    (m) => m.channelId === newChannelId && (m.kind === 'image' || m.kind === 'video_loop')
  );

  return (
    <div className="flex flex-col h-full">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onSelectChannel('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
              selectedChannelId === 'all'
                ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
            }`}
          >
            Todos os Canais ({videos.length})
          </button>
          {channels.map((ch) => {
            const count = videos.filter((v) => v.channelId === ch.id).length;
            const active = selectedChannelId === ch.id;
            return (
              <button
                key={ch.id}
                onClick={() => onSelectChannel(ch.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                  active
                    ? 'bg-zinc-800 text-white border-zinc-600'
                    : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ch.color }} />
                {ch.name}
                <span className="text-zinc-500">{count}</span>
              </button>
            );
          })}
        </div>

        <button
          onClick={openNewModal}
          disabled={channels.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-950/50 transition"
        >
          <Plus className="w-4 h-4" /> Novo Vídeo (Auto-Mix)
        </button>
      </div>

      {/* Kanban Columns */}
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4 flex-1 min-h-0 overflow-x-auto pb-2">
        {COLUMNS.map((col) => {
          const colCards = filteredVideos
            .filter((v) => v.status === col.id)
            .sort((a, b) => a.position - b.position);

          return (
            <div
              key={col.id}
              className={`flex flex-col bg-zinc-900/50 border border-zinc-800/90 border-t-2 ${col.accent} rounded-2xl p-3 min-h-[420px]`}
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">{col.title}</h3>
                <span className="px-2 py-0.5 text-[11px] rounded-full bg-zinc-800 text-zinc-400">
                  {colCards.length}
                </span>
              </div>

              <div className="space-y-3 overflow-y-auto flex-1 pr-0.5">
                {colCards.length === 0 && (
                  <div className="border border-dashed border-zinc-800 rounded-xl p-5 text-center text-xs text-zinc-600">
                    Nenhum card
                  </div>
                )}

                {colCards.map((card, idx) => {
                  const ch = channelMap.get(card.channelId);
                  const colIndex = COLUMNS.findIndex((c) => c.id === card.status);
                  const prevCol = colIndex > 0 ? COLUMNS[colIndex - 1] : null;
                  const nextCol = colIndex < COLUMNS.length - 1 ? COLUMNS[colIndex + 1] : null;

                  return (
                    <div
                      key={card.id}
                      onClick={() => setActiveVideoId(card.id)}
                      className="group bg-zinc-950 border border-zinc-800 hover:border-zinc-600 rounded-xl overflow-hidden cursor-pointer transition shadow-sm"
                    >
                      {/* Cover preview */}
                      <div className="relative aspect-video bg-zinc-900 flex items-center justify-center overflow-hidden">
                        {card.thumbnailPath ? (
                          <img
                            src={fileUrl(card.thumbnailPath)}
                            alt={card.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                        ) : card.mediaAsset?.kind === 'image' ? (
                          <img
                            src={fileUrl(card.mediaAsset.filePath)}
                            alt={card.mediaAsset.name}
                            className="w-full h-full object-cover opacity-75"
                          />
                        ) : (
                          <Film className="w-7 h-7 text-zinc-700" />
                        )}

                        <div className="absolute top-2 left-2 flex items-center gap-1.5">
                          <span
                            className="px-2 py-0.5 rounded-md text-[10px] font-semibold text-white shadow"
                            style={{ backgroundColor: ch?.color || '#6366f1' }}
                          >
                            #{card.position} {ch?.name || ''}
                          </span>
                        </div>

                        {card.mp4Cleaned && (
                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-700 text-[10px] text-emerald-300">
                            MP4 limpo ✓
                          </span>
                        )}

                        {card.status === 'rendering' && (
                          <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center p-3">
                            <Loader2 className="w-5 h-5 text-indigo-400 animate-spin mb-1.5" />
                            <span className="text-xs font-semibold text-white">{card.renderProgress}%</span>
                            <div className="w-full bg-zinc-800 h-1.5 rounded-full mt-1.5 overflow-hidden">
                              <div
                                className="bg-indigo-500 h-full transition-all"
                                style={{ width: `${card.renderProgress}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Card details */}
                      <div className="p-3 space-y-2">
                        <h4 className="text-xs font-semibold text-zinc-100 line-clamp-2 leading-snug">
                          {card.title}
                        </h4>

                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDuration(card.actualDurationSec || card.targetDurationSec)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Music className="w-3 h-3" />
                            {card.tracks.length} faixas
                          </span>
                          {card.outputSizeBytes > 0 && (
                            <span>{formatBytes(card.outputSizeBytes)}</span>
                          )}
                        </div>

                        {card.errorMessage && (
                          <p className="text-[11px] text-red-400 line-clamp-1">{card.errorMessage}</p>
                        )}

                        {/* Quick controls */}
                        <div
                          className="flex items-center justify-between pt-2 border-t border-zinc-900"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1">
                            <button
                              title="Subir na ordem de postagem"
                              onClick={() => movePostingPosition(card, -1)}
                              disabled={idx === 0}
                              className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-white disabled:opacity-25"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              title="Descer na ordem de postagem"
                              onClick={() => movePostingPosition(card, 1)}
                              disabled={idx === colCards.length - 1}
                              className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-white disabled:opacity-25"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            {card.status === 'queue' && (
                              <button
                                title="Renderizar agora"
                                onClick={() => quickRender(card)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-[11px] font-medium transition"
                              >
                                <Play className="w-3 h-3" /> Render
                              </button>
                            )}
                            {prevCol && card.status !== 'rendering' && (
                              <button
                                title={`Voltar para ${prevCol.title}`}
                                onClick={() => quickChangeStatus(card, prevCol.id)}
                                className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-white"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {nextCol && card.status !== 'rendering' && (
                              <button
                                title={`Mover para ${nextCol.title}`}
                                onClick={() => quickChangeStatus(card, nextCol.id)}
                                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400"
                              >
                                {nextCol.id === 'published' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <ArrowRight className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create New Video Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              <h3 className="text-base font-semibold text-white">Novo Vídeo na Fila</h3>
            </div>
            <p className="text-xs text-zinc-400">
              O montador seleciona faixas menos usadas do canal, calcula capítulos e cria o SEO automático para revisão.
            </p>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-zinc-400">Canal de Destino</span>
                <select
                  value={newChannelId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setNewChannelId(id);
                    const ch = channelMap.get(id);
                    if (ch) setNewDurationMin(ch.targetDurationMin);
                    const fm = mediaList.find(
                      (m) => m.channelId === id && (m.kind === 'image' || m.kind === 'video_loop')
                    );
                    setNewMediaId(fm?.id ?? '');
                  }}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-100"
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.handle || ch.presetId})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-400">Duração Alvo (minutos)</span>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={newDurationMin}
                  onChange={(e) => setNewDurationMin(Number(e.target.value) || 60)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-400">Imagem ou Loop Base (opcional)</span>
                <select
                  value={newMediaId}
                  onChange={(e) => setNewMediaId(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-100"
                >
                  <option value="">Escolher depois</option>
                  {modalVisualOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.kind === 'video_loop' ? 'Loop' : 'Img'}] {m.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowNewModal(false)}
                className="px-3 py-2 rounded-lg text-xs text-zinc-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreateCard}
                disabled={creating}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                {creating ? 'Gerando...' : 'Criar & Abrir Card'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review / Edit Modal */}
      {activeVideo && (
        <VideoReviewModal
          video={activeVideo}
          channel={channelMap.get(activeVideo.channelId)}
          mediaList={mediaList}
          onClose={() => setActiveVideoId(null)}
          onUpdated={onRefresh}
        />
      )}
    </div>
  );
}

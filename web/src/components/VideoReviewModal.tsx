import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Music,
  Play,
  RefreshCw,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  fileUrl,
  formatBytes,
  formatDuration,
  type AudioFxPreset,
  type AudioSettingsConfig,
  type Channel,
  type ColorGrade,
  type MediaAsset,
  type ProceduralAmbient,
  type VideoCard,
  type VideoStatus,
  type VisualEffectsConfig,
} from '../types';

interface Props {
  video: VideoCard;
  channel?: Channel;
  mediaList: MediaAsset[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const STATUS_LABELS: Record<VideoStatus, string> = {
  queue: 'Fila',
  rendering: 'Renderizando',
  review: 'Revisão',
  ready: 'Pronto p/ Postar',
  published: 'Publicado',
};

export function VideoReviewModal({ video, channel, mediaList, onClose, onUpdated }: Props) {
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [tags, setTags] = useState(video.tags);
  const [chaptersText, setChaptersText] = useState(video.chaptersText);
  const [aiDisclosed, setAiDisclosed] = useState(video.aiDisclosed);
  const [scheduledFor, setScheduledFor] = useState(video.scheduledFor ?? '');
  const [youtubeUrl, setYoutubeUrl] = useState(video.youtubeUrl ?? '');
  const [status, setStatus] = useState<VideoStatus>(video.status);
  const [mediaAssetId, setMediaAssetId] = useState(video.mediaAssetId ?? '');
  const [overlayAssetId, setOverlayAssetId] = useState(video.overlayAssetId ?? '');
  const [ambientAssetId, setAmbientAssetId] = useState(video.ambientAssetId ?? '');
  const [effects, setEffects] = useState<VisualEffectsConfig>(video.effects);
  const [audioSettings, setAudioSettings] = useState<AudioSettingsConfig>(video.audioSettings);
  const [trackIds, setTrackIds] = useState<string[]>(video.tracks.map((t) => t.trackId));
  const [tracksData, setTracksData] = useState(video.tracks);

  const [activeTab, setActiveTab] = useState<'seo' | 'tracks' | 'fx'>('seo');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setTitle(video.title);
    setDescription(video.description);
    setTags(video.tags);
    setChaptersText(video.chaptersText);
    setAiDisclosed(video.aiDisclosed);
    setScheduledFor(video.scheduledFor ?? '');
    setYoutubeUrl(video.youtubeUrl ?? '');
    setStatus(video.status);
    setMediaAssetId(video.mediaAssetId ?? '');
    setOverlayAssetId(video.overlayAssetId ?? '');
    setAmbientAssetId(video.ambientAssetId ?? '');
    setEffects(video.effects);
    setAudioSettings(video.audioSettings);
    setTrackIds(video.tracks.map((t) => t.trackId));
    setTracksData(video.tracks);
  }, [video]);

  const channelMedia = mediaList.filter((m) => m.channelId === video.channelId);
  const visualOptions = channelMedia.filter((m) => m.kind === 'image' || m.kind === 'video_loop');
  const overlayOptions = channelMedia.filter((m) => m.kind === 'overlay');
  const ambientOptions = channelMedia.filter((m) => m.kind === 'ambient');

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleSave = async (overrideStatus?: VideoStatus, cleanMp4?: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.updateVideo(video.id, {
        title,
        description,
        tags,
        chaptersText,
        aiDisclosed,
        scheduledFor: scheduledFor || null,
        youtubeUrl: youtubeUrl || null,
        status: overrideStatus ?? status,
        mediaAssetId: mediaAssetId || null,
        overlayAssetId: overlayAssetId || null,
        ambientAssetId: ambientAssetId || null,
        effects,
        audioSettings,
        trackIds,
        cleanMp4,
      });
      await onUpdated();
      if (res.freedBytes > 0) {
        setMsg(`Salvo! MP4 removido para liberar ${formatBytes(res.freedBytes)}.`);
      } else {
        setMsg('Alterações salvas.');
      }
      if (overrideStatus) setStatus(overrideStatus);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao salvar.');
    } finally {
      setBusy(false);
    }
  };

  const handleRender = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.updateVideo(video.id, {
        title,
        description,
        tags,
        chaptersText,
        aiDisclosed,
        scheduledFor: scheduledFor || null,
        mediaAssetId: mediaAssetId || null,
        overlayAssetId: overlayAssetId || null,
        ambientAssetId: ambientAssetId || null,
        effects,
        audioSettings,
        trackIds,
      });
      await api.renderVideo(video.id);
      await onUpdated();
      setMsg('Render iniciado na fila FFmpeg!');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao iniciar render.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoMix = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.autoMixVideo(video.id);
      setTrackIds(res.video.tracks.map((t) => t.trackId));
      setTracksData(res.video.tracks);
      setChaptersText(res.video.chaptersText);
      await onUpdated();
      setMsg('Mix resortido com faixas menos usadas!');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao resortear.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSeo = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.generateSeo(video.id);
      setTitle(res.video.title);
      setDescription(res.video.description);
      setTags(res.video.tags);
      setChaptersText(res.video.chaptersText);
      await onUpdated();
      setMsg('SEO regenerado!');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao gerar SEO.');
    } finally {
      setBusy(false);
    }
  };

  const moveTrack = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= trackIds.length) return;
    const copyIds = [...trackIds];
    const copyData = [...tracksData];
    [copyIds[idx], copyIds[nextIdx]] = [copyIds[nextIdx], copyIds[idx]];
    [copyData[idx], copyData[nextIdx]] = [copyData[nextIdx], copyData[idx]];
    setTrackIds(copyIds);
    setTracksData(copyData);
  };

  const removeTrack = (idx: number) => {
    setTrackIds((prev) => prev.filter((_, i) => i !== idx));
    setTracksData((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleDelete = async () => {
    if (!confirm('Remover este card e seus arquivos renderizados?')) return;
    setBusy(true);
    try {
      await api.deleteVideo(video.id);
      await onUpdated();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const metadataUrl = video.outputVideoPath
    ? fileUrl(video.outputVideoPath.replace(/final\.mp4$/, 'metadata.txt'), true)
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-900/60">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="px-2.5 py-1 rounded-full text-xs font-semibold text-white shrink-0"
              style={{ backgroundColor: channel?.color || '#6366f1' }}
            >
              {channel?.name || 'Canal'} • #{video.position}
            </span>
            <h2 className="text-base font-semibold text-zinc-100 truncate">{title || video.title}</h2>
            <span className="px-2 py-0.5 text-xs rounded bg-zinc-800 text-zinc-300 shrink-0">
              {STATUS_LABELS[status]}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-5">
          {/* Left column: Preview & Downloads */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl overflow-hidden border border-zinc-800 bg-black aspect-video flex items-center justify-center">
              {video.outputVideoPath ? (
                <video
                  key={video.outputVideoPath}
                  src={fileUrl(video.outputVideoPath)}
                  poster={video.thumbnailPath ? fileUrl(video.thumbnailPath) : undefined}
                  controls
                  className="w-full h-full object-contain"
                />
              ) : video.thumbnailPath ? (
                <img src={fileUrl(video.thumbnailPath)} alt={video.title} className="w-full h-full object-cover" />
              ) : video.mediaAsset?.kind === 'image' ? (
                <img
                  src={fileUrl(video.mediaAsset.filePath)}
                  alt={video.mediaAsset.name}
                  className="w-full h-full object-cover opacity-80"
                />
              ) : (
                <div className="text-center p-6 text-zinc-500 text-sm">
                  <Film className="w-10 h-10 mx-auto mb-2 opacity-50" />
                  {video.mp4Cleaned
                    ? 'MP4 já publicado e limpo do disco (economia de espaço).'
                    : 'Ainda não renderizado. Clique em "Renderizar" para gerar o preview.'}
                </div>
              )}
            </div>

            {/* Stats & Download Bar */}
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3.5 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 text-zinc-400">
                <div>
                  <span className="block text-zinc-500">Duração</span>
                  <span className="text-zinc-100 font-medium">
                    {formatDuration(video.actualDurationSec || video.targetDurationSec)}
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-500">Faixas</span>
                  <span className="text-zinc-100 font-medium">{tracksData.length} faixas</span>
                </div>
                <div>
                  <span className="block text-zinc-500">Tamanho MP4</span>
                  <span className="text-zinc-100 font-medium">
                    {video.mp4Cleaned ? 'Limpo ✓' : formatBytes(video.outputSizeBytes)}
                  </span>
                </div>
              </div>

              {(video.outputVideoPath || video.thumbnailPath) && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-800">
                  {video.outputVideoPath && (
                    <a
                      href={fileUrl(video.outputVideoPath, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
                    >
                      <Download className="w-3.5 h-3.5" /> Baixar MP4
                    </a>
                  )}
                  {video.thumbnailPath && (
                    <a
                      href={fileUrl(video.thumbnailPath, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                    >
                      <Download className="w-3.5 h-3.5" /> Thumbnail
                    </a>
                  )}
                  {metadataUrl && (
                    <a
                      href={metadataUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                    >
                      <Download className="w-3.5 h-3.5" /> metadata.txt
                    </a>
                  )}
                </div>
              )}

              {video.errorMessage && (
                <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-800 text-red-200">
                  {video.errorMessage}
                </div>
              )}
            </div>

            {/* Schedule & Status */}
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3.5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-zinc-400 block">Status no Kanban</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as VideoStatus)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100"
                  >
                    <option value="queue">Fila</option>
                    <option value="review">Revisão</option>
                    <option value="ready">Pronto p/ Postar</option>
                    <option value="published">Publicado</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400 block">Agendar para</span>
                  <input
                    type="date"
                    value={scheduledFor.slice(0, 10)}
                    onChange={(e) => setScheduledFor(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100"
                  />
                </label>
              </div>
              <label className="space-y-1 block">
                <span className="text-zinc-400 block">Link no YouTube (opcional)</span>
                <input
                  type="url"
                  placeholder="https://youtube.com/watch?v=..."
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100"
                />
              </label>
            </div>
          </div>

          {/* Right column: Tabs for SEO, Tracklist, Visual/Audio FX */}
          <div className="lg:col-span-7 flex flex-col">
            <div className="flex items-center gap-2 border-b border-zinc-800 pb-3 mb-4">
              <button
                onClick={() => setActiveTab('seo')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'seo' ? 'bg-indigo-600 text-white' : 'bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                SEO, Título & Capítulos
              </button>
              <button
                onClick={() => setActiveTab('tracks')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'tracks' ? 'bg-indigo-600 text-white' : 'bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                Tracklist ({tracksData.length})
              </button>
              <button
                onClick={() => setActiveTab('fx')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'fx' ? 'bg-indigo-600 text-white' : 'bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                Visual & Áudio FX
              </button>
            </div>

            {activeTab === 'seo' && (
              <div className="space-y-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiDisclosed}
                      onChange={(e) => setAiDisclosed(e.target.checked)}
                      className="rounded border-zinc-700 bg-zinc-900 accent-indigo-500"
                    />
                    Marcar aviso de Conteúdo Sintético / IA no YouTube Studio
                  </label>
                  <button
                    onClick={handleGenerateSeo}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> Regenerar SEO
                  </button>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-zinc-400">Título do Vídeo</span>
                    <button onClick={() => copyText('title', title)} className="text-indigo-400 hover:underline flex items-center gap-1">
                      {copiedKey === 'title' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copiar
                    </button>
                  </div>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-zinc-400">Descrição</span>
                    <button onClick={() => copyText('desc', description)} className="text-indigo-400 hover:underline flex items-center gap-1">
                      {copiedKey === 'desc' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copiar
                    </button>
                  </div>
                  <textarea
                    rows={6}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-200 font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-zinc-400">Capítulos / Timestamps</span>
                      <button onClick={() => copyText('chap', chaptersText)} className="text-indigo-400 hover:underline flex items-center gap-1">
                        {copiedKey === 'chap' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copiar
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      value={chaptersText}
                      onChange={(e) => setChaptersText(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-200 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-zinc-400">Tags (separadas por vírgula)</span>
                      <button onClick={() => copyText('tags', tags)} className="text-indigo-400 hover:underline flex items-center gap-1">
                        {copiedKey === 'tags' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copiar
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      value={tags}
                      onChange={(e) => setTags(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-200 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'tracks' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">
                    Reordene ou remova faixas. Se mudar, salve e clique em Re-renderizar.
                  </span>
                  <button
                    onClick={handleAutoMix}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-indigo-400" /> Resortear Mix (Anti-Repetição)
                  </button>
                </div>

                <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 max-h-80 overflow-y-auto bg-zinc-900/40">
                  {tracksData.length === 0 ? (
                    <div className="p-6 text-center text-zinc-500">
                      Nenhuma faixa vinculada. Envie ou fatie músicas para este canal e clique em "Resortear Mix".
                    </div>
                  ) : (
                    tracksData.map((t, idx) => (
                      <div key={`${t.trackId}-${idx}`} className="flex items-center justify-between px-3 py-2 gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-zinc-500 w-5 text-right">{idx + 1}.</span>
                          <Music className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="text-zinc-100 truncate">{t.title}</span>
                          <span className="text-zinc-500 shrink-0">({formatDuration(t.durationSec)})</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => moveTrack(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => moveTrack(idx, 1)}
                            disabled={idx === tracksData.length - 1}
                            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => removeTrack(idx)}
                            className="p-1 rounded hover:bg-red-950 text-zinc-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'fx' && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Imagem / Loop Base</span>
                    <select
                      value={mediaAssetId}
                      onChange={(e) => setMediaAssetId(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
                    >
                      <option value="">-- Selecione uma mídia --</option>
                      {visualOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          [{m.kind === 'video_loop' ? 'Loop' : 'Img'}] {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Overlay (Chuva/Poeira)</span>
                    <select
                      value={overlayAssetId}
                      onChange={(e) => setOverlayAssetId(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
                    >
                      <option value="">Nenhum overlay</option>
                      {overlayOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Grade de Cor</span>
                    <select
                      value={effects.colorGrade}
                      onChange={(e) => setEffects({ ...effects, colorGrade: e.target.value as ColorGrade })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
                    >
                      <option value="none">Original</option>
                      <option value="blue_hour">Blue Hour (Frio Noturno)</option>
                      <option value="noir_90s">Noir 90s (Contraste Sombrio)</option>
                      <option value="ps2_midnight">PS2 Midnight Neon</option>
                      <option value="dark_fantasy_ps2">Dark Fantasy PS2</option>
                      <option value="vintage_50s">Vintage 1950s Quente</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-zinc-900/50 p-3 rounded-xl border border-zinc-800">
                  {[
                    { key: 'slowZoom', label: 'Zoom Respirando Sutil' },
                    { key: 'vhsCrt', label: 'Scanlines VHS / CRT' },
                    { key: 'ps1Retro', label: 'Textura Low-Res PS1' },
                    { key: 'filmGrain', label: 'Film Grain (Grão)' },
                    { key: 'vignette', label: 'Vinheta Cinematográfica' },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(effects[item.key as keyof VisualEffectsConfig])}
                        onChange={(e) => setEffects({ ...effects, [item.key]: e.target.checked })}
                        className="accent-indigo-500"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-zinc-900/50 p-3 rounded-xl border border-zinc-800">
                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Ambiência Procedural</span>
                    <select
                      value={audioSettings.proceduralAmbient}
                      onChange={(e) =>
                        setAudioSettings({ ...audioSettings, proceduralAmbient: e.target.value as ProceduralAmbient })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100"
                    >
                      <option value="none">Nenhuma</option>
                      <option value="rain_soft">Chuva Suave</option>
                      <option value="vinyl_warm">Chiado de Vinil</option>
                      <option value="night_wind">Vento Noturno</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Som Ambiente (Arquivo)</span>
                    <select
                      value={ambientAssetId}
                      onChange={(e) => setAmbientAssetId(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100"
                    >
                      <option value="">Usar procedural</option>
                      {ambientOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Efeito no Áudio</span>
                    <select
                      value={audioSettings.audioFx}
                      onChange={(e) => setAudioSettings({ ...audioSettings, audioFx: e.target.value as AudioFxPreset })}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100"
                    >
                      <option value="none">Limpo (Original)</option>
                      <option value="lofi_warm">Lo-Fi Quente</option>
                      <option value="slowed_reverb">Slowed + Reverb</option>
                      <option value="vintage_50s">Vintage 1950s</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-zinc-400 block">Crossfade entre faixas: {audioSettings.crossfadeSec}s</span>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={1}
                      value={audioSettings.crossfadeSec}
                      onChange={(e) => setAudioSettings({ ...audioSettings, crossfadeSec: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-400 block">
                      Volume Ambiência: {Math.round(audioSettings.ambientVolume * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.5}
                      step={0.02}
                      value={audioSettings.ambientVolume}
                      onChange={(e) => setAudioSettings({ ...audioSettings, ambientVolume: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </label>
                </div>
              </div>
            )}

            {msg && (
              <div className="mt-4 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-indigo-300">
                {msg}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-zinc-800 bg-zinc-900/80">
          <button
            onClick={handleDelete}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-red-400 hover:bg-red-950/60 border border-transparent hover:border-red-900"
          >
            <Trash2 className="w-4 h-4" /> Excluir Card
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleSave()}
              disabled={busy}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
            >
              Salvar Edições
            </button>
            <button
              onClick={handleRender}
              disabled={busy || status === 'rendering'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {video.outputVideoPath ? 'Re-renderizar' : 'Renderizar FFmpeg'}
            </button>
            {status !== 'ready' && status !== 'published' && (
              <button
                onClick={() => handleSave('ready')}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar p/ Postar
              </button>
            )}
            {status !== 'published' && (
              <button
                onClick={() => handleSave('published', true)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white"
              >
                <Scissors className="w-3.5 h-3.5" /> Publicado & Limpar MP4
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

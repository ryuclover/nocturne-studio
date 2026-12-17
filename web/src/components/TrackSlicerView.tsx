import { useEffect, useState } from 'react';
import { Loader2, Music, Scissors, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import { fileUrl, formatDuration, type Channel, type JobInfo, type Track } from '../types';

interface Props {
  channels: Channel[];
  selectedChannelId: string;
  tracks: Track[];
  latestJob: JobInfo | null;
  onRefresh: () => Promise<void>;
}

export function TrackSlicerView({ channels, selectedChannelId, tracks, latestJob, onRefresh }: Props) {
  const defaultChan = selectedChannelId !== 'all' ? selectedChannelId : channels[0]?.id || '';
  const [channelId, setChannelId] = useState(defaultChan);
  const [packFile, setPackFile] = useState<File | null>(null);
  const [mode, setMode] = useState<'hybrid' | 'silence' | 'fixed'>('hybrid');
  const [noiseDb, setNoiseDb] = useState(-35);
  const [minSilenceSec, setMinSilenceSec] = useState(1.5);
  const [minTrackSec, setMinTrackSec] = useState(25);
  const [maxTrackSec, setMaxTrackSec] = useState(240);
  const [namePrefix, setNamePrefix] = useState('Noir Track');
  const [tags, setTags] = useState('');

  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (selectedChannelId !== 'all') setChannelId(selectedChannelId);
  }, [selectedChannelId]);

  useEffect(() => {
    if (latestJob && latestJob.id === activeJobId && (latestJob.status === 'completed' || latestJob.status === 'failed')) {
      void onRefresh();
    }
  }, [latestJob, activeJobId, onRefresh]);

  const handleSlice = async () => {
    if (!channelId || !packFile) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.slicePack({
        channelId,
        file: packFile,
        mode,
        noiseDb,
        minSilenceSec,
        minTrackSec,
        maxTrackSec,
        namePrefix,
        tags,
      });
      setActiveJobId(res.job.id);
      setPackFile(null);
      setMsg('Pack enviado! Fatiamento em andamento...');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao enviar pack.');
    } finally {
      setBusy(false);
    }
  };

  const handleDirectUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !channelId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.uploadTracks(channelId, files, tags);
      await onRefresh();
      setMsg(`${res.tracks.length} faixa(s) importada(s) no banco.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro no upload.');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameTrack = async (track: Track, newTitle: string) => {
    if (!newTitle.trim() || newTitle.trim() === track.title) return;
    await api.updateTrack(track.id, { title: newTitle.trim() });
    await onRefresh();
  };

  const handleDeleteTrack = async (id: string) => {
    await api.deleteTrack(id);
    await onRefresh();
  };

  const filteredTracks = selectedChannelId === 'all' ? tracks : tracks.filter((t) => t.channelId === selectedChannelId);
  const channelMap = new Map(channels.map((c) => [c.id, c]));
  const jobDisplay = latestJob && latestJob.id === activeJobId ? latestJob : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Auto Slicer Card */}
        <div className="lg:col-span-8 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Scissors className="w-5 h-5 text-indigo-400" />
              <div>
                <h3 className="text-sm font-semibold text-white">Fatiador Automático de Packs (1h–3h)</h3>
                <p className="text-xs text-zinc-400">
                  Suba um arquivo longo gerado por IA. O FFmpeg detecta silêncios/transições e corta em faixas reutilizáveis.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-zinc-400 block">Canal de Destino</span>
              <select
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
              >
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400 block">Modo de Corte</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'hybrid' | 'silence' | 'fixed')}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
              >
                <option value="hybrid">Híbrido (Silêncio + Teto máx.)</option>
                <option value="silence">Apenas por Silêncio</option>
                <option value="fixed">Intervalo Fixo</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400 block">Prefixo das Faixas</span>
              <input
                value={namePrefix}
                onChange={(e) => setNamePrefix(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-zinc-400 block">Sensib. Silêncio (dB)</span>
              <input
                type="number"
                value={noiseDb}
                onChange={(e) => setNoiseDb(Number(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400 block">Pausa Mín. (seg)</span>
              <input
                type="number"
                step="0.5"
                value={minSilenceSec}
                onChange={(e) => setMinSilenceSec(Number(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400 block">Duração Mín. (seg)</span>
              <input
                type="number"
                value={minTrackSec}
                onChange={(e) => setMinTrackSec(Number(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400 block">Duração Máx. (seg)</span>
              <input
                type="number"
                value={maxTrackSec}
                onChange={(e) => setMaxTrackSec(Number(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="flex-1 min-w-[220px] flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-zinc-700 hover:border-indigo-500 rounded-xl bg-zinc-950/60 cursor-pointer text-xs text-zinc-300">
              <Upload className="w-4 h-4 text-indigo-400" />
              {packFile ? packFile.name : 'Escolher pack longo (.mp3, .wav, .m4a)'}
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => setPackFile(e.target.files?.[0] ?? null)}
              />
            </label>

            <button
              onClick={handleSlice}
              disabled={busy || !packFile || !channelId}
              className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold transition"
            >
              Fatiar & Salvar no Banco
            </button>
          </div>

          {jobDisplay && (
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="inline-flex items-center gap-1.5">
                  {jobDisplay.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />}
                  {jobDisplay.message}
                </span>
                <span>{jobDisplay.progress}%</span>
              </div>
              <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                <div className="bg-indigo-500 h-full transition-all" style={{ width: `${jobDisplay.progress}%` }} />
              </div>
            </div>
          )}

          {msg && <p className="text-xs text-indigo-300">{msg}</p>}
        </div>

        {/* Direct Individual Upload Card */}
        <div className="lg:col-span-4 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Music className="w-5 h-5 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Upload de Faixas Soltas</h3>
            </div>
            <p className="text-xs text-zinc-400">
              Já baixou faixas individuais do Suno/Udio? Suba várias de uma vez direto para o banco deste canal.
            </p>
            <label className="block space-y-1 text-xs pt-2">
              <span className="text-zinc-400">Tags (opcional)</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="ex: dark jazz, chuva, 80bpm"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100"
              />
            </label>
          </div>

          <label className="flex flex-col items-center justify-center gap-2 p-6 border border-dashed border-zinc-700 hover:border-emerald-500 rounded-xl bg-zinc-950/60 cursor-pointer text-xs text-zinc-300 text-center">
            <Upload className="w-5 h-5 text-emerald-400" />
            <span>Selecionar múltiplos áudios</span>
            <input
              type="file"
              multiple
              accept="audio/*"
              className="hidden"
              onChange={(e) => handleDirectUpload(e.target.files)}
            />
          </label>
        </div>
      </div>

      {/* Tracks Database Table */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Mini Banco de Dados de Músicas ({filteredTracks.length} faixas)
          </h3>
          <span className="text-xs text-zinc-400">Clique no nome para editar • O Auto-Mix prioriza menos usadas</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-950/70 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="px-4 py-2.5 font-medium">Faixa</th>
                <th className="px-4 py-2.5 font-medium">Canal</th>
                <th className="px-4 py-2.5 font-medium">Duração</th>
                <th className="px-4 py-2.5 font-medium">Usos</th>
                <th className="px-4 py-2.5 font-medium">Player</th>
                <th className="px-4 py-2.5 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredTracks.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    Nenhuma faixa cadastrada ainda. Use o Fatiador ou Upload acima!
                  </td>
                </tr>
              )}
              {filteredTracks.map((tr) => {
                const ch = channelMap.get(tr.channelId);
                return (
                  <tr key={tr.id} className="hover:bg-zinc-900/80">
                    <td className="px-4 py-2.5">
                      <input
                        defaultValue={tr.title}
                        onBlur={(e) => handleRenameTrack(tr, e.target.value)}
                        className="bg-transparent border border-transparent hover:border-zinc-700 focus:border-indigo-500 rounded px-1.5 py-1 text-zinc-100 w-full max-w-xs outline-none"
                      />
                      {tr.sourcePackName && (
                        <span className="block text-[10px] text-zinc-500 pl-1.5">{tr.sourcePackName}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] bg-zinc-950 border border-zinc-800 text-zinc-300"
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ch?.color || '#6366f1' }} />
                        {ch?.name || 'Canal'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300">{formatDuration(tr.durationSec)}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] ${
                          tr.usageCount === 0
                            ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
                            : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        Usada {tr.usageCount}x
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <audio controls preload="none" src={fileUrl(tr.filePath)} className="h-7 w-48" />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleDeleteTrack(tr.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

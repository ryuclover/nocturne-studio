import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cookie,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  Scissors,
  Search,
  Volume2,
  Youtube,
} from 'lucide-react';
import { api } from '../api';
import {
  formatDuration,
  type Channel,
  type ImportDestination,
  type JobInfo,
  type YoutubeImportStatus,
  type YoutubeProbeInfo,
} from '../types';

interface Props {
  channels: Channel[];
  selectedChannelId: string;
  latestJob: JobInfo | null;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: 'slicer' | 'media') => void;
}

const DEST_OPTIONS: Array<{
  id: ImportDestination;
  label: string;
  hint: string;
  icon: typeof Music;
}> = [
  {
    id: 'video_loop',
    label: 'Loop de Vídeo (1080p MP4)',
    hint: 'Salva em Mídias & Loops como base visual para seus mixes',
    icon: Film,
  },
  {
    id: 'overlay',
    label: 'Overlay Visual (Chuva / Partículas)',
    hint: 'Salva em Overlays para mesclar por cima do fundo no FFmpeg',
    icon: Layers,
  },
  {
    id: 'ambient',
    label: 'Som Ambiente (Áudio MP3)',
    hint: 'Salva em Sons Ambiente (chuva, vinil, fogueira, vento)',
    icon: Volume2,
  },
  {
    id: 'track',
    label: 'Música (Faixa única MP3)',
    hint: 'Salva direto no Mini Banco de Músicas do canal',
    icon: Music,
  },
  {
    id: 'track_slice',
    label: 'Pack Longo → Fatiar Automático',
    hint: 'Baixa o áudio completo e corta automaticamente em várias faixas',
    icon: Scissors,
  },
  {
    id: 'image',
    label: 'Capa / Thumbnail (JPG)',
    hint: 'Baixa a imagem de capa em alta resolução para Imagens / Capas',
    icon: ImageIcon,
  },
];

function parseYoutubeLinksClient(rawText: string): {
  validUrls: string[];
  duplicates: number;
  invalidTokens: string[];
} {
  const tokens = rawText
    .replace(/(https?:\/\/)/gi, '\n$1')
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const validUrls: string[] = [];
  const invalidTokens: string[] = [];
  let duplicates = 0;

  for (const tok of tokens) {
    try {
      const u = new URL(tok);
      if (u.protocol !== 'https:') {
        invalidTokens.push(tok);
        continue;
      }
      const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
      let vid = '';
      if (host === 'youtu.be') {
        vid = u.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      } else if (host === 'youtube.com' || host === 'music.youtube.com') {
        if (u.pathname === '/watch') vid = u.searchParams.get('v') ?? '';
        else if (
          u.pathname.startsWith('/shorts/') ||
          u.pathname.startsWith('/live/') ||
          u.pathname.startsWith('/embed/')
        ) {
          vid = u.pathname.replace(/^\/+/, '').split('/')[1] ?? '';
        }
      }
      if (!/^[\w-]{11}$/.test(vid)) {
        invalidTokens.push(tok);
        continue;
      }
      const canonical = `https://www.youtube.com/watch?v=${vid}`;
      if (seen.has(canonical)) {
        duplicates++;
      } else {
        seen.add(canonical);
        validUrls.push(canonical);
      }
    } catch {
      invalidTokens.push(tok);
    }
  }

  return { validUrls, duplicates, invalidTokens };
}

export function YoutubeImportView({ channels, selectedChannelId, latestJob, onRefresh, onNavigateTab }: Props) {
  const defaultChan = selectedChannelId !== 'all' ? selectedChannelId : channels[0]?.id || '';
  const [channelId, setChannelId] = useState(defaultChan);
  const [urlsText, setUrlsText] = useState('');
  const [destination, setDestination] = useState<ImportDestination>('video_loop');
  const [customName, setCustomName] = useState('');
  const [tags, setTags] = useState('');
  const [trimStart, setTrimStart] = useState('');
  const [trimEnd, setTrimEnd] = useState('');
  const [delaySec, setDelaySec] = useState(5);

  const [sliceMode, setSliceMode] = useState<'hybrid' | 'silence' | 'fixed'>('hybrid');
  const [noiseDb, setNoiseDb] = useState(-35);
  const [minSilenceSec, setMinSilenceSec] = useState(1.5);
  const [minTrackSec, setMinTrackSec] = useState(25);
  const [maxTrackSec, setMaxTrackSec] = useState(240);

  const [ytStatus, setYtStatus] = useState<YoutubeImportStatus | null>(null);
  const [probeInfo, setProbeInfo] = useState<YoutubeProbeInfo | null>(null);
  const [probing, setProbing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [jobs, setJobs] = useState<JobInfo[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [showCookies, setShowCookies] = useState(false);
  const [cookiesText, setCookiesText] = useState('');
  const [savingCookies, setSavingCookies] = useState(false);

  const parsedLinks = useMemo(() => parseYoutubeLinksClient(urlsText), [urlsText]);

  const loadImportData = useCallback(async () => {
    const [st, jb] = await Promise.all([api.getYoutubeImportStatus(), api.getImportJobs()]);
    setYtStatus(st);
    setJobs(jb.jobs);
  }, []);

  useEffect(() => {
    if (selectedChannelId !== 'all') setChannelId(selectedChannelId);
  }, [selectedChannelId]);

  useEffect(() => {
    void loadImportData();
  }, [loadImportData]);

  useEffect(() => {
    if (!latestJob || latestJob.type !== 'import') return;
    setJobs((prev) => {
      const idx = prev.findIndex((j) => j.id === latestJob.id);
      if (idx === -1) return [latestJob, ...prev].slice(0, 50);
      const copy = [...prev];
      copy[idx] = latestJob;
      return copy;
    });
    if (latestJob.status === 'completed' || latestJob.status === 'failed') {
      void onRefresh();
    }
  }, [latestJob, onRefresh]);

  const handleProbeFirst = async () => {
    const targetUrl = parsedLinks.validUrls[0];
    if (!targetUrl) return;
    setProbing(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setProbeInfo(null);
    try {
      const res = await api.probeYoutube(targetUrl);
      setProbeInfo(res.info);
      if (!customName.trim() && parsedLinks.validUrls.length === 1) {
        setCustomName(res.info.title);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Falha ao analisar link do YouTube.');
    } finally {
      setProbing(false);
    }
  };

  const handleImportBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedLinks.validUrls.length === 0 || !channelId) return;
    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await api.importYoutubeBatch({
        urlsText,
        channelId,
        destination,
        customName: parsedLinks.validUrls.length === 1 ? customName.trim() || undefined : undefined,
        tags: tags.trim() || undefined,
        trimStart: trimStart.trim() || undefined,
        trimEnd: trimEnd.trim() || undefined,
        delaySec,
        sliceOptions:
          destination === 'track_slice'
            ? { mode: sliceMode, noiseDb, minSilenceSec, minTrackSec, maxTrackSec }
            : undefined,
      });
      setJobs((prev) => [...res.jobs.reverse(), ...prev].slice(0, 50));
      setUrlsText('');
      setCustomName('');
      setProbeInfo(null);
      const extraParts: string[] = [];
      if (res.skippedDuplicates > 0) extraParts.push(`${res.skippedDuplicates} duplicado(s) ignorado(s)`);
      if (res.invalidUrls.length > 0) extraParts.push(`${res.invalidUrls.length} inválido(s)`);
      setInfoMsg(
        `${res.acceptedCount} link(s) colocado(s) na fila! Eles serão baixados um por vez com calma (${delaySec}s de pausa entre itens).${
          extraParts.length ? ` (${extraParts.join(', ')})` : ''
        }`
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Falha ao enfileirar links.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCookies = async (clear = false) => {
    setSavingCookies(true);
    setErrorMsg(null);
    try {
      const res = await api.saveYoutubeCookies(clear ? '' : cookiesText);
      setYtStatus((prev) => (prev ? { ...prev, hasCookies: res.hasCookies } : prev));
      if (clear) setCookiesText('');
      setInfoMsg(res.hasCookies ? 'Cookies salvos com segurança no servidor.' : 'Cookies removidos.');
      setShowCookies(false);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Erro ao salvar cookies.');
    } finally {
      setSavingCookies(false);
    }
  };

  const selectedDestMeta = DEST_OPTIONS.find((d) => d.id === destination)!;
  const activeJob = jobs.find((j) => j.status === 'running') || jobs.find((j) => j.status === 'pending') || jobs[0];
  const pendingCount = jobs.filter((j) => j.status === 'pending').length;
  const runningCount = jobs.filter((j) => j.status === 'running').length;
  const doneCount = jobs.filter((j) => j.status === 'completed').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Main Multi-Link Import Card */}
        <form
          onSubmit={handleImportBatch}
          className="lg:col-span-8 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center">
                <Youtube className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Importar Links do YouTube em Fila</h3>
                <p className="text-xs text-zinc-400">
                  Cole 1 ou vários links de uma vez. O sistema reconhece automaticamente e baixa um por um com calma.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <span
                className={`px-2.5 py-1 rounded-full border ${
                  ytStatus?.available
                    ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                    : 'bg-red-950/60 border-red-800 text-red-300'
                }`}
              >
                {ytStatus?.available ? `yt-dlp ${ytStatus.version}` : 'yt-dlp indisponível'}
              </span>
              <button
                type="button"
                onClick={() => setShowCookies((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition ${
                  ytStatus?.hasCookies
                    ? 'bg-indigo-950/60 border-indigo-700 text-indigo-300'
                    : 'bg-zinc-950 border-zinc-700 text-zinc-400 hover:text-white'
                }`}
              >
                <Cookie className="w-3 h-3" />
                {ytStatus?.hasCookies ? 'Cookies ativos' : 'Cookies (opcional)'}
              </button>
            </div>
          </div>

          {/* Multi-Link Textarea + Live Recognition Pill */}
          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-zinc-400">Links do YouTube (um por linha, espaço ou vírgula)</span>
              <div className="flex items-center gap-2">
                {parsedLinks.validUrls.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-800 text-emerald-300 font-medium">
                    {parsedLinks.validUrls.length} link{parsedLinks.validUrls.length > 1 ? 's' : ''} reconhecido
                    {parsedLinks.validUrls.length > 1 ? 's' : ''}
                  </span>
                )}
                {parsedLinks.duplicates > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                    {parsedLinks.duplicates} duplicado{parsedLinks.duplicates > 1 ? 's' : ''}
                  </span>
                )}
                {parsedLinks.invalidTokens.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-800 text-amber-300">
                    {parsedLinks.invalidTokens.length} inválido{parsedLinks.invalidTokens.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 items-stretch">
              <textarea
                rows={4}
                value={urlsText}
                onChange={(e) => setUrlsText(e.target.value)}
                placeholder={
                  'https://www.youtube.com/watch?v=...\nhttps://youtu.be/...\nhttps://www.youtube.com/watch?v=...'
                }
                className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs font-mono text-zinc-100 outline-none"
              />
              {parsedLinks.validUrls.length === 1 && (
                <button
                  type="button"
                  onClick={handleProbeFirst}
                  disabled={probing}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-medium disabled:opacity-40 self-start"
                >
                  {probing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Analisar
                </button>
              )}
            </div>
          </div>

          {/* Probe Preview */}
          {probeInfo && (
            <div className="flex items-center gap-3.5 p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
              {probeInfo.thumbnailUrl && (
                <img
                  src={probeInfo.thumbnailUrl}
                  alt={probeInfo.title}
                  className="w-28 aspect-video rounded-lg object-cover shrink-0 border border-zinc-800"
                />
              )}
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-zinc-100 truncate">{probeInfo.title}</p>
                <p className="text-zinc-400">
                  {probeInfo.uploader || 'Canal'} • Duração: {formatDuration(probeInfo.durationSec)}
                </p>
              </div>
            </div>
          )}

          {/* Destination, Channel & Calm Pacing */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-zinc-400 block">Canal de Destino</span>
              <select
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
              >
                {channels.length === 0 && <option value="">Crie um canal primeiro</option>}
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-zinc-400 block">Salvar na Biblioteca como</span>
              <select
                value={destination}
                onChange={(e) => setDestination(e.target.value as ImportDestination)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
              >
                {DEST_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-zinc-400 block">Pausa entre downloads</span>
              <select
                value={delaySec}
                onChange={(e) => setDelaySec(Number(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
              >
                <option value={0}>Sem pausa (0s)</option>
                <option value={3}>Rápida (3s)</option>
                <option value={5}>Calma (5s — Recomendado)</option>
                <option value={10}>Suave (10s)</option>
                <option value={20}>Bem devagar (20s)</option>
                <option value={30}>Muito devagar (30s)</option>
              </select>
            </label>
          </div>

          <p className="text-[11px] text-zinc-400 bg-zinc-950/60 border border-zinc-800/80 rounded-lg px-3 py-2">
            {selectedDestMeta.hint}
          </p>

          {/* Optional Metadata & Trim */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <label className="sm:col-span-2 space-y-1">
              <span className="text-zinc-400 block">
                {parsedLinks.validUrls.length > 1 ? 'Nome (automático por vídeo em lote)' : 'Nome na Biblioteca (opcional)'}
              </span>
              <input
                value={customName}
                disabled={parsedLinks.validUrls.length > 1}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Usa o título original de cada vídeo"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100 disabled:opacity-40"
              />
            </label>

            {destination !== 'image' && (
              <>
                <label className="space-y-1">
                  <span className="text-zinc-400 block">Início (opcional)</span>
                  <input
                    value={trimStart}
                    onChange={(e) => setTrimStart(e.target.value)}
                    placeholder="ex: 00:00"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400 block">Fim (opcional)</span>
                  <input
                    value={trimEnd}
                    onChange={(e) => setTrimEnd(e.target.value)}
                    placeholder="ex: 00:25"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
                  />
                </label>
              </>
            )}
          </div>

          {(destination === 'track' || destination === 'track_slice') && (
            <label className="block space-y-1 text-xs">
              <span className="text-zinc-400">Tags para o Banco de Músicas (opcional)</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="ex: cc0, ambient, chuva, ps2"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
              />
            </label>
          )}

          {/* Auto-slice options */}
          {destination === 'track_slice' && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="text-zinc-400 block">Modo</span>
                <select
                  value={sliceMode}
                  onChange={(e) => setSliceMode(e.target.value as 'hybrid' | 'silence' | 'fixed')}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                >
                  <option value="hybrid">Híbrido</option>
                  <option value="silence">Silêncio</option>
                  <option value="fixed">Fixo</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 block">Silêncio (dB)</span>
                <input
                  type="number"
                  value={noiseDb}
                  onChange={(e) => setNoiseDb(Number(e.target.value))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 block">Pausa (s)</span>
                <input
                  type="number"
                  step="0.5"
                  value={minSilenceSec}
                  onChange={(e) => setMinSilenceSec(Number(e.target.value))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 block">Mín (s)</span>
                <input
                  type="number"
                  value={minTrackSec}
                  onChange={(e) => setMinTrackSec(Number(e.target.value))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400 block">Máx (s)</span>
                <input
                  type="number"
                  value={maxTrackSec}
                  onChange={(e) => setMaxTrackSec(Number(e.target.value))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                />
              </label>
            </div>
          )}

          {/* Optional Cookies Panel */}
          {showCookies && (
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-700 space-y-2.5 text-xs">
              <p className="text-zinc-300">
                Se o YouTube pedir verificação anti-bot, exporte seus cookies no formato Netscape (<code>cookies.txt</code>)
                e cole abaixo:
              </p>
              <textarea
                rows={4}
                value={cookiesText}
                onChange={(e) => setCookiesText(e.target.value)}
                placeholder="# Netscape HTTP Cookie File..."
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 font-mono text-[11px] text-zinc-200"
              />
              <div className="flex justify-end gap-2">
                {ytStatus?.hasCookies && (
                  <button
                    type="button"
                    disabled={savingCookies}
                    onClick={() => handleSaveCookies(true)}
                    className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-red-200"
                  >
                    Remover Cookies
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingCookies || !cookiesText.trim()}
                  onClick={() => handleSaveCookies(false)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
                >
                  Salvar Cookies
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-indigo-950/50 border border-indigo-800 text-xs text-indigo-200">
              {infoMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-zinc-500">
              Os itens rodam em fila sequencial (1 por vez) para não sobrecarregar o servidor.
            </span>
            <button
              type="submit"
              disabled={
                submitting ||
                parsedLinks.validUrls.length === 0 ||
                !channelId ||
                ytStatus?.available === false
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold transition shrink-0"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {parsedLinks.validUrls.length > 1
                ? `Enfileirar ${parsedLinks.validUrls.length} Links na Fila`
                : 'Baixar & Salvar na Biblioteca'}
            </button>
          </div>
        </form>

        {/* Live Queue Summary Panel */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-4 text-xs">
            <h4 className="text-sm font-semibold text-white">Fila de Downloads</h4>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
                <span className="block text-base font-bold text-amber-300">{pendingCount}</span>
                <span className="text-[11px] text-zinc-500">Na fila</span>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
                <span className="block text-base font-bold text-indigo-400">{runningCount}</span>
                <span className="text-[11px] text-zinc-500">Baixando</span>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
                <span className="block text-base font-bold text-emerald-400">{doneCount}</span>
                <span className="text-[11px] text-zinc-500">Prontos</span>
              </div>
            </div>

            {!activeJob ? (
              <p className="text-zinc-500">Nenhum download na fila ainda.</p>
            ) : (
              <div className="space-y-2 pt-2 border-t border-zinc-800">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-zinc-200 font-medium">
                    {activeJob.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />}
                    {activeJob.status === 'pending' && <Clock className="w-3.5 h-3.5 text-amber-400" />}
                    {activeJob.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                    {activeJob.status === 'failed' && <AlertCircle className="w-3.5 h-3.5 text-red-400" />}
                    {activeJob.status === 'completed'
                      ? 'Último concluído'
                      : activeJob.status === 'failed'
                        ? 'Falhou'
                        : activeJob.status === 'pending'
                          ? 'Aguardando na fila'
                          : 'Baixando agora'}
                  </span>
                  <span className="text-zinc-400">{activeJob.progress}%</span>
                </div>
                <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      activeJob.status === 'failed'
                        ? 'bg-red-500'
                        : activeJob.status === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-indigo-500'
                    }`}
                    style={{ width: `${activeJob.progress}%` }}
                  />
                </div>
                <p className="text-zinc-400 break-words">{activeJob.error || activeJob.message}</p>
              </div>
            )}

            <div className="pt-3 border-t border-zinc-800 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab('media')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Mídias & Loops
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('slicer')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Banco de Músicas
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Queue & History Table */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Fila & Histórico de Importações ({jobs.length})</h3>
        </div>
        <div className="divide-y divide-zinc-800/70 text-xs max-h-96 overflow-y-auto">
          {jobs.length === 0 ? (
            <div className="px-5 py-8 text-center text-zinc-500">Nenhuma importação realizada ainda.</div>
          ) : (
            jobs.map((job) => {
              let summary = job.message;
              if (job.status === 'completed' && job.result_json) {
                try {
                  const res = JSON.parse(job.result_json) as {
                    destination?: string;
                    title?: string;
                    slicedCount?: number;
                  };
                  if (res.destination === 'track_slice') {
                    summary = `${res.title} → ${res.slicedCount} faixas salvas no Banco de Músicas`;
                  } else if (res.destination === 'track') {
                    summary = `${res.title} → salva no Banco de Músicas`;
                  } else {
                    summary = `${res.title} → salva em Mídias & Loops (${res.destination})`;
                  }
                } catch {
                  // fallback
                }
              }
              return (
                <div key={job.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-zinc-200 truncate">{summary}</p>
                    {job.error && <p className="text-red-400 text-[11px] truncate mt-0.5">{job.error}</p>}
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] shrink-0 ${
                      job.status === 'completed'
                        ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800'
                        : job.status === 'failed'
                          ? 'bg-red-950/60 text-red-300 border border-red-800'
                          : job.status === 'pending'
                            ? 'bg-amber-950/60 text-amber-300 border border-amber-800'
                            : 'bg-indigo-950/60 text-indigo-300 border border-indigo-800'
                    }`}
                  >
                    {job.status === 'completed'
                      ? 'Concluído'
                      : job.status === 'failed'
                        ? 'Erro'
                        : job.status === 'pending'
                          ? 'Na fila'
                          : `${job.progress}%`}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Cloud, Cpu, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../api';
import { formatBytes, type SystemStatus } from '../types';

interface Props {
  status: SystemStatus | null;
  onRefresh: () => Promise<void>;
}

export function SystemDeployView({ status, onRefresh }: Props) {
  const [cleaning, setCleaning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleCleanup = async () => {
    setCleaning(true);
    setMsg(null);
    try {
      const res = await api.cleanupPublished();
      await onRefresh();
      setMsg(`${res.cleanedCount} vídeo(s) publicados limpos • ${formatBytes(res.freedBytes)} liberados.`);
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-indigo-400 font-semibold">
            <Cpu className="w-4 h-4" /> Motor FFmpeg
          </div>
          <p className="text-zinc-200 font-mono text-[11px] break-all">
            {status?.ffmpeg.ffmpegVersion || 'Verificando...'}
          </p>
          <p className="text-zinc-400">
            Encoders: <span className="text-zinc-200">{status?.ffmpeg.encoders.join(', ') || '—'}</span>
          </p>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold">
            <HardDrive className="w-4 h-4" /> Armazenamento ({status?.storage.dataDir || './data'})
          </div>
          <div className="grid grid-cols-2 gap-1 text-zinc-400">
            <span>Faixas fatiadas:</span>
            <span className="text-zinc-200 text-right">{formatBytes(status?.storage.tracksBytes || 0)}</span>
            <span>Mídias / Loops:</span>
            <span className="text-zinc-200 text-right">{formatBytes(status?.storage.mediaBytes || 0)}</span>
            <span>Renders MP4:</span>
            <span className="text-zinc-200 text-right">{formatBytes(status?.storage.rendersBytes || 0)}</span>
          </div>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-amber-400 font-semibold">
              <Trash2 className="w-4 h-4" /> Limpeza de Disco
            </div>
            <p className="text-zinc-400">
              Vídeos já marcados como <strong>Publicado</strong> ainda com MP4 no disco:{' '}
              <strong className="text-white">{status?.counts.uncleanedPublished ?? 0}</strong>
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleCleanup}
              disabled={cleaning}
              className="flex-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold"
            >
              {cleaning ? 'Limpando...' : 'Limpar MP4s Publicados'}
            </button>
            <button
              onClick={onRefresh}
              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
              title="Atualizar status"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-emerald-200">{msg}</div>}

      {/* Daytona + DigitalPlat Deploy Guide Summary */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Cloud className="w-4 h-4 text-indigo-400" /> Deploy no Daytona + Domínio Grátis DigitalPlat
        </div>
        <p className="text-zinc-400 leading-relaxed">
          O projeto já inclui a pasta <code className="text-zinc-200">deploy/</code> preparada para subir no seu
          sandbox Daytona com persistência em <code className="text-zinc-200">DATA_DIR</code>, execução em{' '}
          <code className="text-zinc-200">tmux</code>, backup/restauração entre contas e exposição via domínio{' '}
          <code className="text-zinc-200">DigitalPlat (dashboard.digitalplat.org)</code>.
        </p>
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 font-mono text-[11px] text-zinc-300 space-y-1">
          <div># 1. No Daytona (Ubuntu/Debian), instalar FFmpeg + buildar:</div>
          <div className="text-indigo-300">bash deploy/setup-daytona.sh</div>
          <div className="pt-1"># 2. Subir em background no tmux (porta 3001):</div>
          <div className="text-indigo-300">bash deploy/start-daytona.sh</div>
          <div className="pt-1"># 3. Backup/migração para nova conta Daytona:</div>
          <div className="text-indigo-300">bash deploy/backup-sync.sh backup</div>
        </div>
      </div>
    </div>
  );
}

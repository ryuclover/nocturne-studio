import { useState } from 'react';
import { Flame, Plus, Trash2, Tv } from 'lucide-react';
import { api } from '../api';
import type { Channel, StylePreset } from '../types';

interface Props {
  channels: Channel[];
  presets: StylePreset[];
  onRefresh: () => Promise<void>;
}

export function ChannelsView({ channels, presets, onRefresh }: Props) {
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [presetId, setPresetId] = useState(presets[0]?.id || 'blue_hour_ambient');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api.createChannel({ name: name.trim(), handle: handle.trim(), presetId });
      setName('');
      setHandle('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutoClean = async (ch: Channel) => {
    await api.updateChannel(ch.id, { autoCleanOnPublish: !ch.autoCleanOnPublish });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Excluir este canal e todos os seus vídeos/faixas?')) return;
    await api.deleteChannel(id);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Create Channel Form */}
      <form
        onSubmit={handleCreate}
        className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs"
      >
        <div className="md:col-span-4 space-y-1">
          <span className="text-zinc-400 block">Nome do Novo Canal</span>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ex: Dark Fantasy Chronicles"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
          />
        </div>
        <div className="md:col-span-3 space-y-1">
          <span className="text-zinc-400 block">@Handle (opcional)</span>
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="@darkfantasychronicles"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
          />
        </div>
        <div className="md:col-span-3 space-y-1">
          <span className="text-zinc-400 block">Preset de Estilo</span>
          <select
            value={presetId}
            onChange={(e) => setPresetId(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-100"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.defaultDurationMin}m)
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
          >
            <Plus className="w-4 h-4" /> Criar Canal
          </button>
        </div>
      </form>

      {/* Active Channels List */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-white">Seus Canais Ativos ({channels.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {channels.map((ch) => {
            const preset = presets.find((p) => p.id === ch.presetId);
            return (
              <div key={ch.id} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: ch.color }} />
                    <div>
                      <h4 className="text-sm font-semibold text-white">{ch.name}</h4>
                      <span className="text-zinc-500">{ch.handle || ch.presetId}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(ch.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-zinc-400 space-y-1">
                  <p>
                    <strong className="text-zinc-300">Estilo:</strong> {preset?.name || ch.presetId}
                  </p>
                  <p>
                    <strong className="text-zinc-300">Duração padrão:</strong> {ch.targetDurationMin} min
                  </p>
                </div>

                <label className="flex items-center gap-2 pt-2 border-t border-zinc-900 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ch.autoCleanOnPublish}
                    onChange={() => handleToggleAutoClean(ch)}
                    className="accent-indigo-500"
                  />
                  Limpar MP4 automaticamente ao marcar como Publicado
                </label>
              </div>
            );
          })}
        </div>
      </div>

      {/* 12 Reference Style Presets Gallery */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Tv className="w-4 h-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-white">Catálogo dos 12 Presets das Suas Referências</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {presets.map((p) => (
            <div key={p.id} className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.badgeColor }} />
                  <span className="font-semibold text-zinc-100">{p.name}</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                  <Flame className="w-3 h-3" /> {p.potentialScore}
                </span>
              </div>
              <p className="text-zinc-400">{p.aesthetic}</p>
              <div className="flex items-center justify-between pt-1 text-[11px] text-zinc-500">
                <span>{p.musicStyle}</span>
                <span>{p.defaultDurationMin} min</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

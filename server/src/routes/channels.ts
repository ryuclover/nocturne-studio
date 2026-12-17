import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db.js';
import { getPresetById, STYLE_PRESETS } from '../presets.js';
import type { ChannelDto, ChannelRow } from '../types.js';

export const channelsRouter = Router();

function toDto(row: ChannelRow): ChannelDto {
  return {
    id: row.id,
    name: row.name,
    handle: row.handle,
    presetId: row.preset_id,
    color: row.color,
    language: row.language,
    targetDurationMin: row.target_duration_min,
    defaultEffects: JSON.parse(row.default_effects_json),
    seoTemplate: JSON.parse(row.seo_template_json),
    autoCleanOnPublish: Boolean(row.auto_clean_on_publish),
    createdAt: row.created_at,
  };
}

channelsRouter.get('/presets', (_req, res) => {
  res.json({ presets: STYLE_PRESETS });
});

channelsRouter.get('/channels', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM channels ORDER BY created_at ASC').all() as unknown as ChannelRow[];
  res.json({ channels: rows.map(toDto) });
});

channelsRouter.post('/channels', (req, res) => {
  const db = getDb();
  const { name, handle, presetId, color, language, targetDurationMin, autoCleanOnPublish } = req.body ?? {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Nome do canal é obrigatório.' });
    return;
  }

  const preset = getPresetById(typeof presetId === 'string' ? presetId : 'blue_hour_ambient');
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO channels (
      id, name, handle, preset_id, color, language, target_duration_min,
      default_effects_json, seo_template_json, auto_clean_on_publish, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name.trim(),
    typeof handle === 'string' ? handle.trim() : '',
    preset.id,
    typeof color === 'string' && color.trim() ? color.trim() : preset.badgeColor,
    language === 'pt' ? 'pt' : preset.language,
    Number(targetDurationMin) > 0 ? Number(targetDurationMin) : preset.defaultDurationMin,
    JSON.stringify(preset.effects),
    JSON.stringify(preset.seoTemplate),
    autoCleanOnPublish === false ? 0 : 1,
    now
  );

  const created = db.prepare('SELECT * FROM channels WHERE id = ?').get(id) as unknown as ChannelRow;
  res.status(201).json({ channel: toDto(created) });
});

channelsRouter.patch('/channels/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM channels WHERE id = ?').get(req.params.id) as unknown as ChannelRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Canal não encontrado.' });
    return;
  }

  const body = req.body ?? {};
  const nextPresetId = typeof body.presetId === 'string' ? body.presetId : existing.preset_id;
  const presetChanged = nextPresetId !== existing.preset_id;
  const preset = getPresetById(nextPresetId);

  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : existing.name;
  const handle = typeof body.handle === 'string' ? body.handle.trim() : existing.handle;
  const color = typeof body.color === 'string' && body.color.trim() ? body.color.trim() : existing.color;
  const language = body.language === 'pt' || body.language === 'en' ? body.language : existing.language;
  const targetDurationMin =
    Number(body.targetDurationMin) > 0 ? Number(body.targetDurationMin) : existing.target_duration_min;
  const defaultEffectsJson = body.defaultEffects
    ? JSON.stringify(body.defaultEffects)
    : presetChanged
      ? JSON.stringify(preset.effects)
      : existing.default_effects_json;
  const seoTemplateJson = body.seoTemplate
    ? JSON.stringify(body.seoTemplate)
    : presetChanged
      ? JSON.stringify(preset.seoTemplate)
      : existing.seo_template_json;
  const autoClean =
    typeof body.autoCleanOnPublish === 'boolean'
      ? body.autoCleanOnPublish
        ? 1
        : 0
      : existing.auto_clean_on_publish;

  db.prepare(`
    UPDATE channels
    SET name = ?, handle = ?, preset_id = ?, color = ?, language = ?, target_duration_min = ?,
        default_effects_json = ?, seo_template_json = ?, auto_clean_on_publish = ?
    WHERE id = ?
  `).run(
    name,
    handle,
    preset.id,
    color,
    language,
    targetDurationMin,
    defaultEffectsJson,
    seoTemplateJson,
    autoClean,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM channels WHERE id = ?').get(req.params.id) as unknown as ChannelRow;
  res.json({ channel: toDto(updated) });
});

channelsRouter.delete('/channels/:id', (req, res) => {
  const db = getDb();
  const info = db.prepare('DELETE FROM channels WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Canal não encontrado.' });
    return;
  }
  res.json({ ok: true });
});

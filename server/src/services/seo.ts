import { getPresetById } from '../presets.js';
import type { ChannelRow } from '../types.js';
import { buildChaptersText } from './mixer.js';

export interface SeoOutput {
  title: string;
  description: string;
  tags: string;
  chaptersText: string;
}

const TITLE_PATTERNS: Record<string, string[]> = {
  blue_hour_ambient: [
    'let it go, you need sleep (ambient mix)',
    'your tired mind can rest here (3h ambient mix)',
    'stay until the city wakes up (blue hour mix)',
    'just breathe in the quiet dark (sleep ambient)',
  ],
  noir_90s_vigilante: [
    '90s Rainy Metropolis Nights | Dark Noir Jazz Mix',
    'Late Night Watch Over the City | Vintage Noir Jazz',
    'The Sound of a Lonely Midnight Shift | Dark Jazz Mix',
    'Shadows & Rain on 4th Street | 90s Noir Jazz Mix',
  ],
  old_america_50s: [
    "Take Me Back to 1958 Main Street | 1950s Doo-Wop Oldies",
    "Midnight Neon Diner '59 | Vintage 1950s Americana Mix",
    "Sunday Morning in 1950s America | Warm Vinyl Oldies",
    "Starlight Drive-In Memories '57 | Classic 50s Mix",
  ],
  ps2_midnight_racing: [
    "It's 2004, driving midnight highways | PS2 Liquid DnB Mix",
    'Wangan Expressway at 3AM | Retro PS2 DnB & Jungle Mix',
    'Memory Card Slot 1: Midnight Drift | PS2 Intelligent Jungle',
    'Wet Asphalt & Neon Overpasses | 2000s Racing DnB Mix',
  ],
  dark_fantasy_ps2: [
    'Rest by the Bonfire | Dark Fantasy PS2 Ambient Mix',
    'Crimson Moon Over the Distant Keep | Retro Dungeon Synth',
    'Forgotten Forest Shrine | PS2 Dark Fantasy Sleep Mix',
    'Save Point in the Stone Citadel | Dark Ambient Mix',
  ],
  urban_hero_90s: [
    '90s NYC Rooftop After Midnight | Boom Bap Jazz & Lo-Fi',
    'Steam & Streetlights (1994 Tape) | Dusty Boom Bap Mix',
    'Above the Concrete Jungle | 90s VHS Lo-Fi & Jazz Beats',
  ],
  detective_ps1: [
    'Case File #09: Rainy Precinct | PS1 Noir Jazz & Trip-Hop',
    'Venetian Blinds at 2AM | Low-Poly Detective Jazz Mix',
    'Cold Coffee & Neon Alleys | PS1 Noir Trip-Hop Mix',
  ],
  survival_horror_ps1: [
    'Safe Room in the Fog | PS1 Survival Horror Ambient Mix',
    'Empty Hallways of the Old Manor | Liminal PS1 Dark Ambient',
    'Static on the Save Terminal | Retro Survival Ambient',
  ],
  western_videogame: [
    'Midnight Campfire in the Canyon | Dark Western Ambient Mix',
    'Dust & Distant Spurs | Frontier Dark Country & Ambient',
    'Last Lantern at the Saloon | Western Videogame Soundscape',
  ],
  anime_samurai_night: [
    '90s Ronin Midnight Walk | Japanese Jazz & Lo-Fi Mix',
    'Rain Over the Bamboo Courtyard | Vintage Anime Lo-Fi Mix',
    'Lanterns in Old Edo | Chill Japanese Jazz & Beats',
  ],
  cyberpunk_ps2: [
    'Sector 7 Rain Terminal | PS2 Cyberpunk Ambient DnB',
    'Neon Alley Data Stream | Retro 2000s Cyber Trip-Hop Mix',
    'Booting Up in Neo-Harbor | PS2 Cyberpunk Jungle Mix',
  ],
  crime_mafia_ps2: [
    'Harbor Docks at Midnight | Retro Crime Jazz & Trip-Hop',
    'Velvet Smoke & Classic Sedans | 1940s-70s Noir Crime Mix',
    'Backroom Deals in the Rain | Vintage Jazz & Boom Bap',
  ],
};

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export async function generateSeoPackage(
  channel: ChannelRow,
  tracks: Array<{ title: string; startSec: number }>,
  durationSec: number
): Promise<SeoOutput> {
  const preset = getPresetById(channel.preset_id);
  const chaptersText = buildChaptersText(tracks);
  const hours = Math.max(1, Math.round(durationSec / 3600));
  const mins = Math.round(durationSec / 60);
  const durLabel = durationSec >= 3500 ? `${hours}h` : `${mins}min`;

  const patterns = TITLE_PATTERNS[preset.id] ?? TITLE_PATTERNS.blue_hour_ambient;
  let title = pickRandom(patterns);

  // Optional LLM enhancement if user configures OPENAI_API_KEY in env
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_SEO_MODEL || 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'You write authentic, non-spammy YouTube titles, descriptions, and tags for dark/ambient music channels. Never use trademarked character names (no Batman/Gotham/Spider-Man/Silent Hill/Need for Speed). Respond in JSON with keys: title, description, tags (comma-separated string).',
            },
            {
              role: 'user',
              content: JSON.stringify({
                channelName: channel.name,
                presetName: preset.name,
                aesthetic: preset.aesthetic,
                musicStyle: preset.musicStyle,
                titleStyle: preset.seoTemplate.titleStyle,
                durationLabel: durLabel,
                trackCount: tracks.length,
                language: channel.language,
              }),
            },
          ],
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as { title?: string; description?: string; tags?: string };
          if (parsed.title && parsed.description) {
            return {
              title: parsed.title,
              description: `${parsed.description}\n\n${chaptersText ? `Tracklist:\n${chaptersText}` : ''}`.trim(),
              tags: parsed.tags || preset.seoTemplate.defaultTags.join(', '),
              chaptersText,
            };
          }
        }
      }
    } catch {
      // Fallback gracefully to offline template
    }
  }

  const descriptionLines = [
    preset.seoTemplate.descriptionIntro,
    '',
    `Duration: ~${durLabel} | Genre: ${preset.musicStyle}`,
  ];

  if (chaptersText) {
    descriptionLines.push('', 'Tracklist:', chaptersText);
  }

  descriptionLines.push(
    '',
    `Curated by ${channel.name} (${channel.handle || channel.name}).`,
    `#${preset.seoTemplate.genres.map((g) => g.replace(/\s+/g, '')).join(' #')}`
  );

  if (preset.id === 'blue_hour_ambient' && !title.includes('mix')) {
    title = `${title} (ambient mix)`;
  }

  return {
    title,
    description: descriptionLines.join('\n'),
    tags: preset.seoTemplate.defaultTags.join(', '),
    chaptersText,
  };
}

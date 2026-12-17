export type ColorGrade =
  | 'none'
  | 'noir_90s'
  | 'blue_hour'
  | 'ps2_midnight'
  | 'dark_fantasy_ps2'
  | 'vintage_50s';

export type ProceduralAmbient = 'none' | 'rain_soft' | 'vinyl_warm' | 'night_wind';
export type AudioFxPreset = 'none' | 'lofi_warm' | 'slowed_reverb' | 'vintage_50s';

export interface VisualEffectsConfig {
  colorGrade: ColorGrade;
  slowZoom: boolean;
  vhsCrt: boolean;
  ps1Retro: boolean;
  filmGrain: boolean;
  vignette: boolean;
  overlayOpacity: number; // 0..1
  loopDurationSec: number; // e.g. 12
}

export interface AudioSettingsConfig {
  crossfadeSec: number; // e.g. 3
  proceduralAmbient: ProceduralAmbient;
  ambientVolume: number; // 0..1 e.g. 0.14
  audioFx: AudioFxPreset;
  normalizeLoudness: boolean;
}

export interface SeoTemplateConfig {
  titleStyle: string;
  genres: string[];
  defaultTags: string[];
  descriptionIntro: string;
  cleanThumbnailNoText: boolean;
}

export interface StylePreset {
  id: string;
  name: string;
  subtitle: string;
  aesthetic: string;
  musicStyle: string;
  potentialScore: string;
  badgeColor: string;
  defaultDurationMin: number;
  language: 'en' | 'pt';
  effects: VisualEffectsConfig;
  audioSettings: AudioSettingsConfig;
  seoTemplate: SeoTemplateConfig;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'blue_hour_ambient',
    name: 'Blue Hour 3h Ambient',
    subtitle: 'Minimalista Noturno para Dormir & Foco',
    aesthetic: 'Fotografia urbana noturna na hora azul, ruas vazias, luz fria, zero texto na capa',
    musicStyle: 'Deep Ambient / Sleep Drone / Ethereal Pads',
    potentialScore: '10/10',
    badgeColor: '#3b82f6',
    defaultDurationMin: 180,
    language: 'en',
    effects: {
      colorGrade: 'blue_hour',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: false,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.25,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 4,
      proceduralAmbient: 'night_wind',
      ambientVolume: 0.12,
      audioFx: 'lofi_warm',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'lowercase emotional phrase (ambient mix)',
      genres: ['ambient', 'sleep music', 'blue hour'],
      defaultTags: ['ambient mix', 'sleep music', '3 hour ambient', 'blue hour', 'late night ambient', 'deep focus'],
      descriptionIntro: 'welcome to the blue hour. breathe out the noise and let your mind rest here for the next few hours.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'noir_90s_vigilante',
    name: 'Noir 90s Vigilante',
    subtitle: 'Animação Clássica Sombria & Chuva',
    aesthetic: 'Animação anos 90, metrópole sombria chuvosa, arranha-céus, escritório noturno',
    musicStyle: 'Dark Jazz / Noir Jazz',
    potentialScore: '10/10',
    badgeColor: '#ef4444',
    defaultDurationMin: 90,
    language: 'en',
    effects: {
      colorGrade: 'noir_90s',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: false,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.35,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'rain_soft',
      ambientVolume: 0.16,
      audioFx: 'none',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Cinematic 90s Noir Story Title | Dark Jazz Mix',
      genres: ['dark jazz', 'noir jazz', 'late night jazz'],
      defaultTags: ['noir jazz', 'dark jazz', '90s noir', 'rainy night jazz', 'detective jazz', 'late night mix'],
      descriptionIntro: 'Rain taps against the tall window while the city sleeps below. Pour a glass and sit with your thoughts.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'old_america_50s',
    name: 'Old America 1950s',
    subtitle: 'Nostalgia Americana & Diners Neon',
    aesthetic: 'Anos 50 EUA, carros clássicos, lanchonetes neon à noite, estética de filme vintage',
    musicStyle: '1950s Doo-Wop / Vintage Oldies / Warm Vinyl',
    potentialScore: '9.5/10',
    badgeColor: '#f59e0b',
    defaultDurationMin: 75,
    language: 'en',
    effects: {
      colorGrade: 'vintage_50s',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: false,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.25,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 2,
      proceduralAmbient: 'vinyl_warm',
      ambientVolume: 0.15,
      audioFx: 'vintage_50s',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: "Take Me Back to 1950s [Setting] '58 | Vintage Oldies Mix",
      genres: ['1950s oldies', 'doo-wop', 'americana nostalgia'],
      defaultTags: ['1950s music', 'doo wop oldies', 'vintage 50s', 'retro americana', 'nostalgic oldies', '50s diner vibes'],
      descriptionIntro: 'Step back onto Main Street under the warm neon glow of 1958. Classic harmonies for quiet mornings and starry nights.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'ps2_midnight_racing',
    name: 'PS2 Midnight Racing',
    subtitle: 'Rodovias Neon & Tuning Japonês 2004',
    aesthetic: 'PS2, neon, tuning japonês, expressway noturna molhada, HUD retrô',
    musicStyle: 'DnB / Liquid DnB / Intelligent Jungle',
    potentialScore: '10/10',
    badgeColor: '#06b6d4',
    defaultDurationMin: 60,
    language: 'en',
    effects: {
      colorGrade: 'ps2_midnight',
      slowZoom: false,
      vhsCrt: true,
      ps1Retro: true,
      filmGrain: false,
      vignette: true,
      overlayOpacity: 0.3,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'none',
      ambientVolume: 0,
      audioFx: 'none',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: "It's 2004, driving midnight highways | PS2 Liquid DnB Mix",
      genres: ['liquid dnb', 'intelligent jungle', 'ps2 racing music'],
      defaultTags: ['ps2 dnb', 'liquid dnb mix', 'midnight racing music', 'intelligent jungle', 'y2k dnb', 'wangan midnight vibe'],
      descriptionIntro: 'Memory card loaded. Rain on the expressway, sodium lights blurring past at 2:00 AM.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'dark_fantasy_ps2',
    name: 'Dark Fantasy PS2',
    subtitle: 'Castelo Distante, Lua Carmesim & Dungeon',
    aesthetic: 'Cavaleiro solitário, fogueira, castelo distante, floresta escura, lua vermelha PS2',
    musicStyle: 'Dark Ambient / Dungeon Synth / Retro Fantasy',
    potentialScore: '10/10',
    badgeColor: '#a855f7',
    defaultDurationMin: 90,
    language: 'en',
    effects: {
      colorGrade: 'dark_fantasy_ps2',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: true,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.3,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 4,
      proceduralAmbient: 'night_wind',
      ambientVolume: 0.14,
      audioFx: 'slowed_reverb',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Rest by the Bonfire | Dark Fantasy PS2 Ambient Mix',
      genres: ['dark fantasy ambient', 'dungeon synth', 'ps2 dark fantasy'],
      defaultTags: ['dark fantasy ps2', 'dungeon synth', 'dark ambient', 'ps2 nostalgia', 'medieval ambient', 'sleep fantasy music'],
      descriptionIntro: 'A distant spire beneath a crimson moon. Rest your blade by the embers before entering the lower keep.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'urban_hero_90s',
    name: 'Herói Urbano Anos 90',
    subtitle: 'NYC, Rooftop & Fita VHS',
    aesthetic: 'Nova York anos 90, telhados à noite, vapor de bueiro, textura VHS',
    musicStyle: 'Boom Bap Jazz / Lo-Fi Hip-Hop',
    potentialScore: '9.5/10',
    badgeColor: '#ec4899',
    defaultDurationMin: 60,
    language: 'en',
    effects: {
      colorGrade: 'noir_90s',
      slowZoom: true,
      vhsCrt: true,
      ps1Retro: false,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.25,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 2,
      proceduralAmbient: 'vinyl_warm',
      ambientVolume: 0.14,
      audioFx: 'lofi_warm',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: '90s NYC Rooftop Night | Boom Bap Jazz & Lo-Fi Mix',
      genres: ['boom bap jazz', '90s lofi', 'nyc rooftop beats'],
      defaultTags: ['boom bap jazz', '90s lofi', 'nyc rooftop', 'vhs lofi', 'chillhop study', 'late night beats'],
      descriptionIntro: 'Recorded to magnetic tape high above 90s downtown avenues. Dusty drums and warm horn samples.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'detective_ps1',
    name: 'Detetive PS1',
    subtitle: 'Low-Poly, Delegacia & Chuva',
    aesthetic: 'PS1 low-poly, escritório de detetive, persianas, cigarro e chuva noturna',
    musicStyle: 'Noir Jazz / Trip-Hop',
    potentialScore: '10/10',
    badgeColor: '#64748b',
    defaultDurationMin: 90,
    language: 'en',
    effects: {
      colorGrade: 'noir_90s',
      slowZoom: true,
      vhsCrt: true,
      ps1Retro: true,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.3,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'rain_soft',
      ambientVolume: 0.18,
      audioFx: 'none',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Case File #04: Rainy Precinct | PS1 Noir Jazz & Trip-Hop',
      genres: ['noir jazz', 'trip hop', 'ps1 aesthetic'],
      defaultTags: ['ps1 detective', 'noir jazz', 'trip hop mix', 'low poly aesthetic', 'rainy precinct', 'dark jazz'],
      descriptionIntro: 'Neon hums through venetian blinds in a low-poly precinct. Unsolved files and smoky basslines.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'survival_horror_ps1',
    name: 'Survival Horror PS1',
    subtitle: 'Mansão Abandonada & Neblina',
    aesthetic: 'PS1 low-poly, mansão antiga, corredor vazio, cidade com neblina',
    musicStyle: 'Dark Ambient / Industrial Drone',
    potentialScore: '9.5/10',
    badgeColor: '#10b981',
    defaultDurationMin: 120,
    language: 'en',
    effects: {
      colorGrade: 'blue_hour',
      slowZoom: true,
      vhsCrt: true,
      ps1Retro: true,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.35,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 5,
      proceduralAmbient: 'night_wind',
      ambientVolume: 0.18,
      audioFx: 'slowed_reverb',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Save Room in the Fog | PS1 Survival Horror Ambient Mix',
      genres: ['survival horror ambient', 'save room music', 'dark ambient'],
      defaultTags: ['ps1 horror ambient', 'save room music', 'silent fog ambient', 'dark ambient', 'liminal ps1', '2 hour ambient'],
      descriptionIntro: 'A quiet save room far from the storm outside. Haunted textures and nostalgic PS1 stillness.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'western_videogame',
    name: 'Western de Videogame',
    subtitle: 'PS2/PS3 Deserto & Saloon Noturno',
    aesthetic: 'PS2/PS3, cânion sob luar, fogueira no deserto, saloon antigo',
    musicStyle: 'Dark Country / Western Ambient',
    potentialScore: '9/10',
    badgeColor: '#d97706',
    defaultDurationMin: 75,
    language: 'en',
    effects: {
      colorGrade: 'vintage_50s',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: false,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.25,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'night_wind',
      ambientVolume: 0.15,
      audioFx: 'slowed_reverb',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Midnight Campfire in the Frontier | Dark Western Ambient',
      genres: ['dark country', 'western ambient', 'frontier guitar'],
      defaultTags: ['western ambient', 'dark country', 'frontier music', 'campfire guitar', 'desert night mix', 'cowboy ambient'],
      descriptionIntro: 'Dust settles over the canyon as twilight cools. Resonant slide guitar and lonely frontier winds.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'anime_samurai_night',
    name: 'Anime Samurai Noturno',
    subtitle: 'Japão Anos 90 & Chuva de Bambu',
    aesthetic: 'Anime cel-shaded anos 90, beco japonês antigo, lanternas, chuva noturna',
    musicStyle: 'Japanese Jazz / Lo-Fi / Nujabes Vibes',
    potentialScore: '9.5/10',
    badgeColor: '#f43f5e',
    defaultDurationMin: 60,
    language: 'en',
    effects: {
      colorGrade: 'noir_90s',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: false,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.3,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'rain_soft',
      ambientVolume: 0.14,
      audioFx: 'lofi_warm',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: '90s Ronin Midnight Walk | Japanese Jazz & Lo-Fi Mix',
      genres: ['japanese jazz', 'samurai lofi', '90s anime vibe'],
      defaultTags: ['samurai lofi', 'japanese jazz', '90s anime aesthetic', 'chill beats', 'rainy dojo', 'late night lofi'],
      descriptionIntro: 'Paper lanterns sway in the midnight rain. Warm Japanese jazz chords and unhurried lo-fi grooves.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'cyberpunk_ps2',
    name: 'Cyberpunk PS2',
    subtitle: 'Low-Poly, Chuva & Neon Tóquio',
    aesthetic: 'PS2 low-poly, chuva em arranha-céus neon, terminais antigos',
    musicStyle: 'Ambient DnB / Trip-Hop / Cyber',
    potentialScore: '10/10',
    badgeColor: '#8b5cf6',
    defaultDurationMin: 90,
    language: 'en',
    effects: {
      colorGrade: 'ps2_midnight',
      slowZoom: true,
      vhsCrt: true,
      ps1Retro: true,
      filmGrain: false,
      vignette: true,
      overlayOpacity: 0.3,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'rain_soft',
      ambientVolume: 0.15,
      audioFx: 'none',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Sector 7 Rain Terminal | PS2 Cyberpunk Ambient DnB',
      genres: ['ambient dnb', 'cyberpunk trip hop', 'ps2 cyber'],
      defaultTags: ['cyberpunk ps2', 'ambient dnb', 'trip hop', 'neon rain', 'retro futuristic', 'coding music'],
      descriptionIntro: 'CRT terminals flicker above wet Sector 7 streets. Ethereal breakbeats and deep nocturnal bass.',
      cleanThumbnailNoText: true,
    },
  },
  {
    id: 'crime_mafia_ps2',
    name: 'Crime / Mafia PS2',
    subtitle: 'Cidade Anos 30–70 & Carros Antigos',
    aesthetic: 'PS2 urbano retrô, docas com neblina, carros clássicos e postes amarelos',
    musicStyle: 'Jazz / Trip-Hop / Boom Bap',
    potentialScore: '9.5/10',
    badgeColor: '#eab308',
    defaultDurationMin: 75,
    language: 'en',
    effects: {
      colorGrade: 'vintage_50s',
      slowZoom: true,
      vhsCrt: false,
      ps1Retro: true,
      filmGrain: true,
      vignette: true,
      overlayOpacity: 0.25,
      loopDurationSec: 12,
    },
    audioSettings: {
      crossfadeSec: 3,
      proceduralAmbient: 'rain_soft',
      ambientVolume: 0.12,
      audioFx: 'none',
      normalizeLoudness: true,
    },
    seoTemplate: {
      titleStyle: 'Harbor Docks Midnight | Retro Crime Jazz & Trip-Hop Mix',
      genres: ['crime jazz', 'mafia ps2 vibe', 'boom bap jazz'],
      defaultTags: ['mafia jazz', 'crime noir mix', 'ps2 crime vibe', 'trip hop', 'boom bap jazz', 'vintage night'],
      descriptionIntro: 'Fog rolls off the harbor docks past parked classics. Brass, upright bass, and late-night tension.',
      cleanThumbnailNoText: true,
    },
  },
];

export function getPresetById(id: string): StylePreset {
  return STYLE_PRESETS.find((p) => p.id === id) ?? STYLE_PRESETS[0];
}

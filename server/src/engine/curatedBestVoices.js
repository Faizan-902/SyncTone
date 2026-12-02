/**
 * Curated Best-Possible Free Neural Voice Registry ("★ Best Voices" Mode)
 *
 * Maps every canonical narrator and named cast member across the SyncTone
 * library (Harry Potter + all 20 public-domain classics) to verified free
 * Microsoft Edge HD Multilingual & Regional Neural voices with bespoke prosody
 * tuning for maximum dramatic contrast, natural intonation, and zero rate-limit
 * downgrade when cloud neural synthesis is available.
 */

'use strict';

const crypto = require('crypto');

/**
 * Verified live Microsoft Edge HD Multilingual & Regional Neural Voices
 * ordered by flagship studio fidelity.
 */
const BEST_HD_VOICES = [
  // Flagship HD Multilingual Neural Voices
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew HD Multilingual (Warm Literary Lead)', gender: 'male', accent: 'Multilingual HD', tier: 'multilingual-hd' },
  { id: 'en-US-AvaMultilingualNeural', label: 'Ava HD Multilingual (Expressive Heroine)', gender: 'female', accent: 'Multilingual HD', tier: 'multilingual-hd' },
  { id: 'en-US-BrianMultilingualNeural', label: 'Brian HD Multilingual (Sincere Storyteller)', gender: 'male', accent: 'Multilingual HD', tier: 'multilingual-hd' },
  { id: 'en-US-EmmaMultilingualNeural', label: 'Emma HD Multilingual (Clear Conversational)', gender: 'female', accent: 'Multilingual HD', tier: 'multilingual-hd' },
  { id: 'en-AU-WilliamMultilingualNeural', label: 'William HD Multilingual (Crisp Aristocratic)', gender: 'male', accent: 'Australian/British HD', tier: 'multilingual-hd' },

  // Premier British, Irish & Commonwealth Neural Cast Voices
  { id: 'en-GB-RyanNeural', label: 'Ryan Neural (British Classic Narrator)', gender: 'male', accent: 'British', tier: 'neural-cast' },
  { id: 'en-GB-ThomasNeural', label: 'Thomas Neural (Young British Lead)', gender: 'male', accent: 'British', tier: 'neural-cast' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia Neural (Poised British Authority)', gender: 'female', accent: 'British', tier: 'neural-cast' },
  { id: 'en-GB-LibbyNeural', label: 'Libby Neural (Warm British Ingenue)', gender: 'female', accent: 'British', tier: 'neural-cast' },
  { id: 'en-GB-MaisieNeural', label: 'Maisie Neural (Youthful British Bright)', gender: 'female', accent: 'British', tier: 'neural-cast' },
  { id: 'en-IE-ConnorNeural', label: 'Connor Neural (Melodic Elder Sage)', gender: 'male', accent: 'Irish', tier: 'neural-cast' },
  { id: 'en-IE-EmilyNeural', label: 'Emily Neural (Lyrical Dramatic Soprano)', gender: 'female', accent: 'Irish', tier: 'neural-cast' },
  { id: 'en-NZ-MitchellNeural', label: 'Mitchell Neural (Commonwealth Earnest Male)', gender: 'male', accent: 'New Zealand', tier: 'neural-cast' },
  { id: 'en-NZ-MollyNeural', label: 'Molly Neural (Vibrant Commonwealth Female)', gender: 'female', accent: 'New Zealand', tier: 'neural-cast' },
  { id: 'en-CA-LiamNeural', label: 'Liam Neural (Crisp Gentleman Baritone)', gender: 'male', accent: 'Canadian', tier: 'neural-cast' },
  { id: 'en-CA-ClaraNeural', label: 'Clara Neural (Clear Poised Female)', gender: 'female', accent: 'Canadian', tier: 'neural-cast' },
  { id: 'en-AU-NatashaNeural', label: 'Natasha Neural (Commanding Dramatic Female)', gender: 'female', accent: 'Australian', tier: 'neural-cast' },
  { id: 'en-US-RogerNeural', label: 'Roger Neural (Deep Gravitas & Menace)', gender: 'male', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher Neural (Commanding Lead)', gender: 'male', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-SteffanNeural', label: 'Steffan Neural (Gruff & Heavy Baritone)', gender: 'male', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-GuyNeural', label: 'Guy Neural (Resonant Expressive Male)', gender: 'male', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-EricNeural', label: 'Eric Neural (Sharp Measured Tenor)', gender: 'male', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-AriaNeural', label: 'Aria Neural (Dynamic Dramatic Female)', gender: 'female', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-MichelleNeural', label: 'Michelle Neural (Composed Mature Female)', gender: 'female', accent: 'American', tier: 'neural-cast' },
  { id: 'en-US-JennyNeural', label: 'Jenny Neural (Warm Conversational Female)', gender: 'female', accent: 'American', tier: 'neural-cast' },
];

/**
 * Hardcoded character-by-character curated voice + prosody overrides.
 * Keys are normalized lowercase strings matching canonical_name / character_id.
 */
const CURATED_CHARACTER_VOICES = {
  // Universal / Novel-specific Narrators
  narrator: { voiceId: 'en-GB-RyanNeural', rateOffset: 0, pitchHz: 0 },
  storyteller: { voiceId: 'en-GB-RyanNeural', rateOffset: -2, pitchHz: 0 },
  historical_chronicler: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -2, pitchHz: -2 },
  chronicle_narrator: { voiceId: 'en-GB-RyanNeural', rateOffset: -2, pitchHz: -2 },
  regency_narrator: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: 0, pitchHz: 0 },
  london_narrator: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -2, pitchHz: -1 },
  yukon_narrator: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -2, pitchHz: -2 },
  mediterranean_narrator: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -1, pitchHz: -2 },
  prague_narrator: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -3, pitchHz: -2 },
  epic_rhapsode: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -4, pitchHz: -4 },
  woking_chronicler: { voiceId: 'en-GB-RyanNeural', rateOffset: 0, pitchHz: -2 },
  dinner_guest: { voiceId: 'en-GB-RyanNeural', rateOffset: -1, pitchHz: 0 },
  lockwood: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -2, pitchHz: -2 },
  pip_adult: { voiceId: 'en-GB-RyanNeural', rateOffset: -2, pitchHz: -1 },
  dr_john_watson: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -1, pitchHz: -1 },

  // Harry Potter and the Philosopher's Stone (All 37 Characters)
  harry_potter: { voiceId: 'en-GB-ThomasNeural', rateOffset: 2, pitchHz: 2 },
  hermione_granger: { voiceId: 'en-GB-LibbyNeural', rateOffset: 3, pitchHz: 2 },
  ron_weasley: { voiceId: 'en-NZ-MitchellNeural', rateOffset: 2, pitchHz: 0 },
  albus_dumbledore: { voiceId: 'en-IE-ConnorNeural', rateOffset: -6, pitchHz: -5 },
  severus_snape: { voiceId: 'en-US-RogerNeural', rateOffset: -7, pitchHz: -8 },
  professor_mcgonagall: { voiceId: 'en-GB-SoniaNeural', rateOffset: -2, pitchHz: -2 },
  rubeus_hagrid: { voiceId: 'en-US-SteffanNeural', rateOffset: -6, pitchHz: -12 },
  draco_malfoy: { voiceId: 'en-AU-WilliamMultilingualNeural', rateOffset: 2, pitchHz: 3 },
  lord_voldemort: { voiceId: 'en-US-RogerNeural', rateOffset: -10, pitchHz: -14 },
  neville_longbottom: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -2, pitchHz: 3 },
  ginny_weasley: { voiceId: 'en-GB-MaisieNeural', rateOffset: 3, pitchHz: 4 },
  fred_weasley: { voiceId: 'en-US-ChristopherNeural', rateOffset: 5, pitchHz: 2 },
  george_weasley: { voiceId: 'en-US-EricNeural', rateOffset: 4, pitchHz: 1 },
  percy_weasley: { voiceId: 'en-CA-LiamNeural', rateOffset: -1, pitchHz: 2 },
  molly_weasley: { voiceId: 'en-US-EmmaMultilingualNeural', rateOffset: 0, pitchHz: 1 },
  vernon_dursley: { voiceId: 'en-US-GuyNeural', rateOffset: -4, pitchHz: -8 },
  petunia_dursley: { voiceId: 'en-US-MichelleNeural', rateOffset: 2, pitchHz: 3 },
  dudley_dursley: { voiceId: 'en-US-EricNeural', rateOffset: 3, pitchHz: 4 },
  garrick_ollivander: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -8, pitchHz: -6 },
  professor_quirrell: { voiceId: 'en-CA-LiamNeural', rateOffset: -4, pitchHz: 4 },
  professor_flitwick: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: 4, pitchHz: 7 },
  madam_hooch: { voiceId: 'en-AU-NatashaNeural', rateOffset: 2, pitchHz: -2 },
  madam_pomfrey: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: -1, pitchHz: 0 },
  argus_filch: { voiceId: 'en-US-RogerNeural', rateOffset: -4, pitchHz: -4 },
  nearly_headless_nick: { voiceId: 'en-AU-WilliamMultilingualNeural', rateOffset: -3, pitchHz: 2 },
  peeves: { voiceId: 'en-US-EricNeural', rateOffset: 8, pitchHz: 8 },
  oliver_wood: { voiceId: 'en-CA-LiamNeural', rateOffset: 3, pitchHz: 1 },
  lee_jordan: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: 6, pitchHz: 2 },
  seamus_finnigan: { voiceId: 'en-IE-ConnorNeural', rateOffset: 3, pitchHz: 4 },
  dean_thomas: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: 1, pitchHz: 0 },
  pansy_parkinson: { voiceId: 'en-GB-MaisieNeural', rateOffset: 2, pitchHz: 5 },
  griphook: { voiceId: 'en-US-SteffanNeural', rateOffset: -5, pitchHz: -9 },
  firenze: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -6, pitchHz: -5 },
  bane: { voiceId: 'en-US-SteffanNeural', rateOffset: -5, pitchHz: -8 },
  ronan: { voiceId: 'en-US-GuyNeural', rateOffset: -4, pitchHz: -3 },
  dedalus_diggle: { voiceId: 'en-GB-ThomasNeural', rateOffset: 4, pitchHz: 3 },

  // Sherlock Holmes (A Study in Scarlet & Adventures)
  sherlock_holmes: { voiceId: 'en-AU-WilliamMultilingualNeural', rateOffset: 3, pitchHz: -2 },
  inspector_lestrade: { voiceId: 'en-US-RogerNeural', rateOffset: -2, pitchHz: -3 },
  tobias_gregson: { voiceId: 'en-CA-LiamNeural', rateOffset: 0, pitchHz: -2 },
  irene_adler: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: 0, pitchHz: 1 },
  jabez_wilson: { voiceId: 'en-IE-ConnorNeural', rateOffset: -3, pitchHz: -3 },
  king_of_bohemia: { voiceId: 'en-US-ChristopherNeural', rateOffset: -3, pitchHz: -5 },

  // Pride and Prejudice
  elizabeth_bennet: { voiceId: 'en-GB-SoniaNeural', rateOffset: 1, pitchHz: 1 },
  mr_darcy: { voiceId: 'en-AU-WilliamMultilingualNeural', rateOffset: -4, pitchHz: -5 },
  mr_bennet: { voiceId: 'en-IE-ConnorNeural', rateOffset: -3, pitchHz: -3 },
  mrs_bennet: { voiceId: 'en-US-EmmaMultilingualNeural', rateOffset: 4, pitchHz: 3 },

  // A Tale of Two Cities & Great Expectations
  charles_darnay: { voiceId: 'en-CA-LiamNeural', rateOffset: 0, pitchHz: 0 },
  sydney_carton: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -3, pitchHz: -4 },
  lucie_manette: { voiceId: 'en-GB-LibbyNeural', rateOffset: 1, pitchHz: 2 },
  dr_alexandre_manette: { voiceId: 'en-IE-ConnorNeural', rateOffset: -5, pitchHz: -4 },
  pip: { voiceId: 'en-GB-ThomasNeural', rateOffset: 2, pitchHz: 2 },
  estella: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: 1, pitchHz: 1 },
  miss_havisham: { voiceId: 'en-IE-EmilyNeural', rateOffset: -6, pitchHz: -3 },
  abel_magwitch: { voiceId: 'en-US-SteffanNeural', rateOffset: -6, pitchHz: -10 },

  // Alice's Adventures in Wonderland
  alice: { voiceId: 'en-GB-MaisieNeural', rateOffset: 2, pitchHz: 4 },
  mad_hatter: { voiceId: 'en-US-EricNeural', rateOffset: 6, pitchHz: 5 },
  queen_of_hearts: { voiceId: 'en-AU-NatashaNeural', rateOffset: 3, pitchHz: -2 },
  white_rabbit: { voiceId: 'en-NZ-MitchellNeural', rateOffset: 7, pitchHz: 4 },

  // Dracula & Frankenstein & Jekyll/Hyde & Dorian Gray
  jonathan_harker: { voiceId: 'en-GB-ThomasNeural', rateOffset: 1, pitchHz: 0 },
  mina_harker: { voiceId: 'en-GB-LibbyNeural', rateOffset: 0, pitchHz: 1 },
  count_dracula: { voiceId: 'en-US-RogerNeural', rateOffset: -8, pitchHz: -10 },
  abraham_van_helsing: { voiceId: 'en-IE-ConnorNeural', rateOffset: -3, pitchHz: -4 },
  victor_frankenstein: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: 0, pitchHz: -1 },
  the_creature: { voiceId: 'en-US-SteffanNeural', rateOffset: -7, pitchHz: -11 },
  elizabeth_lavenza: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: 0, pitchHz: 2 },
  robert_walton: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -2, pitchHz: -2 },
  dr_henry_jekyll: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -2, pitchHz: -2 },
  edward_hyde: { voiceId: 'en-US-RogerNeural', rateOffset: 2, pitchHz: -11 },
  gabriel_utterson: { voiceId: 'en-CA-LiamNeural', rateOffset: -2, pitchHz: -3 },
  dorian_gray: { voiceId: 'en-GB-ThomasNeural', rateOffset: 1, pitchHz: 2 },
  lord_henry_wotton: { voiceId: 'en-AU-WilliamMultilingualNeural', rateOffset: -3, pitchHz: -3 },
  basil_hallward: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -1, pitchHz: -1 },

  // Jane Eyre & Wuthering Heights
  jane_eyre: { voiceId: 'en-GB-LibbyNeural', rateOffset: 0, pitchHz: 1 },
  edward_rochester: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -4, pitchHz: -6 },
  mrs_fairfax: { voiceId: 'en-GB-SoniaNeural', rateOffset: -3, pitchHz: -2 },
  catherine_earnshaw: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: 2, pitchHz: 3 },
  heathcliff: { voiceId: 'en-US-RogerNeural', rateOffset: -4, pitchHz: -7 },
  nelly_dean: { voiceId: 'en-GB-SoniaNeural', rateOffset: -2, pitchHz: -1 },

  // Moby-Dick, Monte Cristo, Call of the Wild, Metamorphosis, Odyssey, Wells, Treasure Island
  ishmael: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -1, pitchHz: -1 },
  captain_ahab: { voiceId: 'en-US-RogerNeural', rateOffset: -6, pitchHz: -10 },
  queequeg: { voiceId: 'en-US-SteffanNeural', rateOffset: -5, pitchHz: -8 },
  starbuck: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -1, pitchHz: -2 },
  edmond_dantes: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -2, pitchHz: -3 },
  abbe_faria: { voiceId: 'en-IE-ConnorNeural', rateOffset: -6, pitchHz: -5 },
  mercedes: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: -1, pitchHz: 1 },
  john_thornton: { voiceId: 'en-US-ChristopherNeural', rateOffset: -2, pitchHz: -3 },
  francois: { voiceId: 'en-CA-LiamNeural', rateOffset: 2, pitchHz: 0 },
  perrault: { voiceId: 'en-US-GuyNeural', rateOffset: 1, pitchHz: -2 },
  gregor_samsa: { voiceId: 'en-US-BrianMultilingualNeural', rateOffset: -1, pitchHz: 1 },
  grete_samsa: { voiceId: 'en-US-EmmaMultilingualNeural', rateOffset: 2, pitchHz: 3 },
  chief_clerk: { voiceId: 'en-US-RogerNeural', rateOffset: 2, pitchHz: -3 },
  odysseus: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -3, pitchHz: -5 },
  athena: { voiceId: 'en-GB-SoniaNeural', rateOffset: -2, pitchHz: 0 },
  penelope: { voiceId: 'en-US-AvaMultilingualNeural', rateOffset: -2, pitchHz: 1 },
  telemachus: { voiceId: 'en-GB-ThomasNeural', rateOffset: 2, pitchHz: 2 },
  time_traveller: { voiceId: 'en-GB-ThomasNeural', rateOffset: 1, pitchHz: 0 },
  filby: { voiceId: 'en-NZ-MitchellNeural', rateOffset: 1, pitchHz: 1 },
  weena: { voiceId: 'en-GB-MaisieNeural', rateOffset: 3, pitchHz: 5 },
  artilleryman: { voiceId: 'en-US-EricNeural', rateOffset: 3, pitchHz: 0 },
  curate: { voiceId: 'en-NZ-MitchellNeural', rateOffset: 1, pitchHz: 2 },
  ogilvy: { voiceId: 'en-IE-ConnorNeural', rateOffset: -2, pitchHz: -3 },
  jim_hawkins: { voiceId: 'en-GB-ThomasNeural', rateOffset: 3, pitchHz: 3 },
  long_john_silver: { voiceId: 'en-US-SteffanNeural', rateOffset: -5, pitchHz: -8 },
  dr_livesey: { voiceId: 'en-US-AndrewMultilingualNeural', rateOffset: -2, pitchHz: -2 },
  squire_trelawney: { voiceId: 'en-IE-ConnorNeural', rateOffset: 1, pitchHz: -2 },
};

const HD_FEMALE_ROTATION = [
  'en-US-AvaMultilingualNeural',
  'en-US-EmmaMultilingualNeural',
  'en-GB-SoniaNeural',
  'en-GB-LibbyNeural',
  'en-IE-EmilyNeural',
  'en-CA-ClaraNeural',
];

const HD_MALE_ROTATION = [
  'en-US-AndrewMultilingualNeural',
  'en-US-BrianMultilingualNeural',
  'en-AU-WilliamMultilingualNeural',
  'en-GB-ThomasNeural',
  'en-CA-LiamNeural',
  'en-IE-ConnorNeural',
];

function normalizeKey(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Resolves the curated best-possible free Neural voice + subtle prosody tuning
 * for a character, narrator, or uploaded novel cast member.
 */
function resolveCuratedBestVoice({
  characterId = '',
  speakerName = '',
  isNarrator = false,
  gender = '',
} = {}) {
  if (isNarrator) {
    return {
      voiceId: CURATED_CHARACTER_VOICES.narrator.voiceId,
      rateOffset: CURATED_CHARACTER_VOICES.narrator.rateOffset,
      pitchHz: CURATED_CHARACTER_VOICES.narrator.pitchHz,
      matchedKey: 'narrator',
    };
  }

  const nameKey = normalizeKey(speakerName);
  const idKey = normalizeKey(characterId);

  if (nameKey && CURATED_CHARACTER_VOICES[nameKey]) {
    return { ...CURATED_CHARACTER_VOICES[nameKey], matchedKey: nameKey };
  }
  if (idKey && CURATED_CHARACTER_VOICES[idKey]) {
    return { ...CURATED_CHARACTER_VOICES[idKey], matchedKey: idKey };
  }

  // Fuzzy prefix/substring match against curated characters
  const combined = `${nameKey} ${idKey}`.trim();
  if (combined) {
    for (const [key, spec] of Object.entries(CURATED_CHARACTER_VOICES)) {
      if (key === 'narrator') continue;
      if (combined.includes(key)) {
        return { ...spec, matchedKey: key };
      }
    }
  }

  // Fallback to flagship Multilingual HD voices deterministically by gender + name hash
  const seed = combined || 'default_character';
  const digest = crypto.createHash('md5').update(seed).digest().readUInt32BE(0);
  const g = String(gender || '').trim().toLowerCase();
  const pool = g === 'female' ? HD_FEMALE_ROTATION : HD_MALE_ROTATION;
  const picked = pool[digest % pool.length];
  return {
    voiceId: picked,
    rateOffset: 0,
    pitchHz: 0,
    matchedKey: 'hd-multilingual-fallback',
  };
}

module.exports = {
  BEST_HD_VOICES,
  CURATED_CHARACTER_VOICES,
  resolveCuratedBestVoice,
  normalizeKey,
};

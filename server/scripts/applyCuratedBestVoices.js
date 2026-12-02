/**
 * Upserts verified free HD Multilingual Neural voices into PostgreSQL `voices`
 * and updates `characters.voice_id` across all 21 novels using `resolveCuratedBestVoice`.
 */

'use strict';

const { connectPostgres, pool } = require('../src/db');
const { BEST_HD_VOICES, resolveCuratedBestVoice } = require('../src/engine/curatedBestVoices');

async function applyCuratedBestVoices() {
  await connectPostgres();

  let upsertedVoices = 0;
  for (const v of BEST_HD_VOICES) {
    await pool.query(
      `INSERT INTO voices (id, label, gender, age_band, language, reserved_narrator)
       VALUES ($1, $2, $3, 'adult', 'en-us', $4)
       ON CONFLICT (id) DO UPDATE
         SET label = EXCLUDED.label,
             gender = EXCLUDED.gender`,
      [v.id, v.label, v.gender, v.id === 'en-GB-RyanNeural']
    );
    upsertedVoices += 1;
  }

  const charsRes = await pool.query(
    `SELECT c.id, c.canonical_name, c.gender, c.is_narrator, c.voice_id, n.title AS novel_title
     FROM characters c
     JOIN novels n ON n.id = c.novel_id`
  );

  let updatedChars = 0;
  for (const ch of charsRes.rows) {
    const resolved = resolveCuratedBestVoice({
      characterId: ch.canonical_name,
      speakerName: ch.canonical_name,
      isNarrator: Boolean(ch.is_narrator),
      gender: ch.gender,
    });
    if (resolved?.voiceId && resolved.voiceId !== ch.voice_id) {
      await pool.query(
        'UPDATE characters SET voice_id = $1, updated_at = NOW() WHERE id = $2',
        [resolved.voiceId, ch.id]
      );
      updatedChars += 1;
    }
  }

  console.log(`✔ Upserted ${upsertedVoices} curated HD neural voices into voices table.`);
  console.log(`✔ Updated ${updatedChars} of ${charsRes.rows.length} character assignments in PostgreSQL.`);
  await pool.end();
}

applyCuratedBestVoices().catch((err) => {
  console.error('Failed to apply curated best voices:', err);
  process.exit(1);
});

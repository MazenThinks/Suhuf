import type { Arrival, DawahUpdates } from '../../src/lib/dawah/model';
import type { Database } from './database';

/** Some weeks of everyone's videos: far more than there are, and the row stays small. */
const MOST = 500;

type Row = Omit<Arrival, 'vertical' | 'embeds'> & { vertical: number; embeds: number };

/** Every video here that isn't hidden, newest first, kept as one row: a visit reads that alone. */
export async function prepareAnswer(db: Database): Promise<DawahUpdates> {
  const { results } = await db
    .prepare(
      `SELECT id, title, substr(published, 1, 10) AS published, added, seconds, vertical, embeds,
         channel
       FROM videos WHERE id NOT IN (SELECT id FROM hidden)
       ORDER BY videos.published DESC LIMIT ?1`,
    )
    .bind(MOST)
    .all<Row>();
  const videos = results.map((row) => ({
    ...row,
    vertical: row.vertical === 1,
    embeds: row.embeds === 1,
  }));
  const latest =
    videos
      .map((video) => video.added)
      .sort()
      .at(-1) ?? '';
  const answer = { latest, videos };
  await db.batch([
    db
      .prepare('INSERT OR REPLACE INTO ready (only, body) VALUES (1, ?1)')
      .bind(JSON.stringify(answer)),
  ]);
  return answer;
}

/** What came since a day: the day the site's own library goes to. */
export async function latestSince(db: Database, since: string): Promise<DawahUpdates> {
  const row = await db.prepare('SELECT body FROM ready').first<{ body: string }>();
  const { latest, videos } = row ? (JSON.parse(row.body) as DawahUpdates) : await prepareAnswer(db);
  return { latest, videos: videos.filter((video) => video.added >= since) };
}

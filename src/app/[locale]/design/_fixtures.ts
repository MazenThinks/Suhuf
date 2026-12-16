// Player specimens for the /design review page only. Names, riwayahs, Surah coverage and
// timing availability are as published by the mp3quran.net API v4 (catalogue version 19),
// fetched 2026-12-13 from /v4/recitations/mishary-alafasy/r1 and /r2 in Arabic and English.
// Positions and durations are illustrative, and the page says so.

export const playerSpecimens = {
  withTimings: {
    recitation: 'mishary-alafasy/r1',
    reciter: { ar: 'مشاري العفاسي', en: 'Mishary Alafasi' },
    riwayah: { ar: 'حَفْص عَن عَاصِم', en: 'Hafs an Asim' },
    hasAyahTimings: true,
    surah: 67,
    position: 125,
    duration: 552,
  },
  withoutTimings: {
    recitation: 'mishary-alafasy/r2',
    reciter: { ar: 'مشاري العفاسي', en: 'Mishary Alafasi' },
    riwayah: { ar: 'الدُّورِي عَن الكِسَائِي', en: 'Al-Duri an al-Kisai' },
    hasAyahTimings: false,
    // r2 covers Surahs 12, 14, 25, 87, 97 and 99 only.
    surah: 12,
    position: 610,
    duration: 2475,
  },
} as const;

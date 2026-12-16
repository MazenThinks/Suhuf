/** Typographic wordmark (design system §11): the Arabic name in Amiri Quran, the Latin name in the UI face. */
export function Wordmark({ arabic, latin }: { arabic: string; latin: string }) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <span lang="ar" className="font-wordmark text-2xl leading-normal">
        {arabic}
      </span>
      <span lang="en" className="text-sm text-ink-muted">
        {latin}
      </span>
    </span>
  );
}

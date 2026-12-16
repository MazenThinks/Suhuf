'use client';

import { Bookmark, BookmarkCheck, Heart } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { type BookmarkTarget, bookmarkKey } from '@/lib/library/model';
import { useLibrary } from '@/stores/library';
import { useLibraryStatus, useToggleBookmark } from './use-library';

/**
 * Saves a Surah, a reciter or a recording's Surah to My Library, or removes it: a toggle button
 * (aria-pressed) whose name stays the same. Hidden when this browser can't keep the library, so it
 * never offers what it can't do. `heart`: a reciter, saved as a favorite.
 */
export function BookmarkButton({
  target,
  label,
  heart = false,
  withText = false,
  size,
}: {
  target: BookmarkTarget;
  label: string;
  heart?: boolean;
  /** A button with its label shown, rather than an icon. */
  withText?: boolean;
  size?: 'md' | 'sm';
}) {
  const status = useLibraryStatus();
  const key = bookmarkKey(target);
  const saved = useLibrary((s) => key in s.bookmarks);
  const toggle = useToggleBookmark();
  if (status === 'unavailable') return null;
  const Icon = heart ? Heart : saved ? BookmarkCheck : Bookmark;
  const icon = (
    <Icon
      aria-hidden="true"
      strokeWidth={1.5}
      className={withText ? 'size-4' : 'size-5'}
      fill={heart && saved ? 'currentColor' : 'none'}
    />
  );
  if (withText) {
    return (
      <Button
        size={size}
        aria-pressed={saved}
        onClick={() => toggle(target)}
        className="aria-pressed:border-accent aria-pressed:text-accent"
      >
        {icon}
        {label}
      </Button>
    );
  }
  return (
    <IconButton
      size={size}
      label={label}
      aria-pressed={saved}
      onClick={() => toggle(target)}
      icon={icon}
    />
  );
}

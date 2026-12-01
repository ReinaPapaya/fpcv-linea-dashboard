import React, { useState } from 'react';

interface TeamShieldProps {
  src: string;
  name: string;
  shortName?: string;
  size?: 'sm' | 'md' | 'lg';
}

function getInitials(name: string, shortName?: string): string {
  if (shortName && shortName.trim()) {
    return shortName.trim().slice(0, 4).toUpperCase();
  }
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'HC';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export const TeamShield: React.FC<TeamShieldProps> = ({
  src,
  name,
  shortName,
  size = 'sm',
}) => {
  const [failed, setFailed] = useState(false);

  const sizeClass =
    size === 'lg'
      ? 'h-12 w-12 text-xs'
      : size === 'md'
        ? 'h-8 w-8 text-[10px]'
        : 'h-6 w-6 text-[9px]';

  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-100 font-semibold tracking-tight text-slate-600 ring-1 ring-slate-200/80`}
      >
        {getInitials(name, shortName)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={`Escudo ${name}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} shrink-0 rounded-md object-contain bg-white`}
    />
  );
};

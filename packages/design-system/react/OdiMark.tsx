import { useEffect, useId, useState } from 'react';
import { eyes, outline } from './odiMarkFrames';

type OdiMarkProps = { selected: boolean; playing: boolean; paused: boolean };

export function OdiMark({ selected, playing, paused }: OdiMarkProps) {
  const id = useId();
  const eyesId = `${id}-eyes`;
  const maskId = `${id}-cutout`;
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!preference) return;
    const sync = () => setReducedMotion(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);

  const animate = playing && !paused && !reducedMotion;
  const bodyColor = selected ? 'light-dark(var(--color-black), var(--motion-brand-surface))' : 'currentColor';
  const eyeColor = selected ? 'var(--motion-brand-surface)' : 'light-dark(var(--motion-asset-logo-ink), currentColor)';
  // A new SVG timeline starts both paths at frame zero on every hover.
  return (
    <svg
      key={animate ? 'playing' : 'still'}
      width="18"
      height="18"
      viewBox="-120 -130 240 240"
      pointerEvents="none"
      fill="currentColor"
      opacity={paused ? 0.72 : 1}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <path id={eyesId} d={eyes.d}>
          {animate && <animate attributeName="d" dur="8s" repeatCount="indefinite" keyTimes={eyes.keyTimes} values={eyes.values} />}
        </path>
        {selected && (
          <mask id={maskId} maskUnits="userSpaceOnUse" x="-120" y="-130" width="240" height="240">
            <rect x="-120" y="-130" width="240" height="240" fill="white" />
            {/* Keep the white eyes in light mode and cut them out in dark mode. */}
            <use href={`#${eyesId}`} fill="light-dark(white, black)" />
          </mask>
        )}
      </defs>
      <g mask={selected ? `url(#${maskId})` : undefined}>
        <path
          d={outline.d}
          fill={selected ? bodyColor : 'none'}
          stroke={bodyColor}
          strokeWidth="20"
          strokeLinejoin="round"
        >
          {animate && <animate attributeName="d" dur="8s" repeatCount="indefinite" keyTimes={outline.keyTimes} values={outline.values} />}
        </path>
        <use href={`#${eyesId}`} fill={eyeColor} />
      </g>
    </svg>
  );
}

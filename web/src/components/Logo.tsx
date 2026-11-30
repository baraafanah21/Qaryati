import { LOGO_PATH, LOGO_VIEWBOX } from './logo-path';

/**
 * The Qaryati logo: the round emblem (inline SVG, coloured by CSS through
 * currentColor) and the word «قريتي». `inverse` is for green backgrounds.
 */
export function Logo({ size = 44, inverse = false }: { size?: number; inverse?: boolean }) {
  return (
    <span className={`logo${inverse ? ' logo--inverse' : ''}`}>
      <svg
        className="logo__mark"
        width={size}
        height={size}
        viewBox={LOGO_VIEWBOX}
        aria-hidden="true"
        focusable="false"
      >
        <path fill="currentColor" fillRule="evenodd" d={LOGO_PATH} />
      </svg>
      <span className="logo__word">قريتي</span>
    </span>
  );
}

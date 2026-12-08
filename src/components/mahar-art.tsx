/**
 * MAHAR technical illustrations — the blueprint-style product art of the MAHAR
 * kit, drawn as inline React SVG so it inherits the design tokens and stays
 * crisp at any size. Each figure sits in a 360×270 frame with dashed dimension
 * guides, a ground shadow and the mono MAHAR/code labels.
 */
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const METAL = 'rgb(var(--surface-deep))';
const EDGE = 'rgb(var(--steel))';
const ACCENT = 'rgb(var(--primary))';

type ArtKind =
  | 'jack'
  | 'jack-heavy'
  | 'jack-cross'
  | 'panel'
  | 'column'
  | 'wall'
  | 'scaf-tri'
  | 'scaf-ham'
  | 'ujack'
  | 'base'
  | 'pin'
  | 'bolt'
  | 'soldier'
  | 'brace';

const base = { stroke: EDGE, strokeWidth: 2.4, strokeLinejoin: 'round' as const };

const SHAPES: Record<ArtKind, ReactNode> = {
  jack: (
    <g fill={METAL} {...base}>
      <rect x="168" y="46" width="24" height="14" rx="2" fill={ACCENT} />
      <path d="M162 46h36v-7h-36zM170 60h20v18h-20z" />
      <rect x="173" y="78" width="14" height="92" />
      <rect x="166" y="84" width="28" height="9" fill={ACCENT} />
      <rect x="170" y="101" width="7" height="4" />
      <rect x="170" y="113" width="7" height="4" />
      <rect x="170" y="125" width="7" height="4" />
      <rect x="170" y="137" width="7" height="4" />
      <rect x="176" y="170" width="8" height="34" />
      <rect x="158" y="204" width="44" height="9" rx="1" />
      <path d="M146 214h68l-7 7h-54z" />
    </g>
  ),
  'jack-heavy': (
    <g fill={METAL} {...base}>
      <rect x="164" y="40" width="32" height="16" rx="2" fill={ACCENT} />
      <rect x="172" y="56" width="16" height="26" />
      <rect x="166" y="82" width="28" height="10" fill={ACCENT} />
      <rect x="173" y="92" width="14" height="84" />
      <rect x="168" y="108" width="24" height="7" fill={ACCENT} />
      <rect x="173" y="176" width="14" height="22" />
      <rect x="150" y="198" width="60" height="10" rx="1" />
      <path d="M138 209h84l-8 8h-68z" />
      <path d="M150 198v-8m60 8v-8" strokeWidth={4} />
    </g>
  ),
  'jack-cross': (
    <g fill={METAL} {...base}>
      <rect x="168" y="40" width="24" height="13" fill={ACCENT} />
      <rect x="172" y="53" width="16" height="34" />
      <rect x="164" y="87" width="32" height="9" fill={ACCENT} />
      <rect x="173" y="96" width="14" height="82" />
      <path d="M173 112 140 88m40 24 33-24M173 150l-33-24m40 24 33-24" fill="none" stroke={ACCENT} strokeWidth={4} />
      <rect x="173" y="178" width="14" height="24" />
      <rect x="158" y="202" width="44" height="9" />
      <path d="M146 211h68l-7 8h-54z" />
    </g>
  ),
  panel: (
    <g fill="none" stroke={EDGE} strokeWidth={2.4} strokeLinejoin="round">
      <rect x="74" y="52" width="212" height="146" fill={METAL} />
      <rect x="86" y="64" width="188" height="122" strokeWidth={1.4} />
      <path d="M86 92h188M86 120h188M86 148h188M86 176h188" strokeWidth={1.2} />
      <path d="M112 52v146M148 52v146M212 52v146M248 52v146" strokeWidth={1.2} />
      <g fill={ACCENT} stroke={EDGE} strokeWidth={1.2}>
        <rect x="96" y="80" width="8" height="8" />
        <rect x="240" y="80" width="8" height="8" />
        <rect x="96" y="164" width="8" height="8" />
        <rect x="240" y="164" width="8" height="8" />
      </g>
      <path d="M74 52h-9v146h9M286 52h9v146h-9" strokeWidth={3} />
      <path d="M60 52h14m-14 146h14m198-146h14m-14 146h14" stroke={ACCENT} strokeWidth={3} />
    </g>
  ),
  column: (
    <g fill="none" stroke={EDGE} strokeWidth={2.4} strokeLinejoin="round">
      <path d="M116 62h128v124H116z" fill={METAL} />
      <path d="M140 62v124M180 62v124M220 62v124" strokeWidth={1.4} />
      <path d="M116 98h128M116 150h128" strokeWidth={1.4} />
      <g fill={ACCENT} stroke={EDGE} strokeWidth={1.2}>
        <circle cx="152" cy="80" r="5" />
        <circle cx="208" cy="80" r="5" />
        <circle cx="152" cy="168" r="5" />
        <circle cx="208" cy="168" r="5" />
      </g>
      <path d="M104 62h12M104 186h12M244 62h12M244 186h12" stroke={ACCENT} strokeWidth={4} />
    </g>
  ),
  wall: (
    <g fill="none" stroke={EDGE} strokeWidth={2.4} strokeLinejoin="round">
      <path d="M96 60 168 44l96 16v132l-96 18-72-18z" fill={METAL} />
      <path d="M168 44v166M96 60l72 16 96-16M96 192l72 18 96-18" strokeWidth={1.4} />
      <path d="M120 112h48m24 0h48M120 150h48m24 0h48" stroke={ACCENT} strokeWidth={3} />
      <g fill={ACCENT} stroke={EDGE} strokeWidth={1.2}>
        <circle cx="144" cy="112" r="4" />
        <circle cx="216" cy="112" r="4" />
        <circle cx="144" cy="150" r="4" />
        <circle cx="216" cy="150" r="4" />
      </g>
    </g>
  ),
  'scaf-tri': (
    <g fill="none" stroke={EDGE} strokeWidth={2.4} strokeLinejoin="round">
      <path d="M100 204V74l80-28 80 28v130" />
      <path d="M100 204h160M168 46v158M100 120h160" strokeWidth={1.4} />
      <path d="M100 74l68 130M232 74l-64 130M100 120l68-46 64 46" stroke={ACCENT} strokeWidth={4} />
      <g fill={METAL} stroke={EDGE} strokeWidth={1.6}>
        <rect x="94" y="200" width="12" height="8" />
        <rect x="226" y="200" width="12" height="8" />
        <rect x="162" y="40" width="12" height="8" />
      </g>
    </g>
  ),
  'scaf-ham': (
    <g fill="none" stroke={EDGE} strokeWidth={2.4} strokeLinejoin="round">
      <path d="M92 202V66h152v136" />
      <path d="M92 202h152M92 100h152M92 140h152M160 66v136" strokeWidth={1.4} />
      <path d="M92 66 160 100l84-34" stroke={ACCENT} strokeWidth={4} />
      <path d="M92 140l68 34 84-34" stroke={ACCENT} strokeWidth={3} opacity={0.8} />
      <g fill={METAL} stroke={EDGE} strokeWidth={1.6}>
        <rect x="86" y="198" width="12" height="8" />
        <rect x="236" y="198" width="12" height="8" />
        <rect x="154" y="60" width="12" height="8" />
      </g>
    </g>
  ),
  ujack: (
    <g fill={METAL} {...base}>
      <path d="M148 58h64v12h-14v22h-36V70h-14z" fill={ACCENT} />
      <rect x="174" y="92" width="12" height="88" />
      <rect x="164" y="104" width="32" height="10" fill={ACCENT} />
      <rect x="174" y="114" width="12" height="4" />
      <rect x="174" y="124" width="12" height="4" />
      <rect x="174" y="134" width="12" height="4" />
      <rect x="170" y="180" width="20" height="20" />
      <path d="M154 200h52l-6 12h-40z" />
    </g>
  ),
  base: (
    <g fill={METAL} {...base}>
      <rect x="174" y="62" width="12" height="98" />
      <rect x="164" y="72" width="32" height="9" fill={ACCENT} />
      <path d="M174 120v40" strokeWidth={4} />
      <path d="M180 160 110 206M180 160l70 46M180 160v60" stroke={ACCENT} strokeWidth={5} />
      <g fill={METAL} stroke={EDGE} strokeWidth={2}>
        <rect x="100" y="200" width="22" height="10" rx="2" />
        <rect x="238" y="200" width="22" height="10" rx="2" />
        <rect x="170" y="214" width="22" height="10" rx="2" />
      </g>
    </g>
  ),
  pin: (
    <g fill={METAL} {...base}>
      <rect x="118" y="104" width="124" height="26" rx="4" />
      <rect x="132" y="130" width="96" height="44" rx="3" fill={ACCENT} />
      <rect x="150" y="86" width="60" height="18" rx="3" />
      <path d="M160 92v18M200 92v18" strokeWidth={2} />
      <path d="M120 150h120" strokeWidth={2} />
    </g>
  ),
  bolt: (
    <g fill={METAL} {...base}>
      <path d="M92 96h176v22H92z" />
      <path d="M92 96v22M118 96v22M144 96v22M170 96v22M196 96v22M222 96v22M248 96v22" strokeWidth={1.6} />
      <path d="M150 118h60v44h-60z" fill={ACCENT} />
      <path d="M150 140h60M170 118v44M190 118v44" strokeWidth={1.8} />
      <rect x="120" y="162" width="120" height="14" rx="3" />
      <path d="M140 176v10M220 176v10" strokeWidth={4} />
    </g>
  ),
  soldier: (
    <g fill={METAL} {...base}>
      <path d="M110 190h140v14H110z" />
      <path d="M110 60h140v18H110z" />
      <path d="M150 78h60v112h-60z" />
      <path d="M150 78h60M150 190h60" strokeWidth={1.4} />
      <path d="M150 110h60M150 150h60" stroke={ACCENT} strokeWidth={4} />
      <path d="M126 78v112M234 78v112" strokeWidth={3} />
    </g>
  ),
  brace: (
    <g fill="none" stroke={EDGE} strokeWidth={2.4} strokeLinejoin="round">
      <path d="M96 206h132M96 206 232 64" />
      <path d="M96 206l48-12M210 84l22-20" stroke={ACCENT} strokeWidth={5} />
      <rect x="86" y="198" width="20" height="14" fill={METAL} />
      <rect x="224" y="56" width="20" height="14" fill={METAL} />
      <path d="M136 178v-24m40 0V130" strokeWidth={2} />
    </g>
  )
};

export const ART_KINDS = Object.keys(SHAPES) as ArtKind[];

export function MaharArt({
  code,
  kind,
  angle = 0,
  className,
  showLabels = true
}: {
  code: string;
  kind?: string;
  angle?: number;
  className?: string;
  showLabels?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const shape = (kind && (SHAPES[kind as ArtKind] ? (kind as ArtKind) : null)) || 'jack';
  return (
    <span className={cn('block overflow-hidden', className)}>
      <svg viewBox="0 0 360 270" role="img" aria-label={`نقشه فنی ${code}`} className="block h-full w-full">
      <defs>
        <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={ACCENT} stopOpacity="0.16" />
          <stop offset="1" stopColor={ACCENT} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="360" height="270" fill={`url(#${id}-sheen)`} opacity="0.6" />
      <g stroke={EDGE} strokeWidth="1" strokeDasharray="3 6" opacity="0.55">
        <path d="M52 226h256M52 236h256M64 48v178m232-178v178" fill="none" />
        <path d="M48 48h-10m10 178h-10m256-178h10m-10 178h10" fill="none" />
      </g>
      <ellipse cx="180" cy="226" rx="100" ry="10" fill={EDGE} opacity="0.12" />
      <g transform={`rotate(${angle} 180 135)`}>{SHAPES[shape]}</g>
      {showLabels ? (
        <>
          <text x="60" y="32" fontFamily="ui-monospace, monospace" fontSize="9" letterSpacing="1.5" fill={EDGE} opacity="0.8">
            MAHAR / {code}
          </text>
          <text x="292" y="246" fontFamily="ui-monospace, monospace" fontSize="9" letterSpacing="1" fill={EDGE} opacity="0.8" textAnchor="end">
            FIG. {code}
          </text>
        </>
      ) : null}
    </svg>
    </span>
  );
}

'use client';

// Crisp, bold custom SVG icons for the 6 Nam Tao Pu Pla symbols (vibrant on a 390px phone).
export const SYMBOL_COLORS = {
  gourd: { bg: '#f59e0b', ring: '#fde68a' },
  crab: { bg: '#ef4444', ring: '#fecaca' },
  fish: { bg: '#0ea5e9', ring: '#bae6fd' },
  tiger: { bg: '#f97316', ring: '#fed7aa' },
  chicken: { bg: '#eab308', ring: '#fef08a' },
  prawn: { bg: '#ec4899', ring: '#fbcfe8' },
};

export default function SymbolIcon({ symbol, size = 64, className = '' }) {
  const p = { width: size, height: size, viewBox: '0 0 64 64', className: `ntp-icon ${className}`, 'aria-hidden': true, 'data-symbol-icon': symbol };
  switch (symbol) {
    case 'gourd':
      return (
        <svg {...p}>
          <path d="M32 12c-2-5 2-8 6-8" fill="none" stroke="#3f6212" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M36 8c4-3 9-2 10 2-4 2-8 2-10-2z" fill="#65a30d" stroke="#365314" strokeWidth="1.4" />
          <path d="M32 12c-6 0-9 4-8 8 1 3 3 4 3 6-6 2-11 7-11 15 0 9 7 16 16 16s16-7 16-16c0-8-5-13-11-15 0-2 2-3 3-6 1-4-2-8-8-8z" fill="#fbbf24" stroke="#78350f" strokeWidth="2.4" strokeLinejoin="round" />
          <ellipse cx="26" cy="40" rx="4" ry="7" fill="#fef3c7" opacity="0.75" />
          <path d="M27 14c-2 2-2 5-1 7" stroke="#b45309" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'crab':
      return (
        <svg {...p}>
          <path d="M14 34L6 28M14 40L5 40M50 34l8-6M50 40h9M18 46l-7 7M46 46l7 7" stroke="#991b1b" strokeWidth="3.4" strokeLinecap="round" />
          <ellipse cx="32" cy="38" rx="17" ry="12" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2.4" />
          <path d="M13 22c-4-6 2-12 7-8 2 2 2 5 0 7l-3 3z" fill="#f87171" stroke="#7f1d1d" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M51 22c4-6-2-12-7-8-2 2-2 5 0 7l3 3z" fill="#f87171" stroke="#7f1d1d" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M20 24l3 5M44 24l-3 5" stroke="#7f1d1d" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="26" cy="24" r="4" fill="#fff" stroke="#7f1d1d" strokeWidth="1.8" />
          <circle cx="38" cy="24" r="4" fill="#fff" stroke="#7f1d1d" strokeWidth="1.8" />
          <circle cx="26.5" cy="24.5" r="1.8" fill="#111" />
          <circle cx="38.5" cy="24.5" r="1.8" fill="#111" />
          <path d="M27 41c3 2 7 2 10 0" stroke="#7f1d1d" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'fish':
      return (
        <svg {...p}>
          <path d="M46 32l12-11v22z" fill="#0284c7" stroke="#0c4a6e" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M8 32c6-12 18-17 28-14 7 2 11 8 11 14s-4 12-11 14C26 49 14 44 8 32z" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M26 18c2-6 8-8 12-6-2 4-5 6-8 7z" fill="#0ea5e9" stroke="#0c4a6e" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M28 30c4 3 4 7 0 10" stroke="#0369a1" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="17" cy="29" r="3.4" fill="#fff" stroke="#0c4a6e" strokeWidth="1.6" />
          <circle cx="16.4" cy="29.2" r="1.6" fill="#111" />
          <path d="M8 34c2 1 4 1 5 0" stroke="#0c4a6e" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'tiger':
      return (
        <svg {...p}>
          <path d="M14 22L11 8l12 7zM50 22l3-14-12 7z" fill="#fb923c" stroke="#7c2d12" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="32" cy="35" r="22" fill="#fb923c" stroke="#7c2d12" strokeWidth="2.4" />
          <path d="M32 14v7M22 17l3 6M42 17l-3 6M11 34h7M53 34h-7" stroke="#431407" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="32" cy="43" rx="11" ry="8" fill="#fff7ed" />
          <circle cx="24" cy="33" r="3" fill="#111" />
          <circle cx="40" cy="33" r="3" fill="#111" />
          <path d="M29 40h6l-3 3.5z" fill="#9f1239" />
          <path d="M32 43.5v2M32 45.5c-2 2-4 1-5 0M32 45.5c2 2 4 1 5 0" stroke="#431407" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'chicken':
      return (
        <svg {...p}>
          <path d="M44 40c8-4 12-12 10-20-4 4-7 6-11 7" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="30" cy="40" rx="18" ry="14" fill="#fde047" stroke="#854d0e" strokeWidth="2.4" />
          <circle cx="25" cy="24" r="11" fill="#fef08a" stroke="#854d0e" strokeWidth="2.2" />
          <path d="M20 14c0-5 4-6 5-2 1-5 6-4 5 1 3-3 6 1 3 4z" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M14 25l-8 3 8 3z" fill="#f97316" stroke="#7c2d12" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M17 31c-2 3-1 6 1 7 2-1 3-4 1-7z" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.4" />
          <circle cx="22" cy="23" r="2.2" fill="#111" />
          <path d="M26 38c6-4 13-2 15 4-5 4-12 4-15-4z" fill="#facc15" stroke="#854d0e" strokeWidth="1.8" />
          <path d="M26 54v5M34 54v5" stroke="#c2410c" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'prawn':
    default:
      return (
        <svg {...p}>
          <path d="M20 12c-6-4-12-2-15 2M22 14c-2-6-8-8-13-7" stroke="#9d174d" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M18 18c10-6 26-4 32 6 5 9 0 20-10 24-8 3-16-1-18-8" fill="none" stroke="#f472b6" strokeWidth="13" strokeLinecap="round" />
          <path d="M18 18c10-6 26-4 32 6 5 9 0 20-10 24-8 3-16-1-18-8" fill="none" stroke="#9d174d" strokeWidth="15.5" strokeLinecap="round" opacity="0" />
          <path d="M27 17c2 4 2 8 0 11M37 18c2 4 2 9 0 13M46 25c0 4-1 8-4 11M44 39c-3 3-6 5-10 6" stroke="#fce7f3" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M22 40l-8 8 4 2 6-4 0 8 5-1 1-9z" fill="#f9a8d4" stroke="#9d174d" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="20" cy="22" r="3" fill="#fff" stroke="#9d174d" strokeWidth="1.6" />
          <circle cx="19.6" cy="22.2" r="1.4" fill="#111" />
          <path d="M24 30c-2 3-2 6 0 8" stroke="#9d174d" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
  }
}

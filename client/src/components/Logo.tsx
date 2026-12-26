import { brand } from '../brand';

export default function Logo({ size = 34 }: { size?: number }) {
  if (brand.logoUrl) return <img src={brand.logoUrl} alt={brand.name} width={size} height={size} className="brand-mark" />;
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="qg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent-2)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <path d="M20 12l4 6 8-8 8 8 4-6 2 12H18z" fill="url(#qg)" />
      <circle cx="32" cy="38" r="13" fill="none" stroke="url(#qg)" strokeWidth="6" />
      <path d="M38 44l9 9" stroke="url(#qg)" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

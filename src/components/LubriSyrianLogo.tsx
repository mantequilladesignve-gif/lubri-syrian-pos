import React from 'react';

interface DropletMarkProps {
  className?: string;
}

export const LubriSyrianMark: React.FC<DropletMarkProps> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Outer sky-blue ring */}
    <circle cx="32" cy="32" r="30" fill="#FFFFFF" stroke="#38BDF8" strokeWidth="3" />
    {/* Inner cobalt/navy circle */}
    <circle cx="32" cy="32" r="24.5" fill="#1E3A8A" />
    {/* Yellow oil droplet */}
    <path
      d="M32 12.5C32 12.5 46.5 28.5 46.5 39C46.5 47 40 53 32 53C24 53 17.5 47 17.5 39C17.5 28.5 32 12.5 32 12.5Z"
      fill="#FACC15"
      stroke="#FFFFFF"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    {/* Subtle specular crescent inside the oil drop */}
    <path
      d="M27.5 26.5C24.8 31.2 23.2 35.4 23.2 39.2C23.2 43.2 25.4 46.4 28.8 47.8"
      stroke="#1E3A8A"
      strokeWidth="2.2"
      strokeLinecap="round"
      opacity="0.35"
    />
    <path
      d="M36.8 46.5C39.2 45 40.8 42.2 40.8 38.8C40.8 35.8 39.5 32.8 37.6 29.8"
      stroke="#FEF9C3"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

interface FullBrandProps {
  size?: 'sm' | 'md' | 'lg';
  showRif?: boolean;
}

export const LubriSyrianBrand: React.FC<FullBrandProps> = ({ size = 'md', showRif = true }) => {
  const iconSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  const titleClass =
    size === 'sm'
      ? 'text-base font-extrabold tracking-tight'
      : size === 'lg'
        ? 'text-2xl font-extrabold tracking-tight'
        : 'text-lg font-extrabold tracking-tight';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <LubriSyrianMark className={`${iconSize} shrink-0`} />
      <div className="min-w-0 leading-none">
        <div className={`${titleClass} text-slate-900 whitespace-nowrap`}>
          <span className="text-[#1E3A8A]">LUBRI</span>{' '}
          <span className="text-[#1E3A8A] underline decoration-[#FACC15] decoration-2 underline-offset-4">
            SYRIAN
          </span>
        </div>
        {showRif && (
          <div className="mt-1 font-mono text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap">
            RIF: J-29768741-6
          </div>
        )}
      </div>
    </div>
  );
};

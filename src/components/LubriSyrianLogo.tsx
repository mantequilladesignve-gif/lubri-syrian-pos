import React from 'react';

interface DropletMarkProps {
  className?: string;
  monochrome?: boolean;
}

export const LubriSyrianMark: React.FC<DropletMarkProps> = ({
  className = 'w-10 h-10',
  monochrome = false,
}) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle
      cx="32"
      cy="32"
      r="30"
      fill="#FFFFFF"
      stroke={monochrome ? '#000000' : '#38BDF8'}
      strokeWidth={monochrome ? '3.5' : '3'}
    />
    <circle cx="32" cy="32" r="24.5" fill={monochrome ? '#000000' : '#1E3A8A'} />
    <path
      d="M32 12.5C32 12.5 46.5 28.5 46.5 39C46.5 47 40 53 32 53C24 53 17.5 47 17.5 39C17.5 28.5 32 12.5 32 12.5Z"
      fill={monochrome ? '#FFFFFF' : '#FACC15'}
      stroke={monochrome ? '#000000' : '#FFFFFF'}
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M27.5 26.5C24.8 31.2 23.2 35.4 23.2 39.2C23.2 43.2 25.4 46.4 28.8 47.8"
      stroke={monochrome ? '#000000' : '#1E3A8A'}
      strokeWidth="2.2"
      strokeLinecap="round"
      opacity={monochrome ? '0.9' : '0.35'}
    />
    {!monochrome && (
      <path
        d="M36.8 46.5C39.2 45 40.8 42.2 40.8 38.8C40.8 35.8 39.5 32.8 37.6 29.8"
        stroke="#FEF9C3"
        strokeWidth="2"
        strokeLinecap="round"
      />
    )}
  </svg>
);

interface FullBrandProps {
  size?: 'sm' | 'md' | 'lg';
  showRif?: boolean;
  rifTone?: 'dark' | 'light';
}

export const LubriSyrianBrand: React.FC<FullBrandProps> = ({
  size = 'md',
  showRif = true,
  rifTone = 'dark',
}) => {
  const svgWidthClass =
    size === 'sm' ? 'h-10 w-auto' : size === 'lg' ? 'h-16 w-auto' : 'h-12 w-auto';
  const rifClass =
    size === 'sm'
      ? 'text-[10px]'
      : size === 'lg'
        ? 'text-xs'
        : 'text-[11px]';
  const rifColor =
    rifTone === 'light' ? 'text-sky-100' : 'text-slate-600 dark:text-slate-300';

  return (
    <div className="inline-flex flex-col items-end select-none">
      <svg
        viewBox="0 0 360 92"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={svgWidthClass}
        role="img"
        aria-label="LUBRI SYRIAN"
      >
        {/* Outer sky-blue silhouette matching the official sign */}
        <rect x="6" y="21" width="348" height="50" rx="25" fill="#FFFFFF" stroke="#38BDF8" strokeWidth="4" />
        <circle cx="180" cy="46" r="41" fill="#FFFFFF" stroke="#38BDF8" strokeWidth="4" />
        {/* Inner white mask to join wings and center circle cleanly */}
        <rect x="9" y="23" width="342" height="46" rx="23" fill="#FFFFFF" />

        {/* Left wordmark: LUBRI */}
        <text
          x="90"
          y="55"
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans', 'Arial Black', sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="29"
          letterSpacing="0.5"
          fill="#FACC15"
          stroke="#1E3A8A"
          strokeWidth="6"
          paintOrder="stroke fill"
          strokeLinejoin="round"
        >
          LUBRI
        </text>

        {/* Center blue circle & yellow oil droplet */}
        <circle cx="180" cy="46" r="35" fill="#1E3A8A" />
        <path
          d="M180 17C180 17 200 39 200 53.5C200 64.8 191 73 180 73C169 73 160 64.8 160 53.5C160 39 180 17 180 17Z"
          fill="#FACC15"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M174 36C170.2 42.5 168 48.3 168 53.6C168 59.2 171 63.6 175.6 65.5"
          stroke="#1E3A8A"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.35"
        />
        <path
          d="M186.5 64C189.8 61.8 192 58 192 53.2C192 49.2 190.2 45 187.5 41"
          stroke="#FEF9C3"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Right wordmark: SYRIAN */}
        <text
          x="275"
          y="55"
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans', 'Arial Black', sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="27"
          letterSpacing="0.5"
          fill="#FACC15"
          stroke="#1E3A8A"
          strokeWidth="6"
          paintOrder="stroke fill"
          strokeLinejoin="round"
        >
          SYRIAN
        </text>
      </svg>

      {showRif && (
        <div className={`-mt-1 pr-2 font-mono font-semibold tabular-nums whitespace-nowrap ${rifClass} ${rifColor}`}>
          RIF: J-29768741-6
        </div>
      )}
    </div>
  );
};

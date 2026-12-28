import React from 'react';

interface Props {
  size?: number;
  showWordmark?: boolean;
  lightText?: boolean;
}

export const ConnectorsLogo: React.FC<Props> = ({ size = 34, showWordmark = true, lightText = true }) => {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="connGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4F46E5" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill="url(#connGrad)" />
        {/* Interlocking dual-node C mark */}
        <path
          d="M26.5 14.2C24.9 12.2 22.5 11 19.8 11C14.9 11 11 15 11 20C11 25 14.9 29 19.8 29C22.5 29 24.9 27.8 26.5 25.8"
          stroke="white"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle cx="27.5" cy="14" r="3.2" fill="#22D3EE" stroke="white" strokeWidth="1.5" />
        <circle cx="27.5" cy="26" r="3.2" fill="#A5B4FC" stroke="white" strokeWidth="1.5" />
        <circle cx="19.5" cy="20" r="2.6" fill="white" />
      </svg>
      {showWordmark && (
        <span
          className="brand-wordmark"
          style={{
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontWeight: 800,
            fontSize: 18,
            letterSpacing: '-0.03em',
            color: lightText ? '#FFFFFF' : 'var(--text-primary)',
          }}
        >
          Connectors
        </span>
      )}
    </div>
  );
};

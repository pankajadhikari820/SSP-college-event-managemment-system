import React from 'react';

export function SspLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sspShieldGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#312E81" />
          <stop offset="55%" stopColor="#4338CA" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
      </defs>
      <path
        d="M32 4L8 13.5V31C8 46.8 18.4 56.6 32 60C45.6 56.6 56 46.8 56 31V13.5L32 4Z"
        fill="url(#sspShieldGrad)"
        stroke="#D4A017"
        strokeWidth="2.2"
      />
      <path d="M32 14L17 20.5L32 27L47 20.5L32 14Z" fill="#FFFFFF" />
      <path
        d="M23 24.5V30.5C23 32.8 27 34.5 32 34.5C37 34.5 41 32.8 41 30.5V24.5L32 28.5L23 24.5Z"
        fill="#E0E7FF"
      />
      <path d="M45 21.5V29.5" stroke="#D4A017" strokeWidth="2" strokeLinecap="round" />
      <circle cx="45" cy="30.5" r="1.5" fill="#D4A017" />
      <path
        d="M18 39.5C22.5 37.5 27.5 38 32 40.5C36.5 38 41.5 37.5 46 39.5V48.5C41.5 46.8 36.5 47.2 32 49.5C27.5 47.2 22.5 46.8 18 48.5V39.5Z"
        fill="#FFFFFF"
        stroke="#D4A017"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M32 40.5V49.5" stroke="#4F46E5" strokeWidth="1.5" />
      <path d="M25 53H39" stroke="#D4A017" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="25" cy="53" r="1.75" fill="#D4A017" />
      <circle cx="32" cy="53" r="1.75" fill="#FFFFFF" />
      <circle cx="39" cy="53" r="1.75" fill="#D4A017" />
    </svg>
  );
}

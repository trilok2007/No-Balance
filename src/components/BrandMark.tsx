import React from 'react';

export const BrandMark: React.FC<{ className?: string }> = ({
  className = 'w-8 h-8',
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="14" className="fill-slate-900 dark:fill-slate-100" />
    <circle
      cx="32"
      cy="32"
      r="18"
      className="stroke-teal-400 dark:stroke-teal-600"
      strokeWidth="4"
    />
    <line
      x1="20"
      y1="44"
      x2="44"
      y2="20"
      className="stroke-white dark:stroke-slate-900"
      strokeWidth="4"
      strokeLinecap="round"
    />
    <circle cx="44" cy="20" r="3" className="fill-teal-400 dark:fill-teal-600" />
  </svg>
);

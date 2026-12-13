import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatDDMMYYYY } from '../utils/format';

interface DateInputDDMMYYYYProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  className?: string;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Displays the selected date consistently in DD/MM/YYYY format across all browsers/OS locales,
 * while retaining native mobile & desktop date picker behavior and YYYY-MM-DD internal storage.
 */
export const DateInputDDMMYYYY: React.FC<DateInputDDMMYYYYProps> = ({
  value,
  onChange,
  className = '',
  id,
  ariaLabel = 'Select date',
  disabled = false,
  compact = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenPicker = () => {
    if (disabled || !inputRef.current) return;
    try {
      const el = inputRef.current as HTMLInputElement & {
        showPicker?: () => void;
      };
      if (typeof el.showPicker === 'function') {
        el.showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      inputRef.current.focus();
    }
  };

  return (
    <div
      onClick={handleOpenPicker}
      className={`relative flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white cursor-pointer focus-within:ring-2 focus-within:ring-emerald-500/30 focus-within:border-emerald-500 transition-colors ${
        compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-sm'
      } ${disabled ? 'opacity-60 pointer-events-none' : ''} ${className}`}
    >
      <span className="font-mono tabular-nums font-medium select-none">
        {value ? formatDDMMYYYY(value) : 'DD/MM/YYYY'}
      </span>
      <Calendar
        className={`${
          compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
        } text-slate-400 shrink-0 pointer-events-none`}
      />
      <input
        ref={inputRef}
        id={id}
        type="date"
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value) {
            onChange(e.target.value);
          }
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
    </div>
  );
};

import React from 'react';
import { DatePeriodPreset, DateRangeFilter } from '../types/finance';
import { getPresetDateRange } from '../utils/format';
import { DateInputDDMMYYYY } from './DateInputDDMMYYYY';

interface DatePeriodBarProps {
  value: DateRangeFilter;
  onChange: (next: DateRangeFilter) => void;
  extendedPresets?: boolean;
}

const CORE_PRESETS: Array<{ id: DatePeriodPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom' },
];

const EXTENDED_PRESETS: Array<{ id: DatePeriodPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7d' },
  { id: 'last_30_days', label: 'Last 30d' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

export const DatePeriodBar: React.FC<DatePeriodBarProps> = ({
  value,
  onChange,
  extendedPresets = false,
}) => {
  const presets = extendedPresets ? EXTENDED_PRESETS : CORE_PRESETS;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shrink-0">
          {presets.map((p) => {
            const active = value.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  if (p.id === 'custom') {
                    onChange({
                      preset: 'custom',
                      startDate: value.startDate,
                      endDate: value.endDate,
                    });
                  } else {
                    onChange(getPresetDateRange(p.id));
                  }
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {value.preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>From</span>
            <DateInputDDMMYYYY
              compact
              ariaLabel="Start date"
              value={value.startDate}
              onChange={(nextStart) =>
                onChange({
                  preset: 'custom',
                  startDate: nextStart,
                  endDate:
                    value.endDate && nextStart > value.endDate
                      ? nextStart
                      : value.endDate,
                })
              }
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>To</span>
            <DateInputDDMMYYYY
              compact
              ariaLabel="End date"
              value={value.endDate}
              onChange={(nextEnd) =>
                onChange({
                  preset: 'custom',
                  startDate:
                    value.startDate && nextEnd < value.startDate
                      ? nextEnd
                      : value.startDate,
                  endDate: nextEnd,
                })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};

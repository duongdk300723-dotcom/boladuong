import { X } from 'lucide-react';
import React from 'react';
import { parseAndNormalizeTime } from '../utils/dateTime';

interface TimeInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  onValidationError?: (error: string | undefined) => void;
}

export const TimeInput: React.FC<TimeInputProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder = '08:30 hoặc 830',
  error,
  onValidationError,
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;
    onChange(nextValue);
    if (error && onValidationError) {
      if (!nextValue.trim()) {
        onValidationError(undefined);
      } else {
        const parsed = parseAndNormalizeTime(nextValue);
        if (parsed.valid) {
          onValidationError(undefined);
        }
      }
    }
  };

  const handleBlur = () => {
    const trimmed = value.trim();
    if (!trimmed) {
      onChange('');
      onValidationError?.(undefined);
      return;
    }

    const parsed = parseAndNormalizeTime(trimmed);
    if (parsed.valid) {
      onChange(parsed.normalized);
      onValidationError?.(undefined);
    } else {
      onValidationError?.(parsed.error);
    }
  };

  const handleClear = () => {
    onChange('');
    onValidationError?.(undefined);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-xs font-medium text-slate-700 dark:text-slate-300"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`w-full rounded-lg border bg-white px-3 py-2 pr-8 font-mono text-sm tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
            error
              ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20 dark:border-red-500'
              : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/20 dark:border-slate-700 dark:focus:border-blue-500'
          }`}
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={`Xóa ${label.toLowerCase()}`}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
};

import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  X,
} from 'lucide-react';
import React from 'react';
import { PlanningSuggestion, SuggestionSeverity } from '../../types/assistant';

interface PlanningAssistantPanelProps {
  suggestions: PlanningSuggestion[];
  dismissedCount: number;
  onApplySuggestion: (suggestion: PlanningSuggestion) => Promise<void> | void;
  onDismissSuggestion: (suggestionId: string) => void;
  onRestoreDismissed: () => void;
  compact?: boolean;
  onOpenFullAssistant?: () => void;
}

const SEVERITY_LABEL: Record<
  SuggestionSeverity,
  { text: string; textClass: string }
> = {
  urgent: {
    text: 'Ưu tiên cao',
    textClass: 'text-red-600 dark:text-red-400',
  },
  warning: {
    text: 'Cần lưu ý',
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  info: {
    text: 'Đề xuất',
    textClass: 'text-blue-600 dark:text-blue-400',
  },
};

export const PlanningAssistantPanel: React.FC<PlanningAssistantPanelProps> = ({
  suggestions,
  dismissedCount,
  onApplySuggestion,
  onDismissSuggestion,
  onRestoreDismissed,
  compact = false,
  onOpenFullAssistant,
}) => {
  const visibleSuggestions = compact ? suggestions.slice(0, 3) : suggestions;

  return (
    <section
      aria-label="Trợ lý lập kế hoạch"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Trợ lý lập kế hoạch
          </h2>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            ({suggestions.length} gợi ý)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {dismissedCount > 0 && (
            <button
              type="button"
              onClick={onRestoreDismissed}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Khôi phục ({dismissedCount})
            </button>
          )}

          {compact && onOpenFullAssistant && (
            <button
              type="button"
              onClick={onOpenFullAssistant}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Mở trợ lý đầy đủ
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {visibleSuggestions.length === 0 ? (
        <div className="px-5 py-9 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500/80" />
          <p className="mt-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
            Kế hoạch hiện tại đang cân đối
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Không phát hiện lịch trùng, ngày quá tải, công việc tồn đọng hay mục tiêu chậm tiến độ từ dữ liệu hiện có.
          </p>
          {dismissedCount > 0 && (
            <button
              type="button"
              onClick={onRestoreDismissed}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Hiện lại {dismissedCount} gợi ý đã bỏ qua
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {visibleSuggestions.map((item) => {
            const sev = SEVERITY_LABEL[item.severity];
            return (
              <article
                key={item.id}
                data-suggestion-type={item.type}
                className="flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-start"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1 font-semibold ${sev.textClass}`}>
                      {item.severity === 'urgent' && (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      {sev.text}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      {item.typeLabel}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h3>

                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.reason}
                  </p>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {item.evidence}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-1">
                  <button
                    type="button"
                    onClick={() => void onApplySuggestion(item)}
                    title={item.actionDescription}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{item.actionLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDismissSuggestion(item.id)}
                    aria-label={`Bỏ qua gợi ý: ${item.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <X className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">Bỏ qua</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {compact && suggestions.length > 3 && onOpenFullAssistant && (
        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-center dark:border-slate-800 dark:bg-slate-800/40">
          <button
            type="button"
            onClick={onOpenFullAssistant}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            Xem thêm {suggestions.length - 3} đề xuất khác trong Trợ lý lập kế hoạch
          </button>
        </div>
      )}
    </section>
  );
};

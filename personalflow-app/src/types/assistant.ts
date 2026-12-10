import { NavSection, TaskPriority } from './task';

export type PlanningSuggestionType =
  | 'overloaded_day'
  | 'schedule_conflict'
  | 'due_soon_task'
  | 'priority_recommendation'
  | 'backlog_tasks'
  | 'end_of_day_review'
  | 'tomorrow_plan'
  | 'goal_behind'
  | 'habit_analysis'
  | 'rest_suggestion';

export type SuggestionSeverity = 'info' | 'warning' | 'urgent';

export type SuggestionActionPayload =
  | {
      kind: 'reschedule_tasks_date';
      taskIds: string[];
      targetDateISO: string;
    }
  | {
      kind: 'resolve_conflict_shift';
      taskId: string;
      targetDateISO: string;
      newStartTime: string;
      newEndTime: string;
    }
  | {
      kind: 'prioritize_and_focus_today';
      taskId: string;
      targetDateISO: string;
      priority?: TaskPriority;
      setInProgress?: boolean;
    }
  | {
      kind: 'set_task_in_progress';
      taskId: string;
    }
  | {
      kind: 'complete_habit_today';
      habitId: string;
      dateISO: string;
      nextCount: number;
    }
  | {
      kind: 'set_habit_reminder';
      habitId: string;
      reminderTime: string;
    }
  | {
      kind: 'start_break_mode';
      breakType: 'short_break' | 'long_break';
    }
  | {
      kind: 'navigate';
      section: NavSection;
    };

export interface PlanningSuggestion {
  id: string;
  type: PlanningSuggestionType;
  typeLabel: string;
  severity: SuggestionSeverity;
  title: string;
  reason: string;
  evidence: string;
  actionLabel: string;
  actionDescription: string;
  payload: SuggestionActionPayload;
}

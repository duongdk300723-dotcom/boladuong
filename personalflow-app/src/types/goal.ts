import { TaskPriority } from './task';

export type GoalStatus = 'in_progress' | 'due_soon' | 'behind' | 'completed';

export interface GoalMilestone {
  id: string;
  title: string;
  targetDate: string; // YYYY-MM-DD or ''
  completed: boolean;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  deadline: string; // YYYY-MM-DD or ''
  priority: TaskPriority;
  color: string;
  linkedTaskIds: string[];
  milestones: GoalMilestone[];
  isCompleted: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CreateGoalInput = {
  title: string;
  description?: string;
  startDate: string;
  deadline?: string;
  priority?: TaskPriority;
  color?: string;
  linkedTaskIds?: string[];
  milestones?: GoalMilestone[];
};

export type UpdateGoalInput = Partial<Omit<Goal, 'id' | 'createdAt'>>;

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  in_progress: 'Đang thực hiện',
  due_soon: 'Sắp đến hạn',
  behind: 'Chậm tiến độ',
  completed: 'Đã hoàn thành',
};

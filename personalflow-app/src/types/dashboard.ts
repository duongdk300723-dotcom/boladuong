export type DashboardWidgetId =
  | 'today_overview'
  | 'planning_assistant'
  | 'overdue_tasks'
  | 'today_tasks'
  | 'incomplete_tasks'
  | 'completed_tasks'
  | 'today_schedule'
  | 'due_soon_tasks'
  | 'active_goals'
  | 'today_habits'
  | 'focus_time';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  label: string;
  description: string;
  visible: boolean;
  order: number;
}

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  {
    id: 'today_overview',
    label: 'Chỉ số tổng quan hôm nay',
    description: 'Tóm tắt việc hôm nay, hoàn thành, chưa xong, quá hạn và tập trung',
    visible: true,
    order: 0,
  },
  {
    id: 'planning_assistant',
    label: 'Trợ lý lập kế hoạch',
    description: 'Các đề xuất thông minh dựa trên dữ liệu thực tế',
    visible: true,
    order: 1,
  },
  {
    id: 'overdue_tasks',
    label: 'Công việc quá hạn',
    description: 'Danh sách các đầu việc đã qua hạn chưa hoàn thành',
    visible: true,
    order: 2,
  },
  {
    id: 'today_tasks',
    label: 'Công việc hôm nay',
    description: 'Tất cả công việc được lên lịch cho ngày hôm nay',
    visible: true,
    order: 3,
  },
  {
    id: 'today_schedule',
    label: 'Lịch trình trong ngày',
    description: 'Dòng thời gian các công việc có khung giờ hôm nay',
    visible: true,
    order: 4,
  },
  {
    id: 'due_soon_tasks',
    label: 'Việc sắp đến hạn',
    description: 'Công việc có hạn chót hoặc lịch trong 3 ngày tới',
    visible: true,
    order: 5,
  },
  {
    id: 'incomplete_tasks',
    label: 'Công việc chưa hoàn thành',
    description: 'Các đầu việc còn dang dở cần xử lý',
    visible: true,
    order: 6,
  },
  {
    id: 'completed_tasks',
    label: 'Công việc đã hoàn thành',
    description: 'Các đầu việc đã hoàn tất hôm nay và gần đây',
    visible: true,
    order: 7,
  },
  {
    id: 'active_goals',
    label: 'Mục tiêu đang theo đuổi',
    description: 'Tiến độ thực tế và số nhiệm vụ còn lại của từng mục tiêu',
    visible: true,
    order: 8,
  },
  {
    id: 'today_habits',
    label: 'Thói quen hôm nay',
    description: 'Theo dõi và đánh dấu hoàn thành thói quen trong ngày',
    visible: true,
    order: 9,
  },
  {
    id: 'focus_time',
    label: 'Thời gian tập trung',
    description: 'Tổng thời gian Pomodoro và bấm giờ công việc hôm nay',
    visible: true,
    order: 10,
  },
];

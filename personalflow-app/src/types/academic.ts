export type SemesterStatus = 'upcoming' | 'active' | 'archived';

export interface Semester {
  id: string;
  name: string;
  startDate: string; // Local YYYY-MM-DD
  endDate: string; // Local YYYY-MM-DD
  status: SemesterStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateSemesterInput = {
  name: string;
  startDate: string;
  endDate: string;
  status?: SemesterStatus;
  notes?: string;
};

export type UpdateSemesterInput = Partial<Omit<Semester, 'id' | 'createdAt'>>;

export interface SubjectMaterial {
  id: string;
  title?: string;
  url?: string;
  note?: string;
}

/**
 * Môn học đại học.
 * Toàn bộ các trường mô tả đều là tùy chọn (không bắt buộc nhập).
 * Khi tên môn để trống, giao diện sẽ hiển thị DEFAULT_SUBJECT_DISPLAY_NAME.
 */
export interface Subject {
  id: string;
  semesterId?: string;
  name?: string;
  code?: string;
  lecturer?: string;
  room?: string;
  building?: string;
  color?: string;
  notes?: string;
  onlineUrl?: string;
  materials?: SubjectMaterial[];
  credits?: number;
  createdAt: string;
  updatedAt: string;
}

export type CreateSubjectInput = {
  semesterId?: string;
  name?: string;
  code?: string;
  lecturer?: string;
  room?: string;
  building?: string;
  color?: string;
  notes?: string;
  onlineUrl?: string;
  materials?: SubjectMaterial[];
  credits?: number;
};

export type UpdateSubjectInput = Partial<Omit<Subject, 'id' | 'createdAt'>>;

export type ClassSessionType =
  | 'lecture'
  | 'practice'
  | 'lab'
  | 'seminar'
  | 'online'
  | 'other';

export type WeekPattern = 'all' | 'odd' | 'even';

/**
 * Quy tắc lịch học cố định theo thứ trong tuần trong phạm vi một học kỳ.
 * Hỗ trợ nhiều ca học trong cùng một ngày (nhiều rule cùng weekday khác khung giờ).
 * Trường seriesGroupId liên kết các đoạn quy tắc khi người dùng chỉnh sửa "từ ngày X trở đi"
 * để không làm biến dạng lịch sử các buổi đã diễn ra trước mốc X.
 */
export interface ClassScheduleRule {
  id: string;
  semesterId: string;
  subjectId: string;
  weekday: number; // 0 = Chủ Nhật, 1 = Thứ 2 ... 6 = Thứ 7
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  effectiveFrom: string; // Local YYYY-MM-DD
  effectiveTo: string; // Local YYYY-MM-DD
  weekPattern: WeekPattern;
  seriesGroupId: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateClassScheduleRuleInput = {
  semesterId: string;
  subjectId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  effectiveFrom: string;
  effectiveTo: string;
  weekPattern?: WeekPattern;
  seriesGroupId?: string;
  notes?: string;
};

export type UpdateClassScheduleRuleInput = Partial<
  Omit<ClassScheduleRule, 'id' | 'createdAt'>
>;

export type ClassSessionStatus =
  | 'scheduled'
  | 'modified'
  | 'cancelled'
  | 'makeup';

export type ClassSessionExceptionType =
  | 'rescheduled'
  | 'cancelled'
  | 'makeup'
  | 'adhoc';

/**
 * Ngoại lệ hoặc buổi học phát sinh cho từng buổi cụ thể:
 * - rescheduled: Đổi giờ/ngày/phòng riêng của 1 buổi thuộc rule
 * - cancelled: Hủy 1 buổi học (vẫn giữ lại bản ghi để lưu lịch sử và liên kết học bù)
 * - makeup: Buổi học bù, có thể trỏ tới bản ghi đã hủy qua makeupForExceptionId
 * - adhoc: Buổi học thực tế đơn lẻ (vd: môn chưa có thời khóa biểu tuần)
 */
export interface ClassSessionException {
  id: string;
  ruleId?: string;
  subjectId: string;
  semesterId: string;
  originalDate: string; // Local YYYY-MM-DD (hoặc '' với buổi học bù/lẻ độc lập)
  date: string; // Local YYYY-MM-DD thực tế của buổi học (hoặc ngày bị hủy)
  startTime: string; // HH:MM (24h) hoặc ''
  endTime: string; // HH:MM (24h) hoặc ''
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  status: ClassSessionStatus;
  exceptionType: ClassSessionExceptionType;
  makeupForExceptionId?: string;
  cancelReason?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateClassSessionExceptionInput = {
  ruleId?: string;
  subjectId: string;
  semesterId: string;
  originalDate?: string;
  date: string;
  startTime?: string;
  endTime?: string;
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  status: ClassSessionStatus;
  exceptionType: ClassSessionExceptionType;
  makeupForExceptionId?: string;
  cancelReason?: string;
  notes?: string;
};

export type UpdateClassSessionExceptionInput = Partial<
  Omit<ClassSessionException, 'id' | 'createdAt'>
>;

export type ScheduleEditScope = 'single' | 'from_date' | 'all';

/**
 * Đối tượng buổi học đã được chiếu ra theo ngày thực tế để hiển thị trên Lịch chính
 * và phục vụ Trợ lý lập kế hoạch (không lưu thành Task).
 */
export interface ProjectedClassSession {
  projectionId: string;
  ruleId?: string;
  exceptionId?: string;
  semesterId: string;
  subjectId: string;
  date: string; // Local YYYY-MM-DD
  originalDate: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  room: string;
  building: string;
  sessionType: ClassSessionType;
  status: ClassSessionStatus;
  isCancelled: boolean;
  isMakeup: boolean;
  isModified: boolean;
  makeupForExceptionId?: string;
  cancelReason?: string;
  notes?: string;
}

export type AcademicTaskType =
  | 'general'
  | 'assignment'
  | 'exam'
  | 'quiz'
  | 'project'
  | 'reading';

export const DEFAULT_SUBJECT_DISPLAY_NAME = 'Môn học chưa đặt tên';
export const DEFAULT_SUBJECT_COLOR = '#2563EB';

export const SEMESTER_STATUS_LABELS: Record<SemesterStatus, string> = {
  upcoming: 'Sắp diễn ra',
  active: 'Đang học',
  archived: 'Đã kết thúc',
};

export const CLASS_SESSION_TYPE_LABELS: Record<ClassSessionType, string> = {
  lecture: 'Lý thuyết',
  practice: 'Thực hành',
  lab: 'Thí nghiệm',
  seminar: 'Thảo luận',
  online: 'Trực tuyến',
  other: 'Khác',
};

export const WEEK_PATTERN_LABELS: Record<WeekPattern, string> = {
  all: 'Mọi tuần',
  odd: 'Tuần lẻ',
  even: 'Tuần chẵn',
};

export const CLASS_SESSION_STATUS_LABELS: Record<ClassSessionStatus, string> = {
  scheduled: 'Theo lịch',
  modified: 'Đã điều chỉnh',
  cancelled: 'Đã hủy',
  makeup: 'Học bù',
};

export const ACADEMIC_TASK_TYPE_LABELS: Record<AcademicTaskType, string> = {
  general: 'Công việc chung',
  assignment: 'Bài tập',
  exam: 'Thi / Kiểm tra lớn',
  quiz: 'Kiểm tra ngắn',
  project: 'Đồ án / Tiểu luận',
  reading: 'Đọc tài liệu',
};

import {
  ClassScheduleRule,
  ClassSessionException,
  ClassSessionExceptionType,
  ClassSessionStatus,
  ClassSessionType,
  ProjectedClassSession,
  Semester,
  Subject,
  WeekPattern,
} from '../types/academic';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^\d{2}:\d{2}$/;

const VALID_SEMESTER_STATUSES = new Set(['upcoming', 'active', 'archived']);
const VALID_WEEK_PATTERNS = new Set<WeekPattern>(['all', 'odd', 'even']);
const VALID_SESSION_STATUSES = new Set<ClassSessionStatus>([
  'scheduled',
  'modified',
  'cancelled',
  'makeup',
]);
const VALID_EXCEPTION_TYPES = new Set<ClassSessionExceptionType>([
  'rescheduled',
  'cancelled',
  'makeup',
  'adhoc',
]);

export interface ISODateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface AcademicValidationIssue {
  code: string;
  entityType: 'date_range' | 'semester' | 'subject' | 'rule' | 'exception';
  entityId?: string;
  field?: string;
  message: string;
}

export interface AcademicValidationResult {
  valid: boolean;
  issues: AcademicValidationIssue[];
}

export class AcademicScheduleValidationError extends Error {
  public readonly issues: AcademicValidationIssue[];

  constructor(message: string, issues: AcademicValidationIssue[] = []) {
    super(message);
    this.name = 'AcademicScheduleValidationError';
    this.issues = issues;
  }
}

export interface AcademicValidationContexts {
  semestersById?: Map<string, Semester>;
  subjectsById?: Map<string, Subject>;
  rulesById?: Map<string, ClassScheduleRule>;
  exceptionsById?: Map<string, ClassSessionException>;
  allExceptionsById?: Map<string, ClassSessionException>;
  existingExceptions?: ClassSessionException[];
  claimedMakeupTargets?: Set<string> | Map<string, string>;
}

export interface ClassSessionConflictPair {
  date: string;
  sessionA: ProjectedClassSession;
  sessionB: ProjectedClassSession;
  overlapStartTime: string;
  overlapEndTime: string;
  overlapMinutes: number;
}

export interface ClassSessionConflictGroup {
  date: string;
  sessions: ProjectedClassSession[];
  startTime: string;
  endTime: string;
}

export interface ClassSessionConflictReport {
  hasConflicts: boolean;
  conflictingSessionIds: Set<string>;
  conflictsBySessionId: Record<string, ClassSessionConflictPair[]>;
  pairs: ClassSessionConflictPair[];
  groups: ClassSessionConflictGroup[];
}

// ============================================================================
// Pure calendar & time helpers (timezone-independent, no UTC shift)
// ============================================================================

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return 0;
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseISODateParts(isoDate: string): ISODateParts | null {
  if (typeof isoDate !== 'string' || !ISO_DATE_REGEX.test(isoDate)) {
    return null;
  }
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  const maxDay = getDaysInMonth(year, month);
  if (maxDay === 0 || day < 1 || day > maxDay) {
    return null;
  }
  return { year, month, day };
}

export function isValidISODate(isoDate: string): boolean {
  return parseISODateParts(isoDate) !== null;
}

export function formatISODateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
}

/**
 * Converts a proleptic Gregorian calendar date to an integer day index
 * relative to 1970-01-01 (day 0 = Thursday). Pure integer arithmetic; zero timezone/DST risk.
 */
export function isoDateToDayNumber(isoDate: string): number | null {
  const parts = parseISODateParts(isoDate);
  if (!parts) return null;

  let y = parts.year;
  const m = parts.month;
  const d = parts.day;
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400; // [0, 399]
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1; // [0, 365]
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy; // [0, 146096]
  return era * 146097 + doe - 719468;
}

export function dayNumberToISODate(dayNumber: number): string {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097; // [0, 146096]
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) /
      365
  ); // [0, 399]
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)); // [0, 365]
  const mp = Math.floor((5 * doy + 2) / 153); // [0, 11]
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1; // [1, 31]
  const m = mp + (mp < 10 ? 3 : -9); // [1, 12]
  y += m <= 2 ? 1 : 0;
  return formatISODateParts(y, m, d);
}

export function addDaysToISODate(isoDate: string, days: number): string | null {
  if (!Number.isInteger(days)) return null;
  const dayNum = isoDateToDayNumber(isoDate);
  if (dayNum === null) return null;
  return dayNumberToISODate(dayNum + days);
}

export function compareISODates(dateA: string, dateB: string): number {
  const issues: AcademicValidationIssue[] = [];
  if (!isValidISODate(dateA)) {
    issues.push({
      code: 'INVALID_ISO_DATE',
      entityType: 'date_range',
      field: 'dateA',
      message: `Ngày so sánh không hợp lệ ("${String(dateA)}"). Yêu cầu định dạng YYYY-MM-DD có đủ 0 ở đầu.`,
    });
  }
  if (!isValidISODate(dateB)) {
    issues.push({
      code: 'INVALID_ISO_DATE',
      entityType: 'date_range',
      field: 'dateB',
      message: `Ngày so sánh không hợp lệ ("${String(dateB)}"). Yêu cầu định dạng YYYY-MM-DD có đủ 0 ở đầu.`,
    });
  }
  if (issues.length > 0) {
    throw new AcademicScheduleValidationError(issues[0].message, issues);
  }
  if (dateA === dateB) return 0;
  return dateA < dateB ? -1 : 1;
}

export function diffDaysBetweenISODates(startDate: string, endDate: string): number | null {
  const startNum = isoDateToDayNumber(startDate);
  const endNum = isoDateToDayNumber(endDate);
  if (startNum === null || endNum === null) return null;
  return endNum - startNum;
}

/**
 * Returns weekday number: 0 = Chủ Nhật, 1 = Thứ 2 ... 6 = Thứ 7.
 */
export function getWeekdayFromISODate(isoDate: string): number | null {
  const dayNum = isoDateToDayNumber(isoDate);
  if (dayNum === null) return null;
  // 1970-01-01 (dayNum = 0) was Thursday (4)
  return (((dayNum + 4) % 7) + 7) % 7;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  if (typeof hhmm !== 'string' || !TIME_HHMM_REGEX.test(hhmm)) {
    return null;
  }
  const hours = Number(hhmm.slice(0, 2));
  const minutes = Number(hhmm.slice(3, 5));
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

export function isValidTimeHHmm(hhmm: string): boolean {
  return parseTimeToMinutes(hhmm) !== null;
}

export function minutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isStartTimeBeforeEndTime(startTime: string, endTime: string): boolean {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null) return false;
  return startMin < endMin;
}

// ============================================================================
// Academic week calculation (based on semester.startDate, NOT ISO week)
// ============================================================================

/**
 * Calculates 1-based academic week number from semesterStartDate.
 * - semesterStartDate .. +6 days => week 1 (odd)
 * - +7 .. +13 days => week 2 (even)
 * Returns null if dates are invalid or targetDate < semesterStartDate.
 */
export function getAcademicWeekNumber(
  semesterStartDate: string,
  targetDate: string
): number | null {
  const diffDays = diffDaysBetweenISODates(semesterStartDate, targetDate);
  if (diffDays === null || diffDays < 0) return null;
  return Math.floor(diffDays / 7) + 1;
}

export function matchesWeekPattern(
  semesterStartDate: string,
  targetDate: string,
  weekPattern: WeekPattern
): boolean {
  const weekNumber = getAcademicWeekNumber(semesterStartDate, targetDate);
  if (weekNumber === null) return false;
  if (weekPattern === 'all') return true;
  if (weekPattern === 'odd') return weekNumber % 2 === 1;
  if (weekPattern === 'even') return weekNumber % 2 === 0;
  return false;
}

// ============================================================================
// Validation helpers
// ============================================================================

export function validateDateRange(
  startDate: string,
  endDate: string,
  entityType: AcademicValidationIssue['entityType'] = 'date_range',
  entityId?: string
): AcademicValidationResult {
  const issues: AcademicValidationIssue[] = [];

  if (!isValidISODate(startDate)) {
    issues.push({
      code: 'INVALID_START_DATE',
      entityType,
      entityId,
      field: 'startDate',
      message: `Ngày bắt đầu không hợp lệ ("${startDate}"). Yêu cầu định dạng YYYY-MM-DD.`,
    });
  }

  if (!isValidISODate(endDate)) {
    issues.push({
      code: 'INVALID_END_DATE',
      entityType,
      entityId,
      field: 'endDate',
      message: `Ngày kết thúc không hợp lệ ("${endDate}"). Yêu cầu định dạng YYYY-MM-DD.`,
    });
  }

  if (issues.length === 0 && startDate > endDate) {
    issues.push({
      code: 'START_AFTER_END_DATE',
      entityType,
      entityId,
      field: 'startDate',
      message: `Ngày bắt đầu (${startDate}) không được lớn hơn ngày kết thúc (${endDate}).`,
    });
  }

  return { valid: issues.length === 0, issues };
}

export function validateTimeRange(
  startTime: string,
  endTime: string,
  entityType: AcademicValidationIssue['entityType'] = 'rule',
  entityId?: string
): AcademicValidationResult {
  const issues: AcademicValidationIssue[] = [];
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);

  if (startMin === null) {
    issues.push({
      code: 'INVALID_START_TIME',
      entityType,
      entityId,
      field: 'startTime',
      message: `Giờ bắt đầu không hợp lệ ("${startTime}"). Yêu cầu định dạng HH:mm (24h).`,
    });
  }

  if (endMin === null) {
    issues.push({
      code: 'INVALID_END_TIME',
      entityType,
      entityId,
      field: 'endTime',
      message: `Giờ kết thúc không hợp lệ ("${endTime}"). Yêu cầu định dạng HH:mm (24h).`,
    });
  }

  if (startMin !== null && endMin !== null && startMin >= endMin) {
    issues.push({
      code: 'START_NOT_BEFORE_END_TIME',
      entityType,
      entityId,
      field: 'startTime',
      message: `Giờ bắt đầu (${startTime}) phải nhỏ hơn giờ kết thúc (${endTime}).`,
    });
  }

  return { valid: issues.length === 0, issues };
}

export function validateSemester(semester: Semester): AcademicValidationResult {
  const issues: AcademicValidationIssue[] = [];

  if (!semester || typeof semester !== 'object') {
    issues.push({
      code: 'INVALID_SEMESTER_OBJECT',
      entityType: 'semester',
      message: 'Dữ liệu học kỳ không hợp lệ.',
    });
    return { valid: false, issues };
  }

  if (typeof semester.id !== 'string' || !semester.id.trim()) {
    issues.push({
      code: 'MISSING_SEMESTER_ID',
      entityType: 'semester',
      field: 'id',
      message: 'Học kỳ thiếu mã định danh (id).',
    });
  }

  if (!VALID_SEMESTER_STATUSES.has(semester.status)) {
    issues.push({
      code: 'INVALID_SEMESTER_STATUS',
      entityType: 'semester',
      entityId: semester.id,
      field: 'status',
      message: `Trạng thái học kỳ không hợp lệ ("${String(semester.status)}").`,
    });
  }

  const rangeCheck = validateDateRange(
    semester.startDate ?? '',
    semester.endDate ?? '',
    'semester',
    semester.id
  );
  issues.push(...rangeCheck.issues);

  return { valid: issues.length === 0, issues };
}

export function validateSubject(
  subject: Subject,
  contexts?: Pick<AcademicValidationContexts, 'semestersById'>
): AcademicValidationResult {
  const issues: AcademicValidationIssue[] = [];

  if (!subject || typeof subject !== 'object') {
    issues.push({
      code: 'INVALID_SUBJECT_OBJECT',
      entityType: 'subject',
      message: 'Dữ liệu môn học không hợp lệ.',
    });
    return { valid: false, issues };
  }

  if (typeof subject.id !== 'string' || !subject.id.trim()) {
    issues.push({
      code: 'MISSING_SUBJECT_ID',
      entityType: 'subject',
      field: 'id',
      message: 'Môn học thiếu mã định danh (id).',
    });
  }

  if (
    subject.semesterId &&
    contexts?.semestersById &&
    !contexts.semestersById.has(subject.semesterId)
  ) {
    issues.push({
      code: 'MISSING_SUBJECT_SEMESTER_REF',
      entityType: 'subject',
      entityId: subject.id,
      field: 'semesterId',
      message: `Môn học "${subject.id}" tham chiếu tới học kỳ không tồn tại ("${subject.semesterId}").`,
    });
  }

  return { valid: issues.length === 0, issues };
}

export function validateClassScheduleRule(
  rule: ClassScheduleRule,
  contexts?: Pick<AcademicValidationContexts, 'semestersById' | 'subjectsById'>
): AcademicValidationResult {
  const issues: AcademicValidationIssue[] = [];

  if (!rule || typeof rule !== 'object') {
    issues.push({
      code: 'INVALID_RULE_OBJECT',
      entityType: 'rule',
      message: 'Dữ liệu quy tắc lịch học không hợp lệ.',
    });
    return { valid: false, issues };
  }

  if (typeof rule.id !== 'string' || !rule.id.trim()) {
    issues.push({
      code: 'MISSING_RULE_ID',
      entityType: 'rule',
      field: 'id',
      message: 'Quy tắc lịch học thiếu mã định danh (id).',
    });
  }

  if (!rule?.semesterId || typeof rule.semesterId !== 'string' || !rule.semesterId.trim()) {
    issues.push({
      code: 'MISSING_RULE_SEMESTER_ID',
      entityType: 'rule',
      entityId: rule?.id,
      field: 'semesterId',
      message: 'Quy tắc lịch học thiếu semesterId.',
    });
  } else if (contexts?.semestersById) {
    const semester = contexts.semestersById.get(rule.semesterId);
    if (!semester) {
      issues.push({
        code: 'RULE_SEMESTER_NOT_FOUND',
        entityType: 'rule',
        entityId: rule.id,
        field: 'semesterId',
        message: `Quy tắc "${rule.id}" tham chiếu tới học kỳ không tồn tại ("${rule.semesterId}").`,
      });
    } else if (!validateSemester(semester).valid) {
      issues.push({
        code: 'RULE_SEMESTER_INVALID',
        entityType: 'rule',
        entityId: rule.id,
        field: 'semesterId',
        message: `Quy tắc "${rule.id}" thuộc học kỳ không hợp lệ ("${rule.semesterId}").`,
      });
    }
  }

  if (!rule?.subjectId || typeof rule.subjectId !== 'string' || !rule.subjectId.trim()) {
    issues.push({
      code: 'MISSING_RULE_SUBJECT_ID',
      entityType: 'rule',
      entityId: rule?.id,
      field: 'subjectId',
      message: 'Quy tắc lịch học thiếu subjectId.',
    });
  } else if (contexts?.subjectsById) {
    const subject = contexts.subjectsById.get(rule.subjectId);
    if (!subject) {
      issues.push({
        code: 'RULE_SUBJECT_NOT_FOUND',
        entityType: 'rule',
        entityId: rule.id,
        field: 'subjectId',
        message: `Quy tắc "${rule.id}" tham chiếu tới môn học không tồn tại ("${rule.subjectId}").`,
      });
    } else if (
      subject.semesterId &&
      rule.semesterId &&
      subject.semesterId !== rule.semesterId
    ) {
      issues.push({
        code: 'RULE_SUBJECT_SEMESTER_MISMATCH',
        entityType: 'rule',
        entityId: rule.id,
        field: 'subjectId',
        message: `Môn học "${subject.id}" thuộc học kỳ "${subject.semesterId}", không khớp với học kỳ "${rule.semesterId}" của quy tắc.`,
      });
    }
  }

  if (!Number.isInteger(rule?.weekday) || rule.weekday < 0 || rule.weekday > 6) {
    issues.push({
      code: 'INVALID_WEEKDAY',
      entityType: 'rule',
      entityId: rule?.id,
      field: 'weekday',
      message: `Giá trị weekday không hợp lệ (${String(rule?.weekday)}). Yêu cầu số nguyên từ 0 đến 6.`,
    });
  }

  if (!VALID_WEEK_PATTERNS.has(rule?.weekPattern)) {
    issues.push({
      code: 'INVALID_WEEK_PATTERN',
      entityType: 'rule',
      entityId: rule?.id,
      field: 'weekPattern',
      message: `Kiểu lặp tuần không hợp lệ ("${String(rule?.weekPattern)}").`,
    });
  }

  const timeCheck = validateTimeRange(
    rule?.startTime ?? '',
    rule?.endTime ?? '',
    'rule',
    rule?.id
  );
  issues.push(...timeCheck.issues);

  const effectiveCheck = validateDateRange(
    rule?.effectiveFrom ?? '',
    rule?.effectiveTo ?? '',
    'rule',
    rule?.id
  );
  for (const issue of effectiveCheck.issues) {
    issues.push({
      ...issue,
      code:
        issue.code === 'START_AFTER_END_DATE'
          ? 'EFFECTIVE_FROM_AFTER_TO'
          : issue.code === 'INVALID_START_DATE'
          ? 'INVALID_EFFECTIVE_FROM'
          : 'INVALID_EFFECTIVE_TO',
      field:
        issue.field === 'startDate' ? 'effectiveFrom' : 'effectiveTo',
      message:
        issue.code === 'START_AFTER_END_DATE'
          ? `effectiveFrom (${rule.effectiveFrom}) không được lớn hơn effectiveTo (${rule.effectiveTo}).`
          : issue.message,
    });
  }

  return { valid: issues.length === 0, issues };
}

function isConsistentExceptionStatusAndType(
  exceptionType: ClassSessionExceptionType,
  status: ClassSessionStatus
): boolean {
  switch (exceptionType) {
    case 'rescheduled':
      return status === 'modified';
    case 'cancelled':
      return status === 'cancelled';
    case 'makeup':
      return status === 'makeup';
    case 'adhoc':
      return status === 'scheduled' || status === 'modified';
    default:
      return false;
  }
}

export function validateClassSessionException(
  exception: ClassSessionException,
  contexts?: AcademicValidationContexts
): AcademicValidationResult {
  const issues: AcademicValidationIssue[] = [];

  if (!exception || typeof exception !== 'object') {
    issues.push({
      code: 'INVALID_EXCEPTION_OBJECT',
      entityType: 'exception',
      message: 'Dữ liệu ngoại lệ lịch học không hợp lệ.',
    });
    return { valid: false, issues };
  }

  if (typeof exception.id !== 'string' || !exception.id.trim()) {
    issues.push({
      code: 'MISSING_EXCEPTION_ID',
      entityType: 'exception',
      field: 'id',
      message: 'Ngoại lệ lịch học thiếu mã định danh (id).',
    });
  }

  if (!VALID_EXCEPTION_TYPES.has(exception.exceptionType)) {
    issues.push({
      code: 'INVALID_EXCEPTION_TYPE',
      entityType: 'exception',
      entityId: exception.id,
      field: 'exceptionType',
      message: `Loại ngoại lệ không hợp lệ ("${String(exception.exceptionType)}").`,
    });
  }

  if (!VALID_SESSION_STATUSES.has(exception.status)) {
    issues.push({
      code: 'INVALID_EXCEPTION_STATUS',
      entityType: 'exception',
      entityId: exception.id,
      field: 'status',
      message: `Trạng thái ngoại lệ không hợp lệ ("${String(exception.status)}").`,
    });
  }

  if (
    VALID_EXCEPTION_TYPES.has(exception.exceptionType) &&
    VALID_SESSION_STATUSES.has(exception.status) &&
    !isConsistentExceptionStatusAndType(exception.exceptionType, exception.status)
  ) {
    issues.push({
      code: 'CONTRADICTORY_EXCEPTION_STATUS_AND_TYPE',
      entityType: 'exception',
      entityId: exception.id,
      field: 'status',
      message: `Trạng thái "${exception.status}" mâu thuẫn với loại ngoại lệ "${exception.exceptionType}".`,
    });
  }

  let resolvedValidSemester: Semester | undefined;

  if (
    !exception.semesterId ||
    typeof exception.semesterId !== 'string' ||
    !exception.semesterId.trim()
  ) {
    issues.push({
      code: 'MISSING_EXCEPTION_SEMESTER_ID',
      entityType: 'exception',
      entityId: exception.id,
      field: 'semesterId',
      message: 'Ngoại lệ lịch học thiếu semesterId.',
    });
  } else if (contexts?.semestersById) {
    const semester = contexts.semestersById.get(exception.semesterId);
    if (!semester) {
      issues.push({
        code: 'EXCEPTION_SEMESTER_NOT_FOUND',
        entityType: 'exception',
        entityId: exception.id,
        field: 'semesterId',
        message: `Ngoại lệ "${exception.id}" tham chiếu tới học kỳ không tồn tại ("${exception.semesterId}").`,
      });
    } else if (!validateSemester(semester).valid) {
      issues.push({
        code: 'EXCEPTION_SEMESTER_INVALID',
        entityType: 'exception',
        entityId: exception.id,
        field: 'semesterId',
        message: `Ngoại lệ "${exception.id}" thuộc học kỳ không hợp lệ ("${exception.semesterId}").`,
      });
    } else {
      resolvedValidSemester = semester;
    }
  }

  if (
    !exception.subjectId ||
    typeof exception.subjectId !== 'string' ||
    !exception.subjectId.trim()
  ) {
    issues.push({
      code: 'MISSING_EXCEPTION_SUBJECT_ID',
      entityType: 'exception',
      entityId: exception.id,
      field: 'subjectId',
      message: 'Ngoại lệ lịch học thiếu subjectId.',
    });
  } else if (contexts?.subjectsById) {
    const subject = contexts.subjectsById.get(exception.subjectId);
    if (!subject) {
      issues.push({
        code: 'EXCEPTION_SUBJECT_NOT_FOUND',
        entityType: 'exception',
        entityId: exception.id,
        field: 'subjectId',
        message: `Ngoại lệ "${exception.id}" tham chiếu tới môn học không tồn tại ("${exception.subjectId}").`,
      });
    } else if (
      subject.semesterId &&
      exception.semesterId &&
      subject.semesterId !== exception.semesterId
    ) {
      issues.push({
        code: 'EXCEPTION_SUBJECT_SEMESTER_MISMATCH',
        entityType: 'exception',
        entityId: exception.id,
        field: 'subjectId',
        message: `Môn học "${subject.id}" thuộc học kỳ "${subject.semesterId}", không khớp với học kỳ "${exception.semesterId}" của ngoại lệ.`,
      });
    }
  }

  if (exception.ruleId && contexts?.rulesById) {
    const rule = contexts.rulesById.get(exception.ruleId);
    if (!rule) {
      issues.push({
        code: 'EXCEPTION_RULE_NOT_FOUND',
        entityType: 'exception',
        entityId: exception.id,
        field: 'ruleId',
        message: `Ngoại lệ "${exception.id}" tham chiếu tới quy tắc không tồn tại ("${exception.ruleId}").`,
      });
    } else {
      if (rule.semesterId !== exception.semesterId) {
        issues.push({
          code: 'EXCEPTION_RULE_SEMESTER_MISMATCH',
          entityType: 'exception',
          entityId: exception.id,
          field: 'ruleId',
          message: `Ngoại lệ "${exception.id}" có semesterId không khớp với quy tắc "${rule.id}".`,
        });
      }
      if (rule.subjectId !== exception.subjectId) {
        issues.push({
          code: 'EXCEPTION_RULE_SUBJECT_MISMATCH',
          entityType: 'exception',
          entityId: exception.id,
          field: 'ruleId',
          message: `Ngoại lệ "${exception.id}" có subjectId không khớp với quy tắc "${rule.id}".`,
        });
      }
    }
  }

  const isDateValid = isValidISODate(exception.date ?? '');
  if (!isDateValid) {
    issues.push({
      code: 'INVALID_EXCEPTION_DATE',
      entityType: 'exception',
      entityId: exception.id,
      field: 'date',
      message: `Ngày của ngoại lệ không hợp lệ ("${String(exception.date)}"). Yêu cầu YYYY-MM-DD.`,
    });
  } else if (
    resolvedValidSemester &&
    (exception.date < resolvedValidSemester.startDate ||
      exception.date > resolvedValidSemester.endDate)
  ) {
    issues.push({
      code: 'EXCEPTION_DATE_OUTSIDE_SEMESTER',
      entityType: 'exception',
      entityId: exception.id,
      field: 'date',
      message: `Ngày của ngoại lệ (${exception.date}) nằm ngoài phạm vi học kỳ "${resolvedValidSemester.id}" (${resolvedValidSemester.startDate} đến ${resolvedValidSemester.endDate}).`,
    });
  }

  const requiresRuleOverrideDate =
    exception.exceptionType === 'rescheduled' ||
    exception.exceptionType === 'cancelled';

  if (requiresRuleOverrideDate) {
    if (!exception.ruleId || !exception.ruleId.trim()) {
      issues.push({
        code: 'MISSING_RULE_ID_FOR_OVERRIDE',
        entityType: 'exception',
        entityId: exception.id,
        field: 'ruleId',
        message: `Ngoại lệ "${exception.exceptionType}" bắt buộc phải liên kết với ruleId.`,
      });
    }
    if (!isValidISODate(exception.originalDate ?? '')) {
      issues.push({
        code: 'INVALID_ORIGINAL_DATE',
        entityType: 'exception',
        entityId: exception.id,
        field: 'originalDate',
        message: `Ngoại lệ "${exception.exceptionType}" phải có originalDate hợp lệ (YYYY-MM-DD).`,
      });
    } else if (
      resolvedValidSemester &&
      (exception.originalDate < resolvedValidSemester.startDate ||
        exception.originalDate > resolvedValidSemester.endDate)
    ) {
      issues.push({
        code: 'ORIGINAL_DATE_OUTSIDE_SEMESTER',
        entityType: 'exception',
        entityId: exception.id,
        field: 'originalDate',
        message: `Ngày gốc của ngoại lệ (${exception.originalDate}) nằm ngoài phạm vi học kỳ "${resolvedValidSemester.id}" (${resolvedValidSemester.startDate} đến ${resolvedValidSemester.endDate}).`,
      });
    }
  } else if (exception.originalDate && !isValidISODate(exception.originalDate)) {
    issues.push({
      code: 'INVALID_ORIGINAL_DATE',
      entityType: 'exception',
      entityId: exception.id,
      field: 'originalDate',
      message: `originalDate không hợp lệ ("${exception.originalDate}"). Yêu cầu YYYY-MM-DD hoặc chuỗi rỗng.`,
    });
  }

  if (exception.exceptionType === 'cancelled') {
    const hasStart = Boolean(exception.startTime);
    const hasEnd = Boolean(exception.endTime);
    if (hasStart || hasEnd) {
      if (!hasStart || !hasEnd) {
        issues.push({
          code: 'INCOMPLETE_CANCELLED_TIME',
          entityType: 'exception',
          entityId: exception.id,
          field: hasStart ? 'endTime' : 'startTime',
          message: 'Nếu nhập giờ cho buổi bị hủy, cần nhập đủ cả startTime và endTime hợp lệ.',
        });
      } else {
        issues.push(
          ...validateTimeRange(
            exception.startTime,
            exception.endTime,
            'exception',
            exception.id
          ).issues
        );
      }
    }
  } else {
    issues.push(
      ...validateTimeRange(
        exception.startTime ?? '',
        exception.endTime ?? '',
        'exception',
        exception.id
      ).issues
    );
  }

  if (exception.exceptionType === 'makeup') {
    if (
      !exception.makeupForExceptionId ||
      typeof exception.makeupForExceptionId !== 'string' ||
      !exception.makeupForExceptionId.trim()
    ) {
      issues.push({
        code: 'MISSING_MAKEUP_TARGET',
        entityType: 'exception',
        entityId: exception.id,
        field: 'makeupForExceptionId',
        message: 'Buổi học bù bắt buộc phải có makeupForExceptionId trỏ tới buổi đã hủy.',
      });
    } else if (exception.makeupForExceptionId === exception.id) {
      issues.push({
        code: 'SELF_MAKEUP_TARGET',
        entityType: 'exception',
        entityId: exception.id,
        field: 'makeupForExceptionId',
        message: 'Buổi học bù không thể tự tham chiếu tới chính nó.',
      });
    } else {
      const targetId = exception.makeupForExceptionId;

      if (contexts?.exceptionsById) {
        const validCancelledTarget = contexts.exceptionsById.get(targetId);
        if (!validCancelledTarget) {
          const existsAsInvalid = contexts.allExceptionsById?.has(targetId);
          issues.push({
            code: existsAsInvalid
              ? 'MAKEUP_TARGET_INVALID'
              : 'MAKEUP_TARGET_NOT_FOUND',
            entityType: 'exception',
            entityId: exception.id,
            field: 'makeupForExceptionId',
            message: existsAsInvalid
              ? `Buổi học bù "${exception.id}" tham chiếu tới buổi hủy "${targetId}" không hợp lệ.`
              : `Buổi học bù "${exception.id}" trỏ tới ngoại lệ không tồn tại ("${targetId}").`,
          });
        } else if (
          validCancelledTarget.exceptionType !== 'cancelled' ||
          validCancelledTarget.status !== 'cancelled'
        ) {
          issues.push({
            code: 'MAKEUP_TARGET_NOT_CANCELLED',
            entityType: 'exception',
            entityId: exception.id,
            field: 'makeupForExceptionId',
            message: `Buổi học bù "${exception.id}" phải trỏ tới một buổi học có trạng thái cancelled (hiện tại là "${validCancelledTarget.status}" / "${validCancelledTarget.exceptionType}").`,
          });
        } else if (
          validCancelledTarget.semesterId !== exception.semesterId ||
          validCancelledTarget.subjectId !== exception.subjectId
        ) {
          issues.push({
            code: 'MAKEUP_TARGET_CONTEXT_MISMATCH',
            entityType: 'exception',
            entityId: exception.id,
            field: 'makeupForExceptionId',
            message: `Buổi học bù "${exception.id}" phải cùng môn học và học kỳ với buổi bị hủy "${validCancelledTarget.id}".`,
          });
        }
      }

      const alreadyClaimedInSet =
        contexts?.claimedMakeupTargets instanceof Map
          ? contexts.claimedMakeupTargets.get(targetId)
          : contexts?.claimedMakeupTargets?.has(targetId)
          ? 'existing'
          : undefined;

      const duplicateInExistingList = contexts?.existingExceptions?.find(
        (other) =>
          other &&
          other.id !== exception.id &&
          other.exceptionType === 'makeup' &&
          other.makeupForExceptionId === targetId
      );

      if (alreadyClaimedInSet !== undefined || duplicateInExistingList) {
        issues.push({
          code: 'DUPLICATE_MAKEUP_FOR_CANCELLED_SESSION',
          entityType: 'exception',
          entityId: exception.id,
          field: 'makeupForExceptionId',
          message: `Buổi học bị hủy "${targetId}" đã có buổi học bù liên kết (trùng makeupForExceptionId="${targetId}").`,
        });
      }
    }
  } else if (exception.makeupForExceptionId) {
    issues.push({
      code: 'UNEXPECTED_MAKEUP_TARGET',
      entityType: 'exception',
      entityId: exception.id,
      field: 'makeupForExceptionId',
      message: `Chỉ ngoại lệ loại "makeup" mới được phép đặt makeupForExceptionId.`,
    });
  }

  return { valid: issues.length === 0, issues };
}

function validateInputCollections(
  semesters: Semester[],
  subjects: Subject[],
  rules: ClassScheduleRule[],
  exceptions: ClassSessionException[]
): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = [];

  if (!Array.isArray(semesters)) {
    issues.push({
      code: 'INVALID_SEMESTERS_COLLECTION',
      entityType: 'semester',
      message: 'Danh sách học kỳ (semesters) phải là một mảng hợp lệ.',
    });
  }
  if (!Array.isArray(subjects)) {
    issues.push({
      code: 'INVALID_SUBJECTS_COLLECTION',
      entityType: 'subject',
      message: 'Danh sách môn học (subjects) phải là một mảng hợp lệ.',
    });
  }
  if (!Array.isArray(rules)) {
    issues.push({
      code: 'INVALID_RULES_COLLECTION',
      entityType: 'rule',
      message: 'Danh sách quy tắc lịch học (rules) phải là một mảng hợp lệ.',
    });
  }
  if (!Array.isArray(exceptions)) {
    issues.push({
      code: 'INVALID_EXCEPTIONS_COLLECTION',
      entityType: 'exception',
      message: 'Danh sách ngoại lệ lịch học (exceptions) phải là một mảng hợp lệ.',
    });
  }

  return issues;
}

interface PreparedValidatedDataset {
  issues: AcademicValidationIssue[];
  validSemestersById: Map<string, Semester>;
  validSubjectsById: Map<string, Subject>;
  validRules: ClassScheduleRule[];
  validRulesById: Map<string, ClassScheduleRule>;
  validExceptions: ClassSessionException[];
  validExceptionsById: Map<string, ClassSessionException>;
  overriddenRuleDates: Set<string>;
}

function prepareAndValidateDataset(
  semesters: Semester[],
  subjects: Subject[],
  rules: ClassScheduleRule[],
  exceptions: ClassSessionException[]
): PreparedValidatedDataset {
  const issues: AcademicValidationIssue[] = validateInputCollections(
    semesters,
    subjects,
    rules,
    exceptions
  );

  const safeSemesters = Array.isArray(semesters) ? semesters : [];
  const safeSubjects = Array.isArray(subjects) ? subjects : [];
  const safeRules = Array.isArray(rules) ? rules : [];
  const safeExceptions = Array.isArray(exceptions) ? exceptions : [];

  const seenSemesterIds = new Set<string>();
  const validSemestersById = new Map<string, Semester>();
  for (const sem of safeSemesters) {
    const semRes = validateSemester(sem);
    if (!semRes.valid) {
      issues.push(...semRes.issues);
      continue;
    }
    if (seenSemesterIds.has(sem.id)) {
      issues.push({
        code: 'DUPLICATE_SEMESTER_ID',
        entityType: 'semester',
        entityId: sem.id,
        field: 'id',
        message: `Trùng mã học kỳ "${sem.id}".`,
      });
      continue;
    }
    seenSemesterIds.add(sem.id);
    validSemestersById.set(sem.id, sem);
  }

  const seenSubjectIds = new Set<string>();
  const validSubjectsById = new Map<string, Subject>();
  for (const subj of safeSubjects) {
    const subjRes = validateSubject(subj, { semestersById: validSemestersById });
    if (!subjRes.valid) {
      issues.push(...subjRes.issues);
      continue;
    }
    if (seenSubjectIds.has(subj.id)) {
      issues.push({
        code: 'DUPLICATE_SUBJECT_ID',
        entityType: 'subject',
        entityId: subj.id,
        field: 'id',
        message: `Trùng mã môn học "${subj.id}".`,
      });
      continue;
    }
    seenSubjectIds.add(subj.id);
    validSubjectsById.set(subj.id, subj);
  }

  const seenRuleIds = new Set<string>();
  const validRules: ClassScheduleRule[] = [];
  const validRulesById = new Map<string, ClassScheduleRule>();
  for (const rule of safeRules) {
    const ruleRes = validateClassScheduleRule(rule, {
      semestersById: validSemestersById,
      subjectsById: validSubjectsById,
    });
    if (!ruleRes.valid) {
      issues.push(...ruleRes.issues);
      continue;
    }
    if (seenRuleIds.has(rule.id)) {
      issues.push({
        code: 'DUPLICATE_RULE_ID',
        entityType: 'rule',
        entityId: rule.id,
        field: 'id',
        message: `Trùng mã quy tắc lịch học "${rule.id}".`,
      });
      continue;
    }
    seenRuleIds.add(rule.id);
    validRules.push(rule);
    validRulesById.set(rule.id, rule);
  }

  const allExceptionsById = new Map<string, ClassSessionException>();
  const seenExceptionIds = new Set<string>();
  const uniqueExceptions: ClassSessionException[] = [];

  for (const exc of safeExceptions) {
    if (!exc || typeof exc !== 'object') {
      issues.push({
        code: 'INVALID_EXCEPTION_OBJECT',
        entityType: 'exception',
        message: 'Dữ liệu ngoại lệ lịch học không hợp lệ.',
      });
      continue;
    }
    if (typeof exc.id === 'string' && exc.id.trim()) {
      if (seenExceptionIds.has(exc.id)) {
        issues.push({
          code: 'DUPLICATE_EXCEPTION_ID',
          entityType: 'exception',
          entityId: exc.id,
          field: 'id',
          message: `Trùng mã ngoại lệ "${exc.id}".`,
        });
        continue;
      }
      seenExceptionIds.add(exc.id);
      allExceptionsById.set(exc.id, exc);
    }
    uniqueExceptions.push(exc);
  }

  // Pass 1: Validate non-makeup exceptions first so validExceptionsById and overriddenRuleDates
  // strictly contain ONLY validated records (invalid records never suppress rule occurrences
  // and never act as valid cancelled targets for makeup sessions).
  const validExceptions: ClassSessionException[] = [];
  const validExceptionsById = new Map<string, ClassSessionException>();
  const overriddenRuleDates = new Set<string>();
  const makeupCandidates: ClassSessionException[] = [];

  for (const exc of uniqueExceptions) {
    if (exc.exceptionType === 'makeup') {
      makeupCandidates.push(exc);
      continue;
    }

    const excRes = validateClassSessionException(exc, {
      semestersById: validSemestersById,
      subjectsById: validSubjectsById,
      rulesById: validRulesById,
    });

    if (!excRes.valid) {
      issues.push(...excRes.issues);
      continue;
    }

    if (
      (exc.exceptionType === 'rescheduled' || exc.exceptionType === 'cancelled') &&
      exc.ruleId &&
      exc.originalDate
    ) {
      const overrideKey = buildOverriddenRuleDateKey(exc.ruleId, exc.originalDate);
      if (overriddenRuleDates.has(overrideKey)) {
        issues.push({
          code: 'DUPLICATE_RULE_DATE_OVERRIDE',
          entityType: 'exception',
          entityId: exc.id,
          field: 'originalDate',
          message: `Tồn tại nhiều ngoại lệ ghi đè cùng một buổi học (ruleId="${exc.ruleId}", originalDate="${exc.originalDate}").`,
        });
        continue;
      }
      overriddenRuleDates.add(overrideKey);
    }

    validExceptions.push(exc);
    validExceptionsById.set(exc.id, exc);
  }

  // Pass 2: Validate makeup exceptions strictly against validExceptionsById (valid cancelled records only)
  // and enforce at most one makeup exception per cancelled session (makeupForExceptionId).
  const claimedMakeupTargets = new Map<string, string>();
  for (const exc of makeupCandidates) {
    const excRes = validateClassSessionException(exc, {
      semestersById: validSemestersById,
      subjectsById: validSubjectsById,
      rulesById: validRulesById,
      exceptionsById: validExceptionsById,
      allExceptionsById,
      claimedMakeupTargets,
    });

    if (!excRes.valid) {
      issues.push(...excRes.issues);
      continue;
    }

    if (exc.makeupForExceptionId) {
      claimedMakeupTargets.set(exc.makeupForExceptionId, exc.id);
    }
    validExceptions.push(exc);
    validExceptionsById.set(exc.id, exc);
  }

  return {
    issues,
    validSemestersById,
    validSubjectsById,
    validRules,
    validRulesById,
    validExceptions,
    validExceptionsById,
    overriddenRuleDates,
  };
}

export function validateAcademicScheduleDataset(
  semesters: Semester[],
  subjects: Subject[],
  rules: ClassScheduleRule[],
  exceptions: ClassSessionException[]
): AcademicValidationResult {
  const prepared = prepareAndValidateDataset(
    semesters,
    subjects,
    rules,
    exceptions
  );
  return { valid: prepared.issues.length === 0, issues: prepared.issues };
}

// ============================================================================
// Schedule projection engine (pure, synchronous, range-clipped)
// ============================================================================

function compareProjectedSessions(
  a: ProjectedClassSession,
  b: ProjectedClassSession
): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.startTime !== b.startTime) return a.startTime < b.startTime ? -1 : 1;
  if (a.endTime !== b.endTime) return a.endTime < b.endTime ? -1 : 1;
  if (a.subjectId !== b.subjectId) return a.subjectId < b.subjectId ? -1 : 1;
  return a.projectionId < b.projectionId
    ? -1
    : a.projectionId > b.projectionId
    ? 1
    : 0;
}

function buildOverriddenRuleDateKey(ruleId: string, originalDate: string): string {
  return `${ruleId}::${originalDate}`;
}

function maxISODate(a: string, b: string): string {
  return a >= b ? a : b;
}

function minISODate(a: string, b: string): string {
  return a <= b ? a : b;
}

export interface ProjectClassSessionsOptions {
  /**
   * When true (default), throws AcademicScheduleValidationError on invalid range or invalid records.
   * When false, skips invalid records and collects issues in projectClassSessionsInRangeWithReport.
   */
  strict?: boolean;
}

export interface ProjectedClassSessionsReport {
  sessions: ProjectedClassSession[];
  issues: AcademicValidationIssue[];
}

export function projectClassSessionsInRangeWithReport(
  startDate: string,
  endDate: string,
  rules: ClassScheduleRule[],
  exceptions: ClassSessionException[],
  subjects: Subject[],
  semesters: Semester[]
): ProjectedClassSessionsReport {
  const rangeCheck = validateDateRange(startDate, endDate);
  const prepared = prepareAndValidateDataset(
    semesters,
    subjects,
    rules,
    exceptions
  );

  const issues: AcademicValidationIssue[] = [
    ...rangeCheck.issues,
    ...prepared.issues,
  ];

  if (!rangeCheck.valid) {
    return { sessions: [], issues };
  }

  const {
    validSemestersById,
    validSubjectsById,
    validRules,
    validRulesById,
    validExceptions,
    overriddenRuleDates,
  } = prepared;

  const projected: ProjectedClassSession[] = [];

  // 1. Project recurring sessions clipped tightly to [startDate..endDate] ∩ semester ∩ rule effective range
  for (const rule of validRules) {
    const semester = validSemestersById.get(rule.semesterId);
    const subject = validSubjectsById.get(rule.subjectId);
    if (!semester || !subject) continue;

    const clipStart = maxISODate(
      startDate,
      maxISODate(semester.startDate, rule.effectiveFrom)
    );
    const clipEnd = minISODate(
      endDate,
      minISODate(semester.endDate, rule.effectiveTo)
    );

    if (clipStart > clipEnd) continue;

    const clipStartDay = isoDateToDayNumber(clipStart);
    const clipEndDay = isoDateToDayNumber(clipEnd);
    const clipStartWeekday = getWeekdayFromISODate(clipStart);

    if (clipStartDay === null || clipEndDay === null || clipStartWeekday === null) {
      continue;
    }

    const offsetToWeekday = (rule.weekday - clipStartWeekday + 7) % 7;
    let cursorDay = clipStartDay + offsetToWeekday;

    const resolvedRoom = rule.roomOverride ?? subject.room ?? '';
    const resolvedBuilding = rule.buildingOverride ?? subject.building ?? '';
    const resolvedSessionType: ClassSessionType = rule.sessionType ?? 'lecture';

    while (cursorDay <= clipEndDay) {
      const sessionDate = dayNumberToISODate(cursorDay);
      cursorDay += 7;

      if (!matchesWeekPattern(semester.startDate, sessionDate, rule.weekPattern)) {
        continue;
      }

      if (overriddenRuleDates.has(buildOverriddenRuleDateKey(rule.id, sessionDate))) {
        // Suppressed because this rule occurrence has a rescheduled or cancelled exception
        continue;
      }

      projected.push({
        projectionId: `rule:${rule.id}:${sessionDate}`,
        ruleId: rule.id,
        semesterId: rule.semesterId,
        subjectId: rule.subjectId,
        date: sessionDate,
        originalDate: sessionDate,
        startTime: rule.startTime,
        endTime: rule.endTime,
        room: resolvedRoom,
        building: resolvedBuilding,
        sessionType: resolvedSessionType,
        status: 'scheduled',
        isCancelled: false,
        isMakeup: false,
        isModified: false,
        notes: rule.notes,
      });
    }
  }

  // 2. Project exceptions whose target `date` falls within [startDate..endDate] AND semester bounds
  // (Works even if `originalDate` falls outside [startDate..endDate], e.g. cross-month reschedule)
  for (const exc of validExceptions) {
    const semester = validSemestersById.get(exc.semesterId);
    const subject = validSubjectsById.get(exc.subjectId);
    if (!semester || !subject) continue;

    if (exc.date < startDate || exc.date > endDate) continue;
    if (exc.date < semester.startDate || exc.date > semester.endDate) continue;

    const linkedRule = exc.ruleId ? validRulesById.get(exc.ruleId) : undefined;

    const resolvedRoom =
      exc.roomOverride ?? linkedRule?.roomOverride ?? subject.room ?? '';
    const resolvedBuilding =
      exc.buildingOverride ?? linkedRule?.buildingOverride ?? subject.building ?? '';
    const resolvedSessionType: ClassSessionType =
      exc.sessionType ?? linkedRule?.sessionType ?? 'lecture';
    const resolvedStartTime = exc.startTime || linkedRule?.startTime || '';
    const resolvedEndTime = exc.endTime || linkedRule?.endTime || '';

    const isCancelled = exc.exceptionType === 'cancelled' || exc.status === 'cancelled';
    const isMakeup = exc.exceptionType === 'makeup' || exc.status === 'makeup';
    const isModified =
      exc.exceptionType === 'rescheduled' || exc.status === 'modified';

    projected.push({
      projectionId: `exception:${exc.id}:${exc.exceptionType}:${exc.date}`,
      ruleId: exc.ruleId,
      exceptionId: exc.id,
      semesterId: exc.semesterId,
      subjectId: exc.subjectId,
      date: exc.date,
      originalDate: exc.originalDate,
      startTime: resolvedStartTime,
      endTime: resolvedEndTime,
      room: resolvedRoom,
      building: resolvedBuilding,
      sessionType: resolvedSessionType,
      status: exc.status,
      isCancelled,
      isMakeup,
      isModified,
      makeupForExceptionId: exc.makeupForExceptionId,
      cancelReason: exc.cancelReason,
      notes: exc.notes ?? linkedRule?.notes,
    });
  }

  projected.sort(compareProjectedSessions);
  return { sessions: projected, issues };
}

export function projectClassSessionsInRange(
  startDate: string,
  endDate: string,
  rules: ClassScheduleRule[],
  exceptions: ClassSessionException[],
  subjects: Subject[],
  semesters: Semester[],
  options: ProjectClassSessionsOptions = {}
): ProjectedClassSession[] {
  const { strict = true } = options;
  const report = projectClassSessionsInRangeWithReport(
    startDate,
    endDate,
    rules,
    exceptions,
    subjects,
    semesters
  );

  if (strict && report.issues.length > 0) {
    throw new AcademicScheduleValidationError(
      report.issues[0].message,
      report.issues
    );
  }

  return report.sessions;
}

// ============================================================================
// Pure conflict detection for ProjectedClassSession[]
// ============================================================================

interface TimedProjectedSession {
  session: ProjectedClassSession;
  startMin: number;
  endMin: number;
}

export function detectClassSessionConflicts(
  sessions: ProjectedClassSession[]
): ClassSessionConflictReport {
  if (!Array.isArray(sessions)) {
    throw new AcademicScheduleValidationError(
      'Danh sách buổi học (sessions) phải là một mảng hợp lệ.'
    );
  }

  const byDate = new Map<string, TimedProjectedSession[]>();

  for (const session of sessions) {
    if (!session || typeof session !== 'object') continue;
    if (session.isCancelled || session.status === 'cancelled') continue;
    if (!isValidISODate(session.date)) continue;

    const startMin = parseTimeToMinutes(session.startTime);
    const endMin = parseTimeToMinutes(session.endTime);
    if (startMin === null || endMin === null || startMin >= endMin) continue;

    const bucket = byDate.get(session.date);
    const item: TimedProjectedSession = { session, startMin, endMin };
    if (bucket) {
      bucket.push(item);
    } else {
      byDate.set(session.date, [item]);
    }
  }

  const pairs: ClassSessionConflictPair[] = [];
  const groups: ClassSessionConflictGroup[] = [];
  const conflictingSessionIds = new Set<string>();
  const conflictsBySessionId: Record<string, ClassSessionConflictPair[]> = {};

  const sortedDates = Array.from(byDate.keys()).sort();

  for (const date of sortedDates) {
    const items = byDate.get(date)!;
    items.sort(
      (a, b) =>
        a.startMin - b.startMin ||
        a.endMin - b.endMin ||
        compareProjectedSessions(a.session, b.session)
    );

    // 1. Detect all overlapping pairs via [start, end) half-open interval sweep
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (b.startMin >= a.endMin) {
          // Since sorted by startMin, no later session can overlap `a`
          break;
        }
        if (a.session.projectionId === b.session.projectionId) continue;

        const overlapStart = Math.max(a.startMin, b.startMin);
        const overlapEnd = Math.min(a.endMin, b.endMin);
        if (overlapStart >= overlapEnd) continue;

        const pair: ClassSessionConflictPair = {
          date,
          sessionA: a.session,
          sessionB: b.session,
          overlapStartTime: minutesToHHmm(overlapStart),
          overlapEndTime: minutesToHHmm(overlapEnd),
          overlapMinutes: overlapEnd - overlapStart,
        };

        pairs.push(pair);
        conflictingSessionIds.add(a.session.projectionId);
        conflictingSessionIds.add(b.session.projectionId);

        if (!conflictsBySessionId[a.session.projectionId]) {
          conflictsBySessionId[a.session.projectionId] = [];
        }
        conflictsBySessionId[a.session.projectionId].push(pair);

        if (!conflictsBySessionId[b.session.projectionId]) {
          conflictsBySessionId[b.session.projectionId] = [];
        }
        conflictsBySessionId[b.session.projectionId].push(pair);
      }
    }

    // 2. Group connected overlapping clusters (handles 2, 3, or more concurrent sessions)
    let cluster: TimedProjectedSession[] = [];
    let clusterStart = 0;
    let clusterMaxEnd = -1;

    const flushCluster = () => {
      if (cluster.length >= 2) {
        groups.push({
          date,
          sessions: cluster.map((c) => c.session),
          startTime: minutesToHHmm(clusterStart),
          endTime: minutesToHHmm(clusterMaxEnd),
        });
      }
    };

    for (const item of items) {
      if (cluster.length === 0) {
        cluster = [item];
        clusterStart = item.startMin;
        clusterMaxEnd = item.endMin;
      } else if (item.startMin < clusterMaxEnd) {
        cluster.push(item);
        clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
      } else {
        flushCluster();
        cluster = [item];
        clusterStart = item.startMin;
        clusterMaxEnd = item.endMin;
      }
    }
    flushCluster();
  }

  return {
    hasConflicts: pairs.length > 0,
    conflictingSessionIds,
    conflictsBySessionId,
    pairs,
    groups,
  };
}

export function findConflictingClassSessions(
  candidate: {
    projectionId?: string;
    date: string;
    startTime: string;
    endTime: string;
    isCancelled?: boolean;
    status?: ClassSessionStatus;
  },
  existingSessions: ProjectedClassSession[]
): ProjectedClassSession[] {
  if (!candidate || typeof candidate !== 'object') return [];
  if (!Array.isArray(existingSessions)) {
    throw new AcademicScheduleValidationError(
      'Danh sách buổi học (existingSessions) phải là một mảng hợp lệ.'
    );
  }
  if (candidate.isCancelled || candidate.status === 'cancelled') return [];
  if (!isValidISODate(candidate.date)) return [];

  const candStart = parseTimeToMinutes(candidate.startTime);
  const candEnd = parseTimeToMinutes(candidate.endTime);
  if (candStart === null || candEnd === null || candStart >= candEnd) return [];

  return existingSessions.filter((other) => {
    if (!other || typeof other !== 'object') return false;
    if (candidate.projectionId && other.projectionId === candidate.projectionId) {
      return false;
    }
    if (other.isCancelled || other.status === 'cancelled') return false;
    if (other.date !== candidate.date) return false;

    const otherStart = parseTimeToMinutes(other.startTime);
    const otherEnd = parseTimeToMinutes(other.endTime);
    if (otherStart === null || otherEnd === null || otherStart >= otherEnd) {
      return false;
    }

    return candStart < otherEnd && otherStart < candEnd;
  });
}

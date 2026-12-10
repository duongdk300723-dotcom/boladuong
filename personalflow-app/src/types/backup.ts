import {
  ClassScheduleRule,
  ClassSessionException,
  Semester,
  Subject,
} from './academic';
import { FocusSession, TaskTimeLog } from './focus';
import { Goal } from './goal';
import { Habit } from './habit';
import { Note } from './note';
import { Category, Task } from './task';

export const APP_VERSION = '1.5.0';
export const BACKUP_V1_SCHEMA_VERSION = 1;
export const BACKUP_SCHEMA_VERSION = 2;

export interface SettingEntry {
  key: string;
  value: unknown;
}

export interface PersonalFlowBackupData {
  tasks: Task[];
  categories: Category[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
  notes: Note[];
  settings: SettingEntry[];
  semesters: Semester[];
  subjects: Subject[];
  classSchedules: ClassScheduleRule[];
  classExceptions: ClassSessionException[];
}

export interface BackupCounts {
  tasks: number;
  categories: number;
  goals: number;
  habits: number;
  habitLogEntries: number;
  focusSessions: number;
  taskTimeLogs: number;
  notes: number;
  settings: number;
  semesters: number;
  subjects: number;
  classSchedules: number;
  classExceptions: number;
}

export interface PersonalFlowBackupFile {
  app: 'PersonalFlow';
  appVersion: string;
  schemaVersion: number;
  dbVersion: number;
  exportedAt: string;
  checksum: string;
  counts: BackupCounts;
  data: PersonalFlowBackupData;
}

export type BackupConflictEntityType =
  | 'task'
  | 'category'
  | 'goal'
  | 'habit'
  | 'note'
  | 'semester'
  | 'subject'
  | 'classSchedule'
  | 'classException';

export type ConflictResolutionChoice =
  | 'keep_local'
  | 'use_incoming'
  | 'keep_both';

export interface BackupConflictItem {
  conflictKey: string;
  entityType: BackupConflictEntityType;
  entityLabel: string;
  id: string;
  title: string;
  localUpdatedAt: string;
  incomingUpdatedAt: string;
  newerSide: 'local' | 'incoming' | 'equal';
  localSummary: string;
  incomingSummary: string;
  localRecord:
    | Task
    | Category
    | Goal
    | Habit
    | Note
    | Semester
    | Subject
    | ClassScheduleRule
    | ClassSessionException;
  incomingRecord:
    | Task
    | Category
    | Goal
    | Habit
    | Note
    | Semester
    | Subject
    | ClassScheduleRule
    | ClassSessionException;
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  isLegacyFormat: boolean;
  hasAcademicData: boolean;
  checksumStatus: 'valid' | 'missing' | 'mismatch';
  exportedAt: string;
  appVersion: string;
  schemaVersion: number;
  counts: BackupCounts;
  data: PersonalFlowBackupData | null;
}

export interface BackupMergePlan {
  newCounts: BackupCounts;
  unchangedCounts: BackupCounts;
  conflicts: BackupConflictItem[];
  totalNew: number;
  totalUnchanged: number;
  totalConflicts: number;
}

export type BackupImportMode = 'merge' | 'replace';

export interface BackupRestoreSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  counts: BackupCounts;
  data: PersonalFlowBackupData;
}

export interface BackupExecutionResult {
  mode: BackupImportMode;
  added: number;
  updated: number;
  duplicated: number;
  skipped: number;
  conflictsResolved: number;
  snapshotCreatedAt: string;
}

export interface ParsedICSEvent {
  uid: string;
  title: string;
  description: string;
  dueDate: string;
  startTime: string;
  endTime: string;
  isDuplicate: boolean;
  duplicateReason: string | null;
  duplicateTaskId: string | null;
}

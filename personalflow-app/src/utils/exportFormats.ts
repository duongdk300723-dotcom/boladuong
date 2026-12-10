import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { ParsedICSEvent } from '../types/backup';
import { FocusSession, TaskTimeLog } from '../types/focus';
import { Goal } from '../types/goal';
import { Habit } from '../types/habit';
import { Note } from '../types/note';
import {
  Category,
  PRIORITY_LABELS,
  STATUS_LABELS,
  Task,
} from '../types/task';
import {
  formatShortDateVN,
  formatVietnameseDateFull,
  getTodayISO,
  resolveCategoryDisplay,
  toLocalDateISO,
} from './dateTime';

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeCsvCell(value: string): string {
  const safe = value ?? '';
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportTasksToCSV(
  tasks: Task[],
  categories: Category[]
): { filename: string; count: number } {
  const headers = [
    'ID',
    'Tiêu đề',
    'Mô tả',
    'Ngày thực hiện',
    'Giờ bắt đầu',
    'Giờ kết thúc',
    'Danh mục',
    'Trạng thái',
    'Ưu tiên',
    'Deadline',
    'Ngày tạo',
    'Ngày cập nhật',
  ];

  const rows = tasks.map((task) => {
    const cat = resolveCategoryDisplay(task.category, categories);
    return [
      task.id,
      task.title,
      task.description,
      task.dueDate,
      task.startTime,
      task.endTime,
      cat.name,
      STATUS_LABELS[task.status] ?? task.status,
      PRIORITY_LABELS[task.priority] ?? task.priority,
      task.deadline,
      task.createdAt,
      task.updatedAt,
    ]
      .map((cell) => escapeCsvCell(String(cell ?? '')))
      .join(',');
  });

  const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join(
    '\r\n'
  )}`;
  const blob = new Blob([csvContent], {
    type: 'text/csv;charset=utf-8',
  });
  const filename = `personalflow-cong-viec-${getTodayISO()}.csv`;
  triggerFileDownload(blob, filename);
  return { filename, count: tasks.length };
}

export function exportTasksToXLSX(payload: {
  tasks: Task[];
  categories: Category[];
  goals: Goal[];
  habits: Habit[];
  notes: Note[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
}): { filename: string; count: number } {
  const {
    tasks,
    categories,
    goals,
    habits,
    notes,
    focusSessions,
    taskTimeLogs,
  } = payload;

  const taskRows = tasks.map((task) => {
    const cat = resolveCategoryDisplay(task.category, categories);
    return {
      ID: task.id,
      'Tiêu đề': task.title,
      'Mô tả': task.description,
      'Ngày thực hiện': task.dueDate || 'Chưa xếp lịch',
      'Giờ bắt đầu': task.startTime || '',
      'Giờ kết thúc': task.endTime || '',
      'Danh mục': cat.name,
      'Trạng thái': STATUS_LABELS[task.status] ?? task.status,
      'Ưu tiên': PRIORITY_LABELS[task.priority] ?? task.priority,
      Deadline: task.deadline || '',
      'Ngày tạo': task.createdAt.slice(0, 10),
      'Ngày cập nhật': task.updatedAt.slice(0, 10),
    };
  });

  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const totalFocusMinutes = Math.round(
    (focusSessions
      .filter((s) => s.phase === 'work')
      .reduce((acc, s) => acc + s.actualDurationSec, 0) +
      taskTimeLogs.reduce((acc, l) => acc + l.durationSec, 0)) /
      60
  );

  const summaryRows = [
    { 'Chỉ số': 'Ngày xuất báo cáo', 'Giá trị': formatVietnameseDateFull() },
    { 'Chỉ số': 'Tổng số công việc', 'Giá trị': tasks.length },
    { 'Chỉ số': 'Công việc đã hoàn thành', 'Giá trị': completedTasks },
    {
      'Chỉ số': 'Tỷ lệ hoàn thành',
      'Giá trị':
        tasks.length > 0
          ? `${Math.round((completedTasks / tasks.length) * 100)}%`
          : '0%',
    },
    { 'Chỉ số': 'Số danh mục', 'Giá trị': categories.length },
    { 'Chỉ số': 'Số mục tiêu', 'Giá trị': goals.length },
    { 'Chỉ số': 'Số thói quen', 'Giá trị': habits.length },
    { 'Chỉ số': 'Số ghi chú', 'Giá trị': notes.length },
    { 'Chỉ số': 'Tổng phút tập trung & làm việc', 'Giá trị': totalFocusMinutes },
  ];

  const wb = XLSX.utils.book_new();
  const wsTasks = XLSX.utils.json_to_sheet(
    taskRows.length > 0
      ? taskRows
      : [
          {
            ID: '',
            'Tiêu đề': 'Chưa có công việc nào',
            'Mô tả': '',
            'Ngày thực hiện': '',
            'Giờ bắt đầu': '',
            'Giờ kết thúc': '',
            'Danh mục': '',
            'Trạng thái': '',
            'Ưu tiên': '',
            Deadline: '',
            'Ngày tạo': '',
            'Ngày cập nhật': '',
          },
        ]
  );
  wsTasks['!cols'] = [
    { wch: 24 },
    { wch: 32 },
    { wch: 36 },
    { wch: 16 },
    { wch: 13 },
    { wch: 13 },
    { wch: 16 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 32 }, { wch: 36 }];

  XLSX.utils.book_append_sheet(wb, wsTasks, 'Công việc');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tổng quan');

  const outBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `personalflow-cong-viec-${getTodayISO()}.xlsx`;
  triggerFileDownload(blob, filename);
  return { filename, count: tasks.length };
}

function escapeIcsText(val: string): string {
  return (val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function unescapeIcsText(val: string): string {
  return (val ?? '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function toIcsUtcStamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function addOneDayISO(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const next = new Date(y, m - 1, d + 1);
  return toLocalDateISO(next);
}

function addOneHourTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '09:00';
  const total = Math.min(23 * 60 + 59, h * 60 + m + 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(
    total % 60
  ).padStart(2, '0')}`;
}

export function exportScheduleToICS(
  tasks: Task[],
  categories: Category[]
): { filename: string; count: number } {
  const scheduledTasks = tasks.filter((t) => Boolean(t.dueDate || t.deadline));
  const dtStamp = toIcsUtcStamp(new Date());

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PersonalFlow//Lich trinh ca nhan//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:PersonalFlow',
  ];

  for (const task of scheduledTasks) {
    const targetDate = task.dueDate || task.deadline;
    const compactDate = targetDate.replace(/-/g, '');
    const cat = resolveCategoryDisplay(task.category, categories);
    const statusLabel = STATUS_LABELS[task.status] ?? task.status;
    const priorityLabel = PRIORITY_LABELS[task.priority] ?? task.priority;

    const fullDescParts = [
      task.description ? task.description : '',
      `Danh mục: ${cat.name} | Ưu tiên: ${priorityLabel} | Trạng thái: ${statusLabel}`,
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${task.id}@personalflow.local`);
    lines.push(`DTSTAMP:${dtStamp}`);

    if (task.startTime) {
      const startCompact = `${task.startTime.replace(':', '')}00`;
      const endHHMM = task.endTime || addOneHourTime(task.startTime);
      const endCompact = `${endHHMM.replace(':', '')}00`;
      lines.push(`DTSTART:${compactDate}T${startCompact}`);
      lines.push(`DTEND:${compactDate}T${endCompact}`);
    } else {
      const nextDayCompact = addOneDayISO(targetDate).replace(/-/g, '');
      lines.push(`DTSTART;VALUE=DATE:${compactDate}`);
      lines.push(`DTEND;VALUE=DATE:${nextDayCompact}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(task.title)}`);
    if (fullDescParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(fullDescParts.join('\n'))}`);
    }
    lines.push(`CATEGORIES:${escapeIcsText(cat.name)}`);
    lines.push(
      `STATUS:${task.status === 'completed' ? 'COMPLETED' : 'CONFIRMED'}`
    );
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n') + '\r\n'], {
    type: 'text/calendar;charset=utf-8',
  });
  const filename = `personalflow-lich-trinh-${getTodayISO()}.ics`;
  triggerFileDownload(blob, filename);
  return { filename, count: scheduledTasks.length };
}

function parseIcsDateTimeValue(rawVal: string): {
  dateISO: string;
  timeHHMM: string;
  isAllDay: boolean;
} {
  const clean = rawVal.trim();
  const dateOnlyMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch) {
    return {
      dateISO: `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`,
      timeHHMM: '',
      isAllDay: true,
    };
  }

  const dtMatch = clean.match(
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i
  );
  if (dtMatch) {
    const [, yStr, mStr, dStr, hStr, minStr, secStr, isUtc] = dtMatch;
    if (isUtc) {
      const utcDate = new Date(
        Date.UTC(
          Number(yStr),
          Number(mStr) - 1,
          Number(dStr),
          Number(hStr),
          Number(minStr),
          Number(secStr ?? '0')
        )
      );
      return {
        dateISO: toLocalDateISO(utcDate),
        timeHHMM: `${String(utcDate.getHours()).padStart(2, '0')}:${String(
          utcDate.getMinutes()
        ).padStart(2, '0')}`,
        isAllDay: false,
      };
    }

    return {
      dateISO: `${yStr}-${mStr}-${dStr}`,
      timeHHMM: `${hStr}:${minStr}`,
      isAllDay: false,
    };
  }

  return { dateISO: '', timeHHMM: '', isAllDay: false };
}

export function parseICSContent(
  rawText: string,
  existingTasks: Task[]
): ParsedICSEvent[] {
  // Unfold RFC 5545 continuation lines
  const unfolded = rawText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const rawLines = unfolded.split(/\r?\n/);

  const events: ParsedICSEvent[] = [];
  let inEvent = false;
  let current: Record<string, string> = {};

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true;
      current = {};
      continue;
    }
    if (trimmed === 'END:VEVENT') {
      inEvent = false;
      const summary = unescapeIcsText(current.SUMMARY ?? '').trim();
      const dtStartRaw = current.DTSTART ?? '';
      if (summary && dtStartRaw) {
        const startParsed = parseIcsDateTimeValue(dtStartRaw);
        const endParsed = current.DTEND
          ? parseIcsDateTimeValue(current.DTEND)
          : null;

        const dueDate = startParsed.dateISO;
        const startTime = startParsed.isAllDay ? '' : startParsed.timeHHMM;
        const endTime =
          endParsed && !endParsed.isAllDay && endParsed.dateISO === dueDate
            ? endParsed.timeHHMM
            : '';

        const uid = (current.UID ?? '').trim();
        const description = unescapeIcsText(current.DESCRIPTION ?? '').trim();

        // Duplicate check by UID or normalized (title + date + time)
        let duplicateTask: Task | undefined;
        let duplicateReason: string | null = null;

        if (uid) {
          const localUidPrefix = uid.endsWith('@personalflow.local')
            ? uid.replace('@personalflow.local', '')
            : '';
          duplicateTask = existingTasks.find(
            (t) =>
              (localUidPrefix && t.id === localUidPrefix) ||
              t.notes.includes(`[ICS-UID:${uid}]`)
          );
          if (duplicateTask) {
            duplicateReason = 'Trùng mã định danh sự kiện (UID)';
          }
        }

        if (!duplicateTask) {
          const normalizedTitle = summary.toLowerCase().trim();
          duplicateTask = existingTasks.find(
            (t) =>
              t.title.toLowerCase().trim() === normalizedTitle &&
              t.dueDate === dueDate &&
              t.startTime === startTime
          );
          if (duplicateTask) {
            duplicateReason = 'Trùng tiêu đề, ngày và giờ bắt đầu';
          }
        }

        events.push({
          uid,
          title: summary,
          description,
          dueDate,
          startTime,
          endTime,
          isDuplicate: Boolean(duplicateTask),
          duplicateReason,
          duplicateTaskId: duplicateTask?.id ?? null,
        });
      }
      current = {};
      continue;
    }

    if (!inEvent || !line.includes(':')) continue;
    const colonIdx = line.indexOf(':');
    const propPart = line.slice(0, colonIdx).toUpperCase();
    const valPart = line.slice(colonIdx + 1);
    const propName = propPart.split(';')[0];
    current[propName] = valPart;
  }

  return events;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${line} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

export function exportReportAndScheduleToPDF(payload: {
  tasks: Task[];
  categories: Category[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
}): { filename: string; pageCount: number } {
  const { tasks, categories, goals, habits, focusSessions, taskTimeLogs } =
    payload;

  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN = 80;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const BOTTOM_LIMIT = PAGE_H - 95;

  const pages: HTMLCanvasElement[] = [];

  const createCanvasPage = (pageNum: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    ctx.fillStyle = '#64748B';
    ctx.font = '400 20px sans-serif';
    ctx.fillText(
      `PersonalFlow • Xuất ngày ${formatVietnameseDateFull()}`,
      MARGIN,
      PAGE_H - 42
    );
    const pageLabel = `Trang ${pageNum}`;
    const labelW = ctx.measureText(pageLabel).width;
    ctx.fillText(pageLabel, PAGE_W - MARGIN - labelW, PAGE_H - 42);

    pages.push(canvas);
    return { canvas, ctx };
  };

  let pageNum = 1;
  let { ctx } = createCanvasPage(pageNum);
  let y = MARGIN;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > BOTTOM_LIMIT) {
      pageNum += 1;
      const next = createCanvasPage(pageNum);
      ctx = next.ctx;
      y = MARGIN;
    }
  };

  // Report Header
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 40px sans-serif';
  ctx.fillText('PersonalFlow — Báo cáo & Lịch trình cá nhân', MARGIN, y + 34);
  y += 56;

  ctx.fillStyle = '#475569';
  ctx.font = '400 24px sans-serif';
  ctx.fillText(
    `Ngày lập báo cáo: ${formatVietnameseDateFull()}`,
    MARGIN,
    y + 20
  );
  y += 44;

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y);
  ctx.lineTo(PAGE_W - MARGIN, y);
  ctx.stroke();
  y += 32;

  // Summary metrics
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const overdueTasks = tasks.filter((t) => t.status === 'overdue').length;
  const totalFocusMinutes = Math.round(
    (focusSessions
      .filter((s) => s.phase === 'work')
      .reduce((acc, s) => acc + s.actualDurationSec, 0) +
      taskTimeLogs.reduce((acc, l) => acc + l.durationSec, 0)) /
      60
  );

  const metrics = [
    { label: 'Tổng công việc', value: String(tasks.length) },
    { label: 'Đã hoàn thành', value: String(completedTasks) },
    { label: 'Quá hạn', value: String(overdueTasks) },
    { label: 'Mục tiêu / Thói quen', value: `${goals.length} / ${habits.length}` },
    { label: 'Thời gian tập trung', value: `${totalFocusMinutes} phút` },
  ];

  const cardGap = 16;
  const cardW = (CONTENT_W - cardGap * (metrics.length - 1)) / metrics.length;
  metrics.forEach((m, idx) => {
    const cx = MARGIN + idx * (cardW + cardGap);
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx, y, cardW, 108);
    ctx.strokeRect(cx, y, cardW, 108);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 18px sans-serif';
    ctx.fillText(m.label, cx + 16, y + 36);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 30px sans-serif';
    ctx.fillText(m.value, cx + 16, y + 80);
  });
  y += 144;

  // Section: Tasks & Schedule table
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px sans-serif';
  ctx.fillText(`Danh sách công việc & lịch trình (${tasks.length})`, MARGIN, y + 24);
  y += 46;

  const drawTableHeader = () => {
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(MARGIN, y, CONTENT_W, 44);
    ctx.fillStyle = '#334155';
    ctx.font = '700 19px sans-serif';
    ctx.fillText('Công việc', MARGIN + 14, y + 29);
    ctx.fillText('Ngày & Giờ', MARGIN + 500, y + 29);
    ctx.fillText('Danh mục', MARGIN + 730, y + 29);
    ctx.fillText('Trạng thái', MARGIN + 920, y + 29);
    y += 44;
  };

  drawTableHeader();

  const sortedTasks = [...tasks].sort((a, b) => {
    const da = a.dueDate || '9999-12-31';
    const db = b.dueDate || '9999-12-31';
    if (da !== db) return da.localeCompare(db);
    return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
  });

  if (sortedTasks.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '400 21px sans-serif';
    ctx.fillText('Chưa có công việc nào được lưu.', MARGIN + 14, y + 36);
    y += 56;
  } else {
    for (const task of sortedTasks) {
      ctx.font = '500 20px sans-serif';
      const titleLines = wrapCanvasText(ctx, task.title, 470).slice(0, 2);
      const rowH = Math.max(48, titleLines.length * 26 + 20);

      if (y + rowH > BOTTOM_LIMIT) {
        pageNum += 1;
        const next = createCanvasPage(pageNum);
        ctx = next.ctx;
        y = MARGIN;
        drawTableHeader();
      }

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + rowH);
      ctx.lineTo(PAGE_W - MARGIN, y + rowH);
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = '500 20px sans-serif';
      titleLines.forEach((ln, idx) => {
        ctx.fillText(ln, MARGIN + 14, y + 28 + idx * 24);
      });

      const dateText = task.dueDate
        ? formatShortDateVN(task.dueDate)
        : 'Chưa xếp lịch';
      const timeText = task.startTime
        ? task.endTime
          ? `${task.startTime}–${task.endTime}`
          : task.startTime
        : '';
      ctx.fillStyle = '#334155';
      ctx.font = '400 19px sans-serif';
      ctx.fillText(
        timeText ? `${dateText} (${timeText})` : dateText,
        MARGIN + 500,
        y + 29
      );

      const cat = resolveCategoryDisplay(task.category, categories);
      ctx.fillText(cat.name.slice(0, 16), MARGIN + 730, y + 29);

      const statusText = `${STATUS_LABELS[task.status] ?? task.status}`;
      ctx.fillText(statusText, MARGIN + 920, y + 29);

      y += rowH;
    }
  }

  // Goals Summary if present
  if (goals.length > 0) {
    y += 32;
    ensureSpace(120);
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 26px sans-serif';
    ctx.fillText(`Mục tiêu (${goals.length})`, MARGIN, y + 24);
    y += 42;

    for (const goal of goals) {
      ensureSpace(44);
      ctx.fillStyle = '#334155';
      ctx.font = '400 20px sans-serif';
      const status = goal.isCompleted ? 'Đã hoàn thành' : 'Đang thực hiện';
      const deadlineText = goal.deadline ? ` • Hạn: ${goal.deadline}` : '';
      ctx.fillText(
        `• ${goal.title} (${status}${deadlineText})`,
        MARGIN + 12,
        y + 24
      );
      y += 34;
    }
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  pages.forEach((canvas, index) => {
    if (index > 0) {
      doc.addPage();
    }
    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, 210, 297);
  });

  const filename = `personalflow-bao-cao-lich-trinh-${getTodayISO()}.pdf`;
  doc.save(filename);
  return { filename, pageCount: pages.length };
}

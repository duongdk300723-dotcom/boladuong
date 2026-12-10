import { PlanningSuggestion } from '../types/assistant';
import { FocusSession, TaskTimeLog } from '../types/focus';
import { Goal } from '../types/goal';
import { Habit } from '../types/habit';
import { PRIORITY_WEIGHT, Task } from '../types/task';
import {
  addDaysToISO,
  getTaskDurationMinutes,
  getTaskIntervalMinutes,
  minutesToTime,
} from './calendar';
import {
  formatShortDateVN,
  formatTimeRangeVN,
  isTaskOverdue,
  toLocalDateISO,
} from './dateTime';
import { computeGoalMetrics, diffLocalDays } from './goals';
import {
  computeHabitStats,
  isHabitCompletedOnDate,
  isHabitScheduledOnDate,
} from './habits';

function findNextFreeSlotOnDate(
  dateISO: string,
  durationMin: number,
  afterMin: number,
  tasks: Task[]
): { startTime: string; endTime: string } | null {
  const occupied = tasks
    .filter(
      (t) =>
        t.dueDate === dateISO &&
        t.startTime &&
        t.status !== 'completed' &&
        t.status !== 'paused'
    )
    .map((t) => getTaskIntervalMinutes(t))
    .filter((iv): iv is NonNullable<typeof iv> => iv !== null)
    .sort((a, b) => a.start - b.start);

  let candidateStart = Math.max(8 * 60, afterMin);
  const safeDuration = Math.max(15, Math.min(240, durationMin));

  for (const block of occupied) {
    if (candidateStart + safeDuration <= block.start) {
      break;
    }
    if (candidateStart < block.end) {
      candidateStart = block.end;
    }
  }

  if (candidateStart + safeDuration > 22 * 60 + 30) {
    return null;
  }

  return {
    startTime: minutesToTime(candidateStart),
    endTime: minutesToTime(candidateStart + safeDuration),
  };
}

export function generatePlanningSuggestions(params: {
  tasks: Task[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
  nowDate?: Date;
}): PlanningSuggestion[] {
  const {
    tasks,
    goals,
    habits,
    focusSessions,
    taskTimeLogs,
    nowDate = new Date(),
  } = params;

  const todayISO = toLocalDateISO(nowDate);
  const yesterdayISO = addDaysToISO(todayISO, -1);
  const tomorrowISO = addDaysToISO(todayISO, 1);
  const currentHour = nowDate.getHours();

  const suggestions: PlanningSuggestion[] = [];
  const activeTasks = tasks.filter(
    (t) => t.status !== 'completed' && t.status !== 'paused'
  );

  // -------------------------------------------------------------------------
  // 1. Phát hiện ngày có quá nhiều công việc (Overloaded day in next 14 days)
  // -------------------------------------------------------------------------
  const futureCounts = new Map<string, { tasks: Task[]; minutes: number }>();
  for (let offset = 0; offset < 14; offset++) {
    const d = addDaysToISO(todayISO, offset);
    const dayTasks = activeTasks.filter((t) => t.dueDate === d);
    const totalMinutes = dayTasks.reduce(
      (sum, t) => sum + (getTaskDurationMinutes(t) ?? 0),
      0
    );
    futureCounts.set(d, { tasks: dayTasks, minutes: totalMinutes });
  }

  let overloadedDate: string | null = null;
  let overloadedData: { tasks: Task[]; minutes: number } | null = null;
  for (const [d, info] of futureCounts.entries()) {
    if (info.tasks.length >= 6 || info.minutes >= 360) {
      overloadedDate = d;
      overloadedData = info;
      break;
    }
  }

  if (overloadedDate && overloadedData) {
    // Pick lightest upcoming day after overloadedDate
    let lightestDate = addDaysToISO(overloadedDate, 1);
    let lightestCount = Infinity;
    for (const [d, info] of futureCounts.entries()) {
      if (d <= overloadedDate) continue;
      if (info.tasks.length < lightestCount) {
        lightestCount = info.tasks.length;
        lightestDate = d;
      }
    }

    const movableCandidates = [...overloadedData.tasks].sort(
      (a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]
    );
    const tasksToMove = movableCandidates.slice(
      0,
      Math.max(1, Math.min(2, overloadedData.tasks.length - 4))
    );

    if (tasksToMove.length > 0) {
      const hoursText =
        overloadedData.minutes > 0
          ? `, tổng ${(overloadedData.minutes / 60).toFixed(1)} giờ`
          : '';
      suggestions.push({
        id: `overloaded_day_${overloadedDate}_${overloadedData.tasks.length}`,
        type: 'overloaded_day',
        typeLabel: 'Cân bằng khối lượng',
        severity: 'warning',
        title: `${formatShortDateVN(overloadedDate)} đang quá tải (${overloadedData.tasks.length} việc)`,
        reason: `Bạn đang có ${overloadedData.tasks.length} công việc chưa hoàn thành vào ${formatShortDateVN(
          overloadedDate
        )}${hoursText}. Nên san bớt để tránh kiệt sức.`,
        evidence: `Việc đề xuất chuyển: ${tasksToMove
          .map((t) => `"${t.title}"`)
          .join(', ')} → ${formatShortDateVN(lightestDate)} (đang có ${
          lightestCount === Infinity ? 0 : lightestCount
        } việc).`,
        actionLabel: `Chuyển ${tasksToMove.length} việc sang ${formatShortDateVN(
          lightestDate
        )}`,
        actionDescription: `Dời ${tasksToMove.length} việc ưu tiên thấp hơn sang ${formatShortDateVN(
          lightestDate
        )}.`,
        payload: {
          kind: 'reschedule_tasks_date',
          taskIds: tasksToMove.map((t) => t.id),
          targetDateISO: lightestDate,
        },
      });
    }
  }

  // -------------------------------------------------------------------------
  // 2. Phát hiện hai lịch bị trùng (Schedule conflict)
  // -------------------------------------------------------------------------
  const datesWithTimed = Array.from(
    new Set(
      activeTasks
        .filter((t) => t.dueDate && t.dueDate >= todayISO && t.startTime)
        .map((t) => t.dueDate)
    )
  ).sort();

  let foundConflict: {
    dateISO: string;
    first: Task;
    second: Task;
  } | null = null;

  for (const dateISO of datesWithTimed) {
    const timed = activeTasks
      .filter((t) => t.dueDate === dateISO && t.startTime)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    for (let i = 0; i < timed.length; i++) {
      const a = timed[i];
      const intA = getTaskIntervalMinutes(a);
      if (!intA) continue;
      for (let j = i + 1; j < timed.length; j++) {
        const b = timed[j];
        const intB = getTaskIntervalMinutes(b);
        if (!intB) continue;
        if (intA.start < intB.end && intB.start < intA.end) {
          foundConflict = { dateISO, first: a, second: b };
          break;
        }
      }
      if (foundConflict) break;
    }
    if (foundConflict) break;
  }

  if (foundConflict) {
    const { dateISO, first, second } = foundConflict;
    const taskToShift =
      PRIORITY_WEIGHT[second.priority] <= PRIORITY_WEIGHT[first.priority]
        ? second
        : first;
    const anchorTask = taskToShift.id === second.id ? first : second;
    const anchorIv = getTaskIntervalMinutes(anchorTask);
    const shiftDur = getTaskDurationMinutes(taskToShift) ?? 60;
    const freeSlot = findNextFreeSlotOnDate(
      dateISO,
      shiftDur,
      anchorIv ? anchorIv.end : 9 * 60,
      tasks
    );

    suggestions.push({
      id: `schedule_conflict_${dateISO}_${first.id}_${second.id}`,
      type: 'schedule_conflict',
      typeLabel: 'Trùng lịch trình',
      severity: 'urgent',
      title: `Phát hiện trùng giờ vào ${formatShortDateVN(dateISO)}`,
      reason: `"${first.title}" (${formatTimeRangeVN(
        first.startTime,
        first.endTime
      )}) đang trùng khung giờ với "${second.title}" (${formatTimeRangeVN(
        second.startTime,
        second.endTime
      )}).`,
      evidence: freeSlot
        ? `Khung giờ trống gần nhất trong ngày: ${freeSlot.startTime} – ${freeSlot.endTime}.`
        : 'Khung giờ trong ngày đã kín, bạn nên mở Lịch để điều chỉnh lại.',
      actionLabel: freeSlot
        ? `Dời "${taskToShift.title}" sang ${freeSlot.startTime}`
        : 'Mở Lịch để chỉnh giờ',
      actionDescription: freeSlot
        ? `Cập nhật giờ của "${taskToShift.title}" sang ${freeSlot.startTime} – ${freeSlot.endTime}.`
        : 'Chuyển sang trang Lịch.',
      payload: freeSlot
        ? {
            kind: 'resolve_conflict_shift',
            taskId: taskToShift.id,
            targetDateISO: dateISO,
            newStartTime: freeSlot.startTime,
            newEndTime: freeSlot.endTime,
          }
        : {
            kind: 'navigate',
            section: 'calendar',
          },
    });
  }

  // -------------------------------------------------------------------------
  // 3. Nhận diện công việc sắp quá hạn (Due within 0..2 days)
  // -------------------------------------------------------------------------
  const dueSoonCandidates = activeTasks
    .filter((t) => {
      const target = t.deadline || t.dueDate;
      if (!target) return false;
      const diff = diffLocalDays(todayISO, target);
      return diff !== null && diff >= 0 && diff <= 2;
    })
    .sort((a, b) => {
      const dA = a.deadline || a.dueDate;
      const dB = b.deadline || b.dueDate;
      const cmp = dA.localeCompare(dB);
      if (cmp !== 0) return cmp;
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    });

  if (dueSoonCandidates.length > 0) {
    const topDueSoon = dueSoonCandidates[0];
    const targetDate = topDueSoon.deadline || topDueSoon.dueDate;
    const diff = diffLocalDays(todayISO, targetDate) ?? 0;
    const dueLabel =
      diff === 0 ? 'hôm nay' : diff === 1 ? 'ngày mai' : 'trong 2 ngày tới';
    const needsBoost =
      topDueSoon.priority === 'low' ||
      topDueSoon.priority === 'medium' ||
      !topDueSoon.dueDate;

    suggestions.push({
      id: `due_soon_${topDueSoon.id}_${targetDate}`,
      type: 'due_soon_task',
      typeLabel: 'Sắp quá hạn',
      severity: diff === 0 ? 'urgent' : 'warning',
      title: `${dueSoonCandidates.length} công việc sắp đến hạn (${dueLabel})`,
      reason: `"${topDueSoon.title}" có hạn ${formatShortDateVN(
        targetDate
      )} và vẫn chưa hoàn thành.`,
      evidence:
        dueSoonCandidates.length > 1
          ? `Cùng với ${dueSoonCandidates.length - 1} việc khác đến hạn trong 48 giờ tới.`
          : 'Đưa việc này vào trọng tâm hôm nay để tránh trễ hạn.',
      actionLabel: needsBoost
        ? 'Ưu tiên cao & xếp vào hôm nay'
        : 'Chuyển sang Đang làm',
      actionDescription: needsBoost
        ? `Nâng mức ưu tiên lên Cao và gắn ngày thực hiện hôm nay cho "${topDueSoon.title}".`
        : `Đánh dấu "${topDueSoon.title}" sang trạng thái Đang làm.`,
      payload: needsBoost
        ? {
            kind: 'prioritize_and_focus_today',
            taskId: topDueSoon.id,
            targetDateISO: todayISO,
            priority: 'high',
            setInProgress: true,
          }
        : {
            kind: 'set_task_in_progress',
            taskId: topDueSoon.id,
          },
    });
  }

  // -------------------------------------------------------------------------
  // 4. Gợi ý công việc cần ưu tiên (Priority recommendation)
  // -------------------------------------------------------------------------
  const currentlyInProgress = activeTasks.filter(
    (t) => t.status === 'in_progress'
  );
  if (currentlyInProgress.length === 0 && activeTasks.length > 0) {
    const scored = [...activeTasks].sort((a, b) => {
      const score = (t: Task) => {
        let s = PRIORITY_WEIGHT[t.priority] * 10;
        if (isTaskOverdue(t, todayISO)) s += 25;
        if (t.dueDate === todayISO) s += 18;
        if (t.deadline === todayISO) s += 15;
        if (t.goalId) s += 8;
        return s;
      };
      return score(b) - score(a);
    });

    const recommended = scored[0];
    if (recommended) {
      suggestions.push({
        id: `priority_rec_${recommended.id}_${recommended.priority}`,
        type: 'priority_recommendation',
        typeLabel: 'Gợi ý ưu tiên',
        severity: 'info',
        title: `Nên bắt đầu với "${recommended.title}"`,
        reason:
          'Bạn chưa đánh dấu công việc nào ở trạng thái Đang làm. Bắt đầu từ việc có tác động cao nhất sẽ giúp duy trì nhịp độ.',
        evidence: `${
          isTaskOverdue(recommended, todayISO)
            ? 'Đang quá hạn'
            : recommended.dueDate === todayISO
            ? 'Lịch hôm nay'
            : 'Việc chờ xử lý'
        } · Mức ưu tiên ${
          recommended.priority === 'urgent'
            ? 'Khẩn cấp'
            : recommended.priority === 'high'
            ? 'Cao'
            : recommended.priority === 'medium'
            ? 'Trung bình'
            : 'Thấp'
        }.`,
        actionLabel: 'Bắt đầu làm việc này',
        actionDescription: `Chuyển "${recommended.title}" sang trạng thái Đang làm.`,
        payload: {
          kind: 'set_task_in_progress',
          taskId: recommended.id,
        },
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5. Phát hiện công việc tồn đọng (Overdue or stale unscheduled backlog)
  // -------------------------------------------------------------------------
  const overdueList = activeTasks.filter((t) => isTaskOverdue(t, todayISO));
  const unscheduledList = activeTasks.filter((t) => !t.dueDate && !t.deadline);

  if (overdueList.length > 0 || unscheduledList.length >= 2) {
    const backlogSample = overdueList[0] ?? unscheduledList[0];
    const targetScheduleDate =
      overdueList.length > 0 ? todayISO : tomorrowISO;
    const backlogSummaryParts: string[] = [];
    if (overdueList.length > 0) {
      backlogSummaryParts.push(`${overdueList.length} việc quá hạn`);
    }
    if (unscheduledList.length > 0) {
      backlogSummaryParts.push(`${unscheduledList.length} việc chưa xếp lịch`);
    }

    suggestions.push({
      id: `backlog_${overdueList.length}_${unscheduledList.length}_${backlogSample.id}`,
      type: 'backlog_tasks',
      typeLabel: 'Công việc tồn đọng',
      severity: overdueList.length > 0 ? 'warning' : 'info',
      title: `Có ${backlogSummaryParts.join(' và ')} cần xử lý`,
      reason: `Các đầu việc tồn đọng lâu ngày dễ làm rối kế hoạch. Việc nổi bật hiện tại là "${backlogSample.title}".`,
      evidence: `Lên lịch lại giúp bạn kiểm soát khối lượng công việc thực tế thay vì để trôi hạn.`,
      actionLabel: `Xếp "${backlogSample.title}" vào ${formatShortDateVN(
        targetScheduleDate
      )}`,
      actionDescription: `Cập nhật ngày thực hiện của "${backlogSample.title}" sang ${formatShortDateVN(
        targetScheduleDate
      )}.`,
      payload: {
        kind: 'reschedule_tasks_date',
        taskIds: [backlogSample.id],
        targetDateISO: targetScheduleDate,
      },
    });
  }

  // -------------------------------------------------------------------------
  // 6. Đề xuất rà soát công việc cuối ngày (End-of-day review)
  // -------------------------------------------------------------------------
  const todayAllTasks = tasks.filter((t) => t.dueDate === todayISO);
  const todayIncomplete = todayAllTasks.filter(
    (t) => t.status !== 'completed' && t.status !== 'paused'
  );
  const yesterdayIncomplete = tasks.filter(
    (t) =>
      t.dueDate === yesterdayISO &&
      t.status !== 'completed' &&
      t.status !== 'paused'
  );

  if (currentHour >= 17 && todayAllTasks.length > 0) {
    const todayDoneCount = todayAllTasks.filter(
      (t) => t.status === 'completed'
    ).length;
    suggestions.push({
      id: `eod_review_${todayISO}_${todayIncomplete.length}`,
      type: 'end_of_day_review',
      typeLabel: 'Rà soát cuối ngày',
      severity: todayIncomplete.length > 0 ? 'warning' : 'info',
      title:
        todayIncomplete.length > 0
          ? `Rà soát cuối ngày: còn ${todayIncomplete.length} việc hôm nay`
          : 'Tổng kết cuối ngày: đã hoàn thành toàn bộ việc hôm nay',
      reason:
        todayIncomplete.length > 0
          ? `Bạn đã hoàn tất ${todayDoneCount}/${todayAllTasks.length} việc hôm nay. Hãy chốt lại những việc chưa xong hoặc dời sang ngày mai.`
          : `Bạn đã hoàn thành đủ ${todayDoneCount} công việc của hôm nay. Dành 2 phút xem lại danh sách để khóa sổ ngày làm việc.`,
      evidence: `Khung giờ rà soát cuối ngày (${String(currentHour).padStart(
        2,
        '0'
      )}:00).`,
      actionLabel:
        todayIncomplete.length > 0
          ? `Dời ${todayIncomplete.length} việc sang ngày mai`
          : 'Mở trang Công việc',
      actionDescription:
        todayIncomplete.length > 0
          ? `Chuyển các việc hôm nay chưa xong sang ${formatShortDateVN(
              tomorrowISO
            )}.`
          : 'Mở danh sách Công việc để kiểm tra lại.',
      payload:
        todayIncomplete.length > 0
          ? {
              kind: 'reschedule_tasks_date',
              taskIds: todayIncomplete.map((t) => t.id),
              targetDateISO: tomorrowISO,
            }
          : {
              kind: 'navigate',
              section: 'tasks',
            },
    });
  } else if (currentHour < 17 && yesterdayIncomplete.length > 0) {
    suggestions.push({
      id: `eod_review_yesterday_${yesterdayISO}_${yesterdayIncomplete.length}`,
      type: 'end_of_day_review',
      typeLabel: 'Rà soát ngày trước',
      severity: 'warning',
      title: `Còn ${yesterdayIncomplete.length} việc từ hôm qua chưa rà soát`,
      reason: `Hôm qua (${formatShortDateVN(
        yesterdayISO
      )}) vẫn còn ${yesterdayIncomplete.length} công việc chưa đóng lại.`,
      evidence: `Gồm: ${yesterdayIncomplete
        .slice(0, 2)
        .map((t) => `"${t.title}"`)
        .join(', ')}${yesterdayIncomplete.length > 2 ? '...' : ''}.`,
      actionLabel: 'Đưa vào hôm nay để xử lý',
      actionDescription: `Chuyển ${yesterdayIncomplete.length} việc chưa xong từ hôm qua sang hôm nay.`,
      payload: {
        kind: 'reschedule_tasks_date',
        taskIds: yesterdayIncomplete.map((t) => t.id),
        targetDateISO: todayISO,
      },
    });
  }

  // -------------------------------------------------------------------------
  // 7. Gợi ý kế hoạch ngày mai dựa trên công việc chưa hoàn thành
  // -------------------------------------------------------------------------
  const tomorrowTasks = activeTasks.filter((t) => t.dueDate === tomorrowISO);
  const carryOverCandidates = todayIncomplete
    .filter((t) => t.status !== 'in_progress')
    .sort((a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority])
    .slice(0, 3);

  if (carryOverCandidates.length > 0) {
    suggestions.push({
      id: `tomorrow_plan_${todayISO}_${carryOverCandidates
        .map((t) => t.id)
        .join('_')}`,
      type: 'tomorrow_plan',
      typeLabel: 'Kế hoạch ngày mai',
      severity: 'info',
      title: `Gợi ý lập kế hoạch ngày mai (${tomorrowTasks.length} việc đã lên lịch)`,
      reason: `Hiện còn ${todayIncomplete.length} việc hôm nay chưa xong. Bạn có thể chủ động xếp trước ${carryOverCandidates.length} việc vào ngày mai để buổi sáng bắt đầu gọn gàng.`,
      evidence: `Đề xuất xếp cho ngày mai: ${carryOverCandidates
        .map((t) => `"${t.title}"`)
        .join(', ')}.`,
      actionLabel: `Lên lịch ${carryOverCandidates.length} việc cho ngày mai`,
      actionDescription: `Chuyển ${carryOverCandidates.length} việc sang ${formatShortDateVN(
        tomorrowISO
      )}.`,
      payload: {
        kind: 'reschedule_tasks_date',
        taskIds: carryOverCandidates.map((t) => t.id),
        targetDateISO: tomorrowISO,
      },
    });
  }

  // -------------------------------------------------------------------------
  // 8. Cảnh báo mục tiêu chậm tiến độ
  // -------------------------------------------------------------------------
  const behindGoals = goals
    .map((g) => ({ goal: g, metrics: computeGoalMetrics(g, tasks, todayISO) }))
    .filter((item) => item.metrics.status === 'behind');

  if (behindGoals.length > 0) {
    const topBehind = behindGoals[0];
    const unscheduledGoalTask = topBehind.metrics.linkedTasks.find(
      (t) => t.status !== 'completed' && !t.dueDate
    );

    suggestions.push({
      id: `goal_behind_${topBehind.goal.id}_${topBehind.metrics.progressPercent}`,
      type: 'goal_behind',
      typeLabel: 'Mục tiêu chậm tiến độ',
      severity: 'urgent',
      title: `Mục tiêu "${topBehind.goal.title}" đang chậm tiến độ (${topBehind.metrics.progressPercent}%)`,
      reason:
        topBehind.metrics.behindReason ||
        'Tiến độ công việc gắn với mục tiêu này chưa theo kịp kế hoạch.',
      evidence: `Đã hoàn thành ${topBehind.metrics.completedTasks}/${topBehind.metrics.totalTasks} nhiệm vụ · ${topBehind.metrics.timeRemainingLabel}.`,
      actionLabel: unscheduledGoalTask
        ? `Xếp "${unscheduledGoalTask.title}" vào hôm nay`
        : 'Mở trang Mục tiêu',
      actionDescription: unscheduledGoalTask
        ? `Gắn ngày hôm nay cho nhiệm vụ "${unscheduledGoalTask.title}" thuộc mục tiêu này.`
        : 'Mở trang Mục tiêu để bổ sung nhiệm vụ và điều chỉnh tiến độ.',
      payload: unscheduledGoalTask
        ? {
            kind: 'reschedule_tasks_date',
            taskIds: [unscheduledGoalTask.id],
            targetDateISO: todayISO,
          }
        : {
            kind: 'navigate',
            section: 'goals',
          },
    });
  }

  // -------------------------------------------------------------------------
  // 9. Phân tích tỷ lệ hoàn thành thói quen
  // -------------------------------------------------------------------------
  const last7Days = Array.from({ length: 7 }, (_, i) =>
    addDaysToISO(todayISO, -i)
  );
  let lowHabit: {
    habit: Habit;
    rate7d: number;
    done7d: number;
    sched7d: number;
  } | null = null;
  let streakHabit: {
    habit: Habit;
    streak: number;
    todayCount: number;
  } | null = null;

  for (const habit of habits) {
    let sched7d = 0;
    let done7d = 0;
    for (const d of last7Days) {
      if (isHabitScheduledOnDate(habit, d)) {
        sched7d++;
        if (isHabitCompletedOnDate(habit, d)) done7d++;
      }
    }
    const rate7d = sched7d > 0 ? Math.round((done7d / sched7d) * 100) : 100;
    const stats = computeHabitStats(habit, todayISO);

    if (sched7d >= 2 && rate7d < 60 && (!lowHabit || rate7d < lowHabit.rate7d)) {
      lowHabit = { habit, rate7d, done7d, sched7d };
    }
    if (
      stats.isTodayScheduled &&
      !stats.todayCompleted &&
      stats.currentStreak >= 1 &&
      (!streakHabit || stats.currentStreak > streakHabit.streak)
    ) {
      streakHabit = {
        habit,
        streak: stats.currentStreak,
        todayCount: stats.todayCount,
      };
    }
  }

  if (lowHabit) {
    const needsReminder = !lowHabit.habit.reminderTime;
    suggestions.push({
      id: `habit_low_${lowHabit.habit.id}_${lowHabit.rate7d}`,
      type: 'habit_analysis',
      typeLabel: 'Phân tích thói quen',
      severity: 'warning',
      title: `Thói quen "${lowHabit.habit.name}" chỉ đạt ${lowHabit.rate7d}% trong 7 ngày qua`,
      reason: `Bạn mới hoàn thành ${lowHabit.done7d}/${lowHabit.sched7d} ngày có lịch trong tuần vừa rồi.`,
      evidence: needsReminder
        ? 'Thói quen này chưa cài giờ nhắc nhở hằng ngày.'
        : `Đang có nhắc nhở lúc ${lowHabit.habit.reminderTime}, bạn có thể điều chỉnh khung giờ hoặc mục tiêu số lần.`,
      actionLabel: needsReminder
        ? 'Đặt nhắc nhở 20:00 mỗi ngày'
        : 'Xem chi tiết Thói quen',
      actionDescription: needsReminder
        ? `Thiết lập nhắc nhở lúc 20:00 cho thói quen "${lowHabit.habit.name}".`
        : 'Chuyển tới trang Thói quen để điều chỉnh lịch.',
      payload: needsReminder
        ? {
            kind: 'set_habit_reminder',
            habitId: lowHabit.habit.id,
            reminderTime: '20:00',
          }
        : {
            kind: 'navigate',
            section: 'habits',
          },
    });
  } else if (streakHabit) {
    suggestions.push({
      id: `habit_streak_${streakHabit.habit.id}_${todayISO}`,
      type: 'habit_analysis',
      typeLabel: 'Phân tích thói quen',
      severity: 'info',
      title: `Giữ chuỗi ${streakHabit.streak} ngày cho "${streakHabit.habit.name}"`,
      reason: `Hôm nay thói quen "${streakHabit.habit.name}" chưa hoàn thành. Thực hiện ngay để không bị đứt chuỗi.`,
      evidence: `Đã thực hiện ${streakHabit.todayCount}/${streakHabit.habit.targetCount} lần hôm nay.`,
      actionLabel: 'Đánh dấu hoàn thành hôm nay',
      actionDescription: `Ghi nhận hoàn thành "${streakHabit.habit.name}" cho hôm nay.`,
      payload: {
        kind: 'complete_habit_today',
        habitId: streakHabit.habit.id,
        dateISO: todayISO,
        nextCount: streakHabit.habit.targetCount,
      },
    });
  }

  // -------------------------------------------------------------------------
  // 10. Gợi ý dành thời gian nghỉ (Rest suggestion from real work/focus load)
  // -------------------------------------------------------------------------
  const todayWorkSessions = focusSessions.filter(
    (s) => s.phase === 'work' && toLocalDateISO(new Date(s.startedAt)) === todayISO
  );
  const todayBreakSessions = focusSessions.filter(
    (s) => s.phase !== 'work' && toLocalDateISO(new Date(s.startedAt)) === todayISO
  );
  const todayStopwatchLogs = taskTimeLogs.filter(
    (l) => toLocalDateISO(new Date(l.startedAt)) === todayISO
  );

  const todayFocusWorkSec = todayWorkSessions.reduce(
    (sum, s) => sum + s.actualDurationSec,
    0
  );
  const todayStopwatchSec = todayStopwatchLogs.reduce(
    (sum, l) => sum + l.durationSec,
    0
  );
  const totalWorkedTodayMin = Math.round(
    (todayFocusWorkSec + todayStopwatchSec) / 60
  );
  const todayScheduledMinutes = todayAllTasks
    .filter((t) => t.status !== 'completed')
    .reduce((sum, t) => sum + (getTaskDurationMinutes(t) ?? 0), 0);

  const needsBreakFromFocus =
    (totalWorkedTodayMin >= 90 && todayBreakSessions.length === 0) ||
    (todayWorkSessions.length >= 3 && todayBreakSessions.length === 0);
  const needsBreakFromSchedule = todayScheduledMinutes >= 240;

  if (needsBreakFromFocus || needsBreakFromSchedule) {
    const breakType: 'short_break' | 'long_break' =
      totalWorkedTodayMin >= 120 ? 'long_break' : 'short_break';
    suggestions.push({
      id: `rest_suggestion_${todayISO}_${
        needsBreakFromFocus ? totalWorkedTodayMin : todayScheduledMinutes
      }`,
      type: 'rest_suggestion',
      typeLabel: 'Nghỉ ngơi phục hồi',
      severity: 'info',
      title: 'Bạn nên dành một khoảng nghỉ ngắn để phục hồi tập trung',
      reason: needsBreakFromFocus
        ? `Hôm nay bạn đã làm việc tập trung ${totalWorkedTodayMin} phút (${todayWorkSessions.length} phiên Pomodoro) nhưng chưa ghi nhận phiên nghỉ nào.`
        : `Lịch hôm nay của bạn có tổng cộng ${(
            todayScheduledMinutes / 60
          ).toFixed(1)} giờ làm việc liên tục.`,
      evidence:
        breakType === 'long_break'
          ? 'Đề xuất nghỉ dài (15 phút) giúp giảm mệt mỏi nhận thức.'
          : 'Đề xuất nghỉ ngắn (5 phút) để mắt và não bộ phục hồi.',
      actionLabel:
        breakType === 'long_break'
          ? 'Mở phiên Nghỉ dài'
          : 'Mở phiên Nghỉ ngắn',
      actionDescription:
        'Chuyển đồng hồ Pomodoro sang chế độ nghỉ và mở trang Tập trung.',
      payload: {
        kind: 'start_break_mode',
        breakType,
      },
    });
  }

  // Sort urgent first, then warning, then info
  const sevWeight = { urgent: 3, warning: 2, info: 1 };
  return suggestions.sort(
    (a, b) => sevWeight[b.severity] - sevWeight[a.severity]
  );
}

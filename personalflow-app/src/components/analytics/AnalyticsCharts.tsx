import { BarChart3, PieChart, Target, TrendingUp } from 'lucide-react';
import React, { useState } from 'react';
import { GOAL_STATUS_LABELS } from '../../types/goal';
import {
  AnalyticsBucket,
  CategoryBreakdownItem,
  GoalProgressReportItem,
  HabitRateReportItem,
  PriorityBreakdownItem,
} from '../../utils/analytics';

interface EmptyChartStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}

const EmptyChartState: React.FC<EmptyChartStateProps> = ({
  icon: Icon,
  title,
  description,
}) => (
  <div className="flex flex-col items-center justify-center py-12 text-center">
    <Icon className="h-9 w-9 text-slate-300 dark:text-slate-700" />
    <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
      {title}
    </p>
    <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
      {description}
    </p>
  </div>
);

/* -------------------------------------------------------------------------- */
/* 1. Biểu đồ cột (Bar / Column Chart)                                        */
/* -------------------------------------------------------------------------- */
interface ColumnBarChartProps {
  buckets: AnalyticsBucket[];
  hasData: boolean;
}

export const ColumnBarChart: React.FC<ColumnBarChartProps> = ({
  buckets,
  hasData,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.totalTasks, b.completedTasks))
  );

  // Sparse X-axis labels when > 14 buckets
  const labelStride = buckets.length > 20 ? 5 : buckets.length > 12 ? 2 : 1;

  return (
    <section
      aria-label="Biểu đồ cột công việc"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ cột · Tiến độ công việc
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            So sánh tổng số việc và số việc hoàn thành theo mốc thời gian
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
            Tổng việc
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-blue-600 dark:bg-blue-500" />
            Hoàn thành
          </span>
        </div>
      </div>

      {!hasData || buckets.length === 0 ? (
        <EmptyChartState
          icon={BarChart3}
          title="Chưa có dữ liệu công việc trong kỳ"
          description="Biểu đồ cột sẽ hiển thị số lượng công việc thực tế ngay khi bạn tạo hoặc lên lịch công việc trong khoảng thời gian này."
        />
      ) : (
        <div className="mt-4">
          <div className="relative h-56 w-full">
            <svg
              viewBox={`0 0 ${Math.max(320, buckets.length * 32)} 190`}
              className="h-full w-full overflow-visible"
              preserveAspectRatio="none"
            >
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 158 - ratio * 138;
                return (
                  <line
                    key={ratio}
                    x1={0}
                    x2={Math.max(320, buckets.length * 32)}
                    y1={y}
                    y2={y}
                    className="stroke-slate-100 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                );
              })}

              {buckets.map((bucket, idx) => {
                const totalWidth = Math.max(320, buckets.length * 32);
                const slotW = totalWidth / buckets.length;
                const barW = Math.min(14, Math.max(4, slotW * 0.28));
                const centerX = idx * slotW + slotW / 2;

                const totalH = (bucket.totalTasks / maxVal) * 138;
                const doneH = (bucket.completedTasks / maxVal) * 138;

                const isHovered = hoveredIdx === idx;
                return (
                  <g
                    key={bucket.key}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={idx * slotW}
                      y={10}
                      width={slotW}
                      height={155}
                      fill="transparent"
                    />
                    {isHovered && (
                      <rect
                        x={idx * slotW + 2}
                        y={14}
                        width={Math.max(4, slotW - 4)}
                        height={146}
                        rx={4}
                        className="fill-slate-100/80 dark:fill-slate-800/60"
                      />
                    )}
                    {/* Total tasks bar */}
                    <rect
                      x={centerX - barW - 1}
                      y={158 - Math.max(bucket.totalTasks > 0 ? 3 : 0, totalH)}
                      width={barW}
                      height={Math.max(bucket.totalTasks > 0 ? 3 : 0, totalH)}
                      rx={2}
                      className="fill-slate-300 dark:fill-slate-600"
                    />
                    {/* Completed tasks bar */}
                    <rect
                      x={centerX + 1}
                      y={
                        158 - Math.max(bucket.completedTasks > 0 ? 3 : 0, doneH)
                      }
                      width={barW}
                      height={Math.max(bucket.completedTasks > 0 ? 3 : 0, doneH)}
                      rx={2}
                      className="fill-blue-600 dark:fill-blue-500"
                    />
                    {/* X-axis label */}
                    {(idx % labelStride === 0 || idx === buckets.length - 1) && (
                      <text
                        x={centerX}
                        y={178}
                        textAnchor="middle"
                        className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400"
                      >
                        {bucket.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-2 flex min-h-6 items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {hoveredIdx !== null && buckets[hoveredIdx] ? (
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {buckets[hoveredIdx].tooltipLabel}: {buckets[hoveredIdx].completedTasks}/
                {buckets[hoveredIdx].totalTasks} hoàn thành
                {buckets[hoveredIdx].overdueTasks > 0
                  ? ` · ${buckets[hoveredIdx].overdueTasks} quá hạn`
                  : ''}
              </span>
            ) : (
              <span>Di chuột vào từng cột để xem chi tiết số liệu</span>
            )}
            <span className="font-mono tabular-nums">Tối đa: {maxVal} việc</span>
          </div>
        </div>
      )}
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Biểu đồ đường (Line Chart)                                              */
/* -------------------------------------------------------------------------- */
interface TrendLineChartProps {
  buckets: AnalyticsBucket[];
  hasTimeData: boolean;
  hasHabitData: boolean;
}

export const TrendLineChart: React.FC<TrendLineChartProps> = ({
  buckets,
  hasTimeData,
  hasHabitData,
}) => {
  const [seriesMode, setSeriesMode] = useState<'work_time' | 'habit_rate'>(
    'work_time'
  );
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeHasData =
    seriesMode === 'work_time' ? hasTimeData : hasHabitData;

  const values = buckets.map((b) =>
    seriesMode === 'work_time' ? b.workMinutes : b.habitRate ?? 0
  );
  const maxVal =
    seriesMode === 'work_time' ? Math.max(10, ...values) : 100;

  const width = 560;
  const height = 165;
  const padX = 18;
  const padTop = 18;
  const plotH = 122;

  const points = buckets.map((b, idx) => {
    const x =
      buckets.length === 1
        ? width / 2
        : padX + (idx / (buckets.length - 1)) * (width - padX * 2);
    const val =
      seriesMode === 'work_time' ? b.workMinutes : b.habitRate ?? 0;
    const y = padTop + plotH - (val / maxVal) * plotH;
    return { x, y, val, bucket: b };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPoints =
    points.length > 0
      ? `${points[0].x},${padTop + plotH} ${polylinePoints} ${
          points[points.length - 1].x
        },${padTop + plotH}`
      : '';

  const labelStride = buckets.length > 20 ? 5 : buckets.length > 12 ? 2 : 1;

  return (
    <section
      aria-label="Biểu đồ đường xu hướng"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ đường · Xu hướng theo thời gian
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {seriesMode === 'work_time'
              ? 'Số phút tập trung & thực tế làm việc qua các mốc'
              : 'Tỷ lệ hoàn thành thói quen theo ngày (%)'}
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setSeriesMode('work_time')}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              seriesMode === 'work_time'
                ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Làm việc (phút)
          </button>
          <button
            type="button"
            onClick={() => setSeriesMode('habit_rate')}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              seriesMode === 'habit_rate'
                ? 'bg-white text-emerald-600 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Thói quen (%)
          </button>
        </div>
      </div>

      {!activeHasData || buckets.length === 0 ? (
        <EmptyChartState
          icon={TrendingUp}
          title={
            seriesMode === 'work_time'
              ? 'Chưa có dữ liệu tập trung & bấm giờ'
              : 'Chưa có dữ liệu thói quen trong kỳ'
          }
          description={
            seriesMode === 'work_time'
              ? 'Hãy sử dụng đồng hồ Pomodoro hoặc bộ bấm giờ ở trang Tập trung để ghi nhận thời gian làm việc thực tế.'
              : 'Tạo và đánh dấu thói quen hằng ngày để xem xu hướng duy trì tại đây.'
          }
        />
      ) : (
        <div className="mt-4">
          <div className="relative h-56 w-full">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-full w-full overflow-visible"
              preserveAspectRatio="none"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                const y = padTop + plotH - r * plotH;
                return (
                  <line
                    key={r}
                    x1={padX}
                    x2={width - padX}
                    y1={y}
                    y2={y}
                    className="stroke-slate-100 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                );
              })}

              {points.length > 1 && (
                <>
                  <polygon
                    points={areaPoints}
                    className={
                      seriesMode === 'work_time'
                        ? 'fill-blue-500/10 dark:fill-blue-400/10'
                        : 'fill-emerald-500/10 dark:fill-emerald-400/10'
                    }
                  />
                  <polyline
                    fill="none"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={polylinePoints}
                    className={
                      seriesMode === 'work_time'
                        ? 'stroke-blue-600 dark:stroke-blue-400'
                        : 'stroke-emerald-600 dark:stroke-emerald-400'
                    }
                  />
                </>
              )}

              {points.map((pt, idx) => {
                const isHovered = hoveredIdx === idx;
                return (
                  <g
                    key={pt.bucket.key}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isHovered ? 5.5 : points.length > 18 ? 2.5 : 3.5}
                      className={
                        seriesMode === 'work_time'
                          ? 'fill-blue-600 stroke-white stroke-2 dark:fill-blue-400 dark:stroke-slate-900'
                          : 'fill-emerald-600 stroke-white stroke-2 dark:fill-emerald-400 dark:stroke-slate-900'
                      }
                    />
                    {(idx % labelStride === 0 || idx === points.length - 1) && (
                      <text
                        x={pt.x}
                        y={height - 4}
                        textAnchor="middle"
                        className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400"
                      >
                        {pt.bucket.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-2 flex min-h-6 items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {hoveredIdx !== null && points[hoveredIdx] ? (
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {points[hoveredIdx].bucket.tooltipLabel}:{' '}
                {seriesMode === 'work_time'
                  ? `${points[hoveredIdx].bucket.workMinutes} phút làm việc (${points[hoveredIdx].bucket.focusMinutes}p Pomodoro)`
                  : points[hoveredIdx].bucket.habitRate !== null
                  ? `${points[hoveredIdx].bucket.habitRate}% hoàn thành thói quen`
                  : 'Không có lịch thói quen'}
              </span>
            ) : (
              <span>Di chuột vào từng điểm dữ liệu để xem chi tiết</span>
            )}
            <span className="font-mono tabular-nums">
              Đỉnh: {Math.max(0, ...values)}
              {seriesMode === 'work_time' ? 'p' : '%'}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Biểu đồ tròn (Pie / Donut Chart)                                        */
/* -------------------------------------------------------------------------- */
interface CategoryPieChartProps {
  byCategory: CategoryBreakdownItem[];
  totalTasks: number;
}

export const CategoryPieChart: React.FC<CategoryPieChartProps> = ({
  byCategory,
  totalTasks,
}) => {
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);

  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const slices = byCategory.map((item) => {
    const fraction = totalTasks > 0 ? item.total / totalTasks : 0;
    const strokeLength = fraction * circumference;
    const slice = {
      ...item,
      strokeDasharray: `${strokeLength} ${circumference}`,
      strokeDashoffset: -cumulativeOffset,
    };
    cumulativeOffset += strokeLength;
    return slice;
  });

  const activeSlice = hoveredCat
    ? slices.find((s) => s.categoryId === hoveredCat)
    : null;

  return (
    <section
      aria-label="Biểu đồ tròn phân bổ theo danh mục"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Biểu đồ tròn · Công việc theo danh mục
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Tỷ trọng phân bổ các đầu việc trong khoảng thời gian đã chọn
        </p>
      </div>

      {byCategory.length === 0 || totalTasks === 0 ? (
        <EmptyChartState
          icon={PieChart}
          title="Chưa có công việc để phân tích danh mục"
          description="Tạo công việc và gán danh mục để xem biểu đồ tỷ trọng thực tế."
        />
      ) : (
        <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
          <div className="relative h-44 w-44 shrink-0">
            <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                strokeWidth="22"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              {slices.map((slice) => (
                <circle
                  key={slice.categoryId}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={hoveredCat === slice.categoryId ? 26 : 22}
                  strokeDasharray={slice.strokeDasharray}
                  strokeDashoffset={slice.strokeDashoffset}
                  onMouseEnter={() => setHoveredCat(slice.categoryId)}
                  onMouseLeave={() => setHoveredCat(null)}
                  className="cursor-pointer transition-all duration-150"
                />
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {activeSlice ? `${activeSlice.percentage}%` : totalTasks}
              </span>
              <span className="max-w-24 truncate text-[11px] text-slate-500 dark:text-slate-400">
                {activeSlice ? activeSlice.name : 'Tổng việc'}
              </span>
            </div>
          </div>

          <ul className="w-full flex-1 space-y-2.5">
            {slices.map((item) => (
              <li
                key={item.categoryId}
                onMouseEnter={() => setHoveredCat(item.categoryId)}
                onMouseLeave={() => setHoveredCat(null)}
                className="flex items-center justify-between gap-3 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {item.name}
                  </span>
                </div>
                <span className="shrink-0 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {item.total} việc ({item.percentage}%)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Biểu đồ tiến độ (Priority, Goals, Habits Progress Bars)                 */
/* -------------------------------------------------------------------------- */
interface ProgressChartsSectionProps {
  byPriority: PriorityBreakdownItem[];
  hasTasks: boolean;
  goalProgressList: GoalProgressReportItem[];
  habitRateList: HabitRateReportItem[];
}

export const ProgressChartsSection: React.FC<ProgressChartsSectionProps> = ({
  byPriority,
  hasTasks,
  goalProgressList,
  habitRateList,
}) => {
  return (
    <div className="space-y-6">
      {/* Priority Breakdown Progress */}
      <section
        aria-label="Biểu đồ tiến độ theo mức ưu tiên"
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ tiến độ · Công việc theo mức ưu tiên
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Số lượng và mức độ hoàn tất cho từng nhóm ưu tiên
          </p>
        </div>

        {!hasTasks ? (
          <EmptyChartState
            icon={BarChart3}
            title="Chưa có dữ liệu mức độ ưu tiên"
            description="Không có công việc nào trong khoảng thời gian đã chọn."
          />
        ) : (
          <div className="mt-4 space-y-3.5">
            {byPriority.map((item) => {
              const doneRate =
                item.total > 0
                  ? Math.round((item.completed / item.total) * 100)
                  : 0;
              return (
                <div key={item.priority} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {item.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.completed}/{item.total} xong ({item.percentage}% tổng việc)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${item.total > 0 ? Math.max(4, doneRate) : 0}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Goals & Habits Real Progress Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section
          aria-label="Biểu đồ tiến độ mục tiêu"
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tiến độ mục tiêu ({goalProgressList.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tính trực tiếp từ các nhiệm vụ gắn kèm đã hoàn thành
            </p>
          </div>

          {goalProgressList.length === 0 ? (
            <EmptyChartState
              icon={Target}
              title="Chưa có mục tiêu nào"
              description="Tạo mục tiêu và gắn công việc thực tế tại trang Mục tiêu để theo dõi tiến độ."
            />
          ) : (
            <div className="mt-4 space-y-4">
              {goalProgressList.map((goal) => (
                <div key={goal.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      {goal.title}
                    </span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                      {goal.progressPercent}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        goal.status === 'behind'
                          ? 'bg-red-600 dark:bg-red-500'
                          : goal.status === 'completed'
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-blue-600 dark:bg-blue-500'
                      }`}
                      style={{ width: `${goal.progressPercent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {GOAL_STATUS_LABELS[goal.status]} · {goal.completedTasks}/
                    {goal.totalTasks} nhiệm vụ · {goal.timeRemainingLabel}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          aria-label="Tỷ lệ duy trì thói quen"
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tỷ lệ duy trì thói quen ({habitRateList.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tỷ lệ hoàn thành trên tổng số ngày có lịch trong kỳ báo cáo
            </p>
          </div>

          {habitRateList.length === 0 ? (
            <EmptyChartState
              icon={TrendingUp}
              title="Chưa có thói quen nào"
              description="Thiết lập thói quen hằng ngày hoặc theo thứ để đo lường tỷ lệ duy trì."
            />
          ) : (
            <div className="mt-4 space-y-4">
              {habitRateList.map((h) => (
                <div key={h.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      {h.name}
                    </span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {h.ratePercent}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${h.ratePercent}%`,
                        backgroundColor: h.color,
                      }}
                    />
                  </div>
                  <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    Hoàn thành {h.completedDays}/{h.scheduledDays} ngày có lịch
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  FileText,
  Flame,
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Target,
  Timer,
  X,
} from 'lucide-react';
import React from 'react';
import { NavSection, ThemeMode } from '../types/task';
import { OnlineStatusBadge, PWAInstallButton } from './PWAStatusAndInstall';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isReady: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard, isReady: true },
  { id: 'calendar', label: 'Lịch', icon: CalendarDays, isReady: true },
  { id: 'tasks', label: 'Công việc', icon: CheckSquare, isReady: true },
  { id: 'goals', label: 'Mục tiêu', icon: Target, isReady: true },
  { id: 'habits', label: 'Thói quen', icon: Flame, isReady: true },
  { id: 'focus', label: 'Tập trung', icon: Timer, isReady: true },
  { id: 'notes', label: 'Ghi chú', icon: FileText, isReady: true },
  { id: 'analytics', label: 'Thống kê', icon: BarChart3, isReady: true },
  { id: 'settings', label: 'Cài đặt', icon: Settings, isReady: true },
];

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeTaskCount: number;
  isOnline: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  theme,
  onToggleTheme,
  activeTaskCount,
  isOnline,
  mobileOpen,
  onCloseMobile,
}) => {
  const handleSelect = (section: NavSection) => {
    onSelectSection(section);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-white px-3.5 py-5 dark:bg-slate-900">
      <div>
        {/* Brand Mark & Online Status */}
        <div className="flex items-center justify-between gap-2 px-2.5 pb-4">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="text-left text-lg font-bold tracking-tight text-slate-900 focus:outline-none dark:text-slate-100"
          >
            PersonalFlow
          </button>
          <div className="flex items-center gap-1.5">
            <OnlineStatusBadge isOnline={isOnline} />
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng thanh điều hướng"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Điều hướng chính" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>

                {item.id === 'tasks' && activeTaskCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {activeTaskCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Install & Theme Controls */}
      <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[42px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <span className="flex items-center gap-3 whitespace-nowrap">
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-slate-500" />
            )}
            <span>{theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}</span>
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-64 max-w-[80vw] border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};

interface MobileHeaderProps {
  currentLabel: string;
  theme: ThemeMode;
  isOnline: boolean;
  onOpenMenu: () => void;
  onToggleTheme: () => void;
  onOpenQuickAdd: () => void;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({
  currentLabel,
  theme,
  isOnline,
  onOpenMenu,
  onToggleTheme,
  onOpenQuickAdd,
}) => {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95 sm:px-4 lg:hidden">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Mở menu điều hướng"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
          {currentLabel}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <OnlineStatusBadge isOnline={isOnline} compact />
        <PWAInstallButton variant="compact" />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={onOpenQuickAdd}
          className="inline-flex h-10 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">Thêm</span>
        </button>
      </div>
    </header>
  );
};

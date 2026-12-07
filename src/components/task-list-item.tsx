import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { memo } from "react";
import type { Task } from "../types.js";
import { formatCompactTaskDate, formatTaskDate } from "../utils/date.js";
import { taskDueStatus } from "../utils/task-dates.js";
import { isChecklistItemCompleted, isChecklistTask, priorityLabel } from "../utils/task.js";

const checklistShortcutKeys: readonly Keyboard.KeyEquivalent[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const dueColors = { overdue: Color.Red, today: Color.Orange, tomorrow: Color.Blue };

export const TaskListItem = memo(function TaskListItem({
  showStartDate,
  task,
  isPinned,
  timeZone,
  onComplete,
  onReopen,
  onUndoCompletion,
  onPostponeToToday,
  onEdit,
  onTogglePin,
  onProjectFilter,
  onUpdateChecklistItem,
  onRefresh,
}: {
  showStartDate: boolean;
  task: Task;
  isPinned?: boolean;
  timeZone: string;
  onComplete?: (task: Task) => Promise<void>;
  onUndoCompletion?: () => Promise<void>;
  onReopen?: (task: Task) => Promise<void>;
  onPostponeToToday: (task: Task, timeZone: string) => Promise<void>;
  onEdit?: (task: Task) => void;
  onTogglePin?: (task: Task) => Promise<void>;
  onProjectFilter?: () => void;
  onUpdateChecklistItem?: (task: Task, itemIndex: number) => Promise<void>;
  onRefresh?: () => Promise<void>;
}) {
  if (task.status === 2) {
    return (
      <List.Item
        id={`completed-${task.id}`}
        title={task.title}
        icon={{ source: Icon.CheckCircle, tintColor: Color.SecondaryText }}
        accessories={
          task.completedTime
            ? [{ text: formatCompactTaskDate(task.completedTime, timeZone), tooltip: "完成日期" }]
            : undefined
        }
        detail={<List.Item.Detail markdown={taskMarkdown(task, timeZone, showStartDate)} />}
        actions={
          <ActionPanel>
            {onEdit && <Action title="编辑任务" icon={Icon.Pencil} onAction={() => onEdit(task)} />}
            {onReopen && (
              <Action
                title="取消完成"
                icon={Icon.ArrowCounterClockwise}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                onAction={() => onReopen(task)}
              />
            )}
            <Action.CopyToClipboard title="复制任务标题" content={task.title} />
            {onUndoCompletion && <UndoCompletionAction onAction={onUndoCompletion} />}
            {onProjectFilter && <ProjectFilterAction onAction={onProjectFilter} />}
            {onRefresh && (
              <Action
                title="刷新任务"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={onRefresh}
              />
            )}
          </ActionPanel>
        }
      />
    );
  }
  const dueDate = formatCompactTaskDate(task.dueDate, timeZone);
  const dueStatus = taskDueStatus(task, timeZone);
  const dueColor = dueStatus && dueColors[dueStatus];

  return (
    <List.Item
      id={task.id}
      icon={{
        source: Icon.Circle,
        tintColor:
          task.priority === 5
            ? Color.Red
            : task.priority === 3
              ? Color.Orange
              : task.priority === 1
                ? Color.Blue
                : Color.SecondaryText,
      }}
      title={task.title}
      accessories={dueDate ? [{ text: dueColor ? { value: dueDate, color: dueColor } : dueDate }] : undefined}
      detail={<List.Item.Detail markdown={taskMarkdown(task, timeZone, showStartDate)} />}
      actions={
        <ActionPanel>
          {onEdit && <Action title="编辑任务" icon={Icon.Pencil} onAction={() => onEdit(task)} />}
          {onComplete && (
            <Action
              title="完成任务"
              icon={Icon.CheckCircle}
              shortcut={onEdit ? { modifiers: ["cmd"], key: "return" } : undefined}
              onAction={() => onComplete(task)}
            />
          )}
          {dueStatus === "overdue" && (
            <Action
              title="截止日期顺延至今天"
              icon={Icon.Calendar}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onAction={() => onPostponeToToday(task, timeZone)}
            />
          )}
          {onTogglePin && (
            <Action
              title={isPinned ? "取消置顶" : "置顶任务"}
              icon={isPinned ? Icon.PinDisabled : Icon.Pin}
              shortcut={{ modifiers: ["cmd"], key: "p" }}
              onAction={() => onTogglePin(task)}
            />
          )}
          {onUndoCompletion && <UndoCompletionAction onAction={onUndoCompletion} />}
          {onProjectFilter && <ProjectFilterAction onAction={onProjectFilter} />}
          <ChecklistActions task={task} onUpdateChecklistItem={onUpdateChecklistItem} />
          <Action.CopyToClipboard
            title="复制任务标题"
            content={task.title}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
          <Action.CopyToClipboard
            title="复制任务 ID"
            content={`taskId=${task.id}\nprojectId=${task.projectId}`}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          {onRefresh && (
            <Action
              title="刷新任务"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          )}
        </ActionPanel>
      }
    />
  );
});

export function UndoCompletionAction({ onAction }: { onAction: () => Promise<void> }) {
  return (
    <Action title="撤销上一次完成" icon={Icon.Undo} shortcut={{ modifiers: ["cmd"], key: "z" }} onAction={onAction} />
  );
}

export function ProjectFilterAction({ onAction }: { onAction: () => void }) {
  return (
    <Action
      title="按清单筛选"
      icon={Icon.Filter}
      shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
      onAction={onAction}
    />
  );
}

function taskMarkdown(task: Task, timeZone: string, showStartDate: boolean): string {
  const date = (value: string) => formatTaskDate(value, timeZone, Boolean(task.isAllDay));
  const summary = [
    escapeMarkdown(task.projectName || "收集箱"),
    task.priority && `${priorityLabel(task.priority)}优先级`,
    task.reminders?.length && `${task.reminders.length} 个提醒`,
  ]
    .filter(Boolean)
    .join(" · ");
  const schedule = [
    showStartDate && task.startDate && `开始 ${date(task.startDate)}`,
    task.dueDate && `截止 ${date(task.dueDate)}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const notes = isChecklistTask(task) ? task.desc || task.content : task.content || task.desc;
  const items = task.items ?? [];
  const completed = items.filter(isChecklistItemCompleted).length;
  const checklist = items.length
    ? `**检查项 ${completed}/${items.length}**\n\n${items
        .map((item) => `- ${isChecklistItemCompleted(item) ? "☑" : "☐"} ${escapeMarkdown(item.title)}`)
        .join("\n")}`
    : "";

  // The detail renderer collapses empty Markdown lines.
  const completion =
    task.status === 2 && task.completedTime && `完成于 ${formatTaskDate(task.completedTime, timeZone)}`;
  return [`## ${escapeMarkdown(task.title)}`, "&nbsp;", summary, completion, schedule, notes, checklist]
    .filter(Boolean)
    .join("\n\n");
}

function ChecklistActions({
  task,
  onUpdateChecklistItem,
}: {
  task: Task;
  onUpdateChecklistItem?: (task: Task, itemIndex: number) => Promise<void>;
}) {
  if (!onUpdateChecklistItem || !task.items?.length) return null;

  return (
    <ActionPanel.Submenu title="检查项" icon={Icon.CheckList}>
      {task.items.map((item, index) => {
        const key = checklistShortcutKeys[index];
        return (
          <Action
            key={item.id ?? index}
            title={item.title}
            icon={isChecklistItemCompleted(item) ? Icon.CheckCircle : Icon.Circle}
            shortcut={key ? { modifiers: ["cmd"], key } : undefined}
            onAction={() => onUpdateChecklistItem(task, index)}
          />
        );
      })}
    </ActionPanel.Submenu>
  );
}

function escapeMarkdown(value: string): string {
  return value.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
}

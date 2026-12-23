import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { memo } from "react";
import type { Task, TaskComment } from "../types.js";
import { formatCompactTaskDate, formatTaskDate } from "../utils/date.js";
import { parseTaskDate, taskDueStatus } from "../utils/task-dates.js";
import { isChecklistItemCompleted, isChecklistTask, priorityLabel } from "../utils/task.js";

const checklistShortcutKeys: readonly Keyboard.KeyEquivalent[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const dueColors = { overdue: Color.Red, today: Color.Orange, tomorrow: Color.Blue };

export const TaskListItem = memo(function TaskListItem({
  showStartDate,
  task,
  comments,
  isPinned,
  timeZone,
  onComplete,
  onDelete,
  onReopen,
  onUndoCompletion,
  onPostponeToToday,
  onEdit,
  onTogglePin,
  onUpdateChecklistItem,
  onRefresh,
}: {
  showStartDate: boolean;
  task: Task;
  comments?: TaskComment[] | null;
  isPinned?: boolean;
  timeZone: string;
  onComplete?: (task: Task) => Promise<void>;
  onUndoCompletion?: () => Promise<void>;
  onDelete?: (task: Task) => Promise<void>;
  onReopen?: (task: Task) => Promise<void>;
  onPostponeToToday: (task: Task, timeZone: string) => Promise<void>;
  onEdit?: (task: Task) => void;
  onTogglePin?: (task: Task) => Promise<void>;
  onUpdateChecklistItem?: (task: Task, itemIndex: number) => Promise<void>;
  onRefresh?: () => Promise<void>;
}) {
  const deleteAction = onDelete && (
    <Action
      title="删除任务"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={{ modifiers: ["cmd"], key: "delete" }}
      onAction={() => onDelete(task)}
    />
  );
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
        detail={<List.Item.Detail markdown={taskMarkdown(task, timeZone, showStartDate, comments)} />}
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
            {onRefresh && (
              <Action
                title="刷新任务"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={onRefresh}
              />
            )}
            {deleteAction}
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
      detail={<List.Item.Detail markdown={taskMarkdown(task, timeZone, showStartDate, comments)} />}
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
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={() => onTogglePin(task)}
            />
          )}
          {onUndoCompletion && <UndoCompletionAction onAction={onUndoCompletion} />}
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
          {deleteAction}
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

function commentBody(text: string): string {
  const line = text.replace(/\r?\n/g, " ").trim();
  const links = /\[([^\]]+)\]\((https?:\/\/[^\s<>]+?)\)|https?:\/\/[^\s<>"，。；！？、（）【】]+/gi;
  let markdown = "";
  let offset = 0;
  for (const match of line.matchAll(links)) {
    const url = match[2] ?? match[0].replace(/[.,;:!?]+$/, "");
    markdown += escapeMarkdown(line.slice(offset, match.index));
    const target = url.replace(/\(/g, "%28").replace(/\)/g, "%29");
    markdown += "[" + escapeMarkdown(match[1] ?? url) + "](" + target + ")";
    offset = match.index + (match[2] ? match[0].length : url.length);
  }
  return markdown + escapeMarkdown(line.slice(offset));
}

function commentsMarkdown(comments: TaskComment[] | null | undefined, timeZone: string) {
  if (comments === null) return "### 评论\n\n加载失败，请按 ⌘R 重试。";
  if (!comments?.length) return "";
  const entries = comments.map((comment) => {
    const created = parseTaskDate(comment?.createdTime);
    const time = created && formatTaskDate(created, timeZone);
    const body = typeof comment?.title === "string" ? commentBody(comment.title) : "";
    return `- ${time ?? "时间未知"}：${comment?.replyCommentId ? "回复 · " : ""}${body || "（无文字）"}`;
  });
  return `### 评论 · ${comments.length}\n\n${entries.join("\n")}`;
}

function taskMarkdown(task: Task, timeZone: string, showStartDate: boolean, comments?: TaskComment[] | null): string {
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
    .join("\n\n");
  const notes = (isChecklistTask(task) ? task.desc || task.content : task.content || task.desc)?.trim();
  const items = task.items ?? [];
  const completed = items.filter(isChecklistItemCompleted).length;
  const checklist = items.length
    ? `### 检查项 · ${completed}/${items.length}\n\n${items
        .map((item) => `${isChecklistItemCompleted(item) ? "☑" : "☐"} ${escapeMarkdown(item.title)}`)
        .join("\n\n")}`
    : "";

  const completion =
    task.status === 2 && task.completedTime && `完成于 ${formatTaskDate(task.completedTime, timeZone)}`;
  const overview = [summary, completion, schedule].filter(Boolean).join("\n\n");
  // Tinycast collapses empty Markdown lines, so use one spacer between visible sections.
  return [
    `## ${escapeMarkdown(task.title)}`,
    overview,
    notes && `### 备注\n\n${notes}`,
    checklist,
    commentsMarkdown(comments, timeZone),
  ]
    .filter(Boolean)
    .join("\n\n&nbsp;\n\n");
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

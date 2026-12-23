import { Action, ActionPanel, Icon, List } from "@raycast/api";
import type { ComponentProps } from "react";
import type { Task, TaskComment } from "../types.js";
import type { TaskGroup } from "../utils/task.js";
import { didaTimeZone } from "../utils/timezone.js";
import { TaskListItem, UndoCompletionAction } from "./task-list-item.js";

type TaskGroupListProps = {
  showStartDate: boolean;
  isLoading: boolean;
  searchBarPlaceholder: string;
  searchBarAccessory?: ComponentProps<typeof List>["searchBarAccessory"];
  onSelectionChange?: (id: string | null) => void;
  commentsByTask?: ReadonlyMap<string, TaskComment[] | null>;
  onSearchTextChange: (text: string) => void;
  taskGroups: TaskGroup[];
  onComplete: (task: Task) => Promise<void>;
  onUndoCompletion?: () => Promise<void>;
  onDelete?: (task: Task) => Promise<void>;
  onReopen?: (task: Task) => Promise<void>;
  onPostponeToToday: (task: Task, timeZone: string) => Promise<void>;
  onEdit?: (task: Task) => void;
  onTogglePin?: (task: Task) => Promise<void>;
  onUpdateChecklistItem: (task: Task, itemIndex: number) => Promise<void>;
  onRefresh?: () => Promise<void>;
};

export function TaskGroupList({
  showStartDate,
  isLoading,
  searchBarPlaceholder,
  searchBarAccessory,
  onSelectionChange,
  commentsByTask,
  onSearchTextChange,
  taskGroups,
  onComplete,
  onDelete,
  onReopen,
  onUndoCompletion,
  onPostponeToToday,
  onEdit,
  onTogglePin,
  onUpdateChecklistItem,
  onRefresh,
}: TaskGroupListProps) {
  const timeZone = didaTimeZone();
  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder={searchBarPlaceholder}
      onSearchTextChange={onSearchTextChange}
      searchBarAccessory={searchBarAccessory}
      onSelectionChange={onSelectionChange}
      filtering={false}
      throttle
      actions={
        (onRefresh || onUndoCompletion) && (
          <ActionPanel>
            {onRefresh && <Action title="刷新任务" icon={Icon.ArrowClockwise} onAction={onRefresh} />}
            {onUndoCompletion && <UndoCompletionAction onAction={onUndoCompletion} />}
          </ActionPanel>
        )
      }
    >
      <List.EmptyView icon={Icon.CheckList} title="没有匹配的任务" />
      {taskGroups.map((group) => (
        <List.Section key={group.key} title={group.title} subtitle={`${group.tasks.length}`}>
          {group.tasks.map((task) => (
            <TaskListItem
              key={task.id}
              task={task}
              comments={commentsByTask?.get(`${task.projectId}:${task.id}`)}
              isPinned={group.isPinned}
              showStartDate={showStartDate}
              timeZone={timeZone}
              onDelete={onDelete}
              onReopen={onReopen}
              onUndoCompletion={onUndoCompletion}
              onComplete={onComplete}
              onPostponeToToday={onPostponeToToday}
              onEdit={onEdit}
              onTogglePin={onTogglePin}
              onUpdateChecklistItem={onUpdateChecklistItem}
              onRefresh={onRefresh}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

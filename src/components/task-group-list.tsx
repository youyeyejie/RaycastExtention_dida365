import { Action, ActionPanel, Icon, List } from "@raycast/api";
import type { Task } from "../types.js";
import type { TaskGroup } from "../utils/task.js";
import { didaTimeZone } from "../utils/timezone.js";
import { ProjectFilterAction, TaskListItem } from "./task-list-item.js";

type TaskGroupListProps = {
  isLoading: boolean;
  searchBarPlaceholder: string;
  onProjectFilter?: () => void;
  onSearchTextChange: (text: string) => void;
  taskGroups: TaskGroup[];
  onComplete: (task: Task) => Promise<void>;
  onReopen?: (task: Task) => Promise<void>;
  onPostponeToToday: (task: Task, timeZone: string) => Promise<void>;
  onEdit?: (task: Task) => void;
  onTogglePin?: (task: Task) => Promise<void>;
  onUpdateChecklistItem: (task: Task, itemIndex: number) => Promise<void>;
  onRefresh?: () => Promise<void>;
};

export function TaskGroupList({
  isLoading,
  searchBarPlaceholder,
  onProjectFilter,
  onSearchTextChange,
  taskGroups,
  onComplete,
  onReopen,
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
      filtering={false}
      throttle
      actions={
        (onProjectFilter || onRefresh) && (
          <ActionPanel>
            {onProjectFilter && <ProjectFilterAction onAction={onProjectFilter} />}
            {onRefresh && <Action title="刷新任务" icon={Icon.ArrowClockwise} onAction={onRefresh} />}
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
              isPinned={group.isPinned}
              timeZone={timeZone}
              onReopen={onReopen}
              onComplete={onComplete}
              onPostponeToToday={onPostponeToToday}
              onEdit={onEdit}
              onTogglePin={onTogglePin}
              onProjectFilter={onProjectFilter}
              onUpdateChecklistItem={onUpdateChecklistItem}
              onRefresh={onRefresh}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

import type { ChecklistItem, Task, TaskPriority } from "../types.js";
import { parseTaskDate, taskDueStatus } from "./task-dates.js";
import { didaTimeZone } from "./timezone.js";

export function priorityLabel(priority?: TaskPriority): string {
  switch (priority) {
    case 5:
      return "高";
    case 3:
      return "中";
    case 1:
      return "低";
    default:
      return "无";
  }
}

export function taskSearchText(task: Task): string {
  return [
    task.title,
    task.content,
    task.desc,
    task.dueDate,
    task.projectName,
    ...(task.items?.map((item) => item.title) ?? []),
  ]
    .filter(Boolean)
    .join(" ");
}

export function filterTasksBySearch(tasks: Task[], searchText: string): Task[] {
  const query = searchText.trim().toLowerCase();

  if (!query) {
    return tasks;
  }

  return tasks.filter((task) => taskSearchText(task).toLowerCase().includes(query));
}

export function openTasksOnly(tasks: Task[]): Task[] {
  return tasks.filter((task) => task.status !== 2);
}

export function isChecklistItemCompleted(item: ChecklistItem): boolean {
  return item.status === 1;
}

export function isChecklistTask(task: Task): boolean {
  return task.kind === "CHECKLIST" || Boolean(task.items?.length);
}

export type TaskGroup = {
  key: string;
  title: string;
  tasks: Task[];
  isPinned?: boolean;
};

export function groupTasksWithPins(tasks: Task[], pinnedIds: readonly string[]): TaskGroup[] {
  const pinnedSet = new Set(pinnedIds);
  const remaining: Task[] = [];
  const pinned: Task[] = [];
  for (const task of sortOpenTasks(tasks)) {
    if (pinnedSet.has(task.id)) pinned.push(task);
    else remaining.push(task);
  }

  const groups = groupTasksByProject(remaining);
  return pinned.length ? [{ key: "pinned-tasks", title: "置顶", tasks: pinned, isPinned: true }, ...groups] : groups;
}

const priorityPoints: Record<TaskPriority, number> = { 0: 0, 1: 1, 3: 2, 5: 3 };
const deadlinePoints = { overdue: 4, today: 3, tomorrow: 2 };

function sortOpenTasks(tasks: Task[]): Task[] {
  const now = new Date();
  const timeZone = didaTimeZone();
  const ranked = tasks.map((task) => {
    const due = parseTaskDate(task.dueDate);
    const status = due && taskDueStatus(task, timeZone, now);
    const urgency = status ? deadlinePoints[status] : due ? 1 : 0;
    const updated = parseTaskDate(task.modifiedTime) ?? parseTaskDate(task.createdTime);
    return {
      task,
      score: urgency + (priorityPoints[task.priority ?? 0] ?? 0),
      deadline: due?.getTime() ?? Infinity,
      activity: updated?.getTime() ?? -Infinity,
    };
  });
  ranked.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (a.deadline !== b.deadline) return a.deadline - b.deadline;
    if (a.activity !== b.activity) return b.activity - a.activity;
    return 0;
  });
  return ranked.map(({ task }) => task);
}

export function groupTasksByProject(tasks: Task[]): TaskGroup[] {
  const groups = new Map<string, TaskGroup>();

  for (const task of tasks) {
    const title = projectSectionTitle(task);
    const key = task.projectId || title;
    const group = groups.get(key);

    if (group) {
      group.tasks.push(task);
    } else {
      groups.set(key, { key, title, tasks: [task] });
    }
  }

  return [...groups.values()].sort(compareTaskGroups);
}

function projectSectionTitle(task: Task): string {
  const projectName = task.projectName?.trim();

  if (!projectName || isInboxProject(projectName)) {
    return "收集箱";
  }

  return projectName;
}

export function isInboxProject(projectName: string): boolean {
  return ["inbox", "收集箱", "收件箱"].includes(projectName.toLowerCase());
}

function compareTaskGroups(a: TaskGroup, b: TaskGroup): number {
  const aIndex = preferredSectionOrder(a.title);
  const bIndex = preferredSectionOrder(b.title);

  if (aIndex !== bIndex) {
    return aIndex - bIndex;
  }

  return a.title.localeCompare(b.title, "zh-Hans-CN");
}

function preferredSectionOrder(title: string): number {
  return title === "收集箱" ? 0 : 1;
}

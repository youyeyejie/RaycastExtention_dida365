import type { ChecklistItem, Task, TaskPriority } from "../types.js";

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
  const remaining = new Map(tasks.map((task) => [task.id, task]));
  const pinned: Task[] = [];
  for (const id of pinnedIds) {
    const task = remaining.get(id);
    if (task) {
      pinned.push(task);
      remaining.delete(id);
    }
  }

  const groups = groupTasksByProject([...remaining.values()]);
  return pinned.length ? [{ key: "pinned-tasks", title: "置顶", tasks: pinned, isPinned: true }, ...groups] : groups;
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

function isInboxProject(projectName: string): boolean {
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

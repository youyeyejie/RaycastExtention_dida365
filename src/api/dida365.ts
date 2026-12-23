import { getPreferenceValues } from "@raycast/api";
import { MissingApiTokenError, openDidaSettingsOnce } from "../setup.js";
import type { CreateTaskInput, Project, ProjectData, Task, TaskComment } from "../types.js";

const API_BASE_URL = "https://api.dida365.com/open/v1";

class Dida365Error extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly body?: string,
  ) {
    super(message);
    this.name = "Dida365Error";
  }
}

function preferences() {
  const values = getPreferenceValues<Preferences>();
  return {
    apiToken: values.apiToken?.trim(),
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { apiToken } = preferences();

  if (!apiToken) {
    await openDidaSettingsOnce();
    throw new MissingApiTokenError();
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Dida365Error(`滴答清单接口请求失败（HTTP ${response.status}）`, response.status, body);
  }

  const body = await response.text();

  if (!body) {
    return undefined as T;
  }

  return JSON.parse(body) as T;
}

export async function listProjects(): Promise<Project[]> {
  const projects = await request<Project[]>("/project");
  return projects.filter((project) => !project.closed);
}

export async function getProjectData(projectId: string): Promise<ProjectData> {
  return request<ProjectData>(`/project/${encodeURIComponent(projectId)}/data`);
}

export async function listTaskComments(projectId: string, taskId: string): Promise<TaskComment[]> {
  const comments = await request<TaskComment[]>(
    `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}/comments`,
  );
  if (!comments) return [];
  if (!Array.isArray(comments)) throw new Error("评论数据格式异常");
  return comments;
}

export async function listOpenTasks() {
  const projects = await listProjects();
  if (!projects.some((project) => project.id === "inbox" || /^(inbox|收集箱|收件箱)$/i.test(project.name.trim()))) {
    projects.unshift({ id: "inbox", name: "收集箱" });
  }

  const results = await Promise.allSettled(projects.map((project) => loadProjectTasks(project)));
  const failedProjects: string[] = [];
  const resolvedProjects = new Map<string, Project>();
  const tasks = new Map<string, Task>();
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      failedProjects.push(projects[index].name);
      return;
    }
    const { project, tasks: loaded } = result.value;
    resolvedProjects.set(project.id, project);
    for (const task of loaded) {
      const projectId = task.projectId && task.projectId !== "inbox" ? task.projectId : project.id;
      tasks.set(task.id, { ...task, projectId, projectName: project.name, projectColor: project.color });
    }
  });
  return { tasks: [...tasks.values()], projects: [...resolvedProjects.values()], failedProjects };
}

async function loadProjectTasks(project: Project): Promise<{ project: Project; tasks: Task[] }> {
  let data: ProjectData;
  try {
    data = await getProjectData(project.id);
  } catch (error) {
    if (project.id !== "inbox" || !(error instanceof Dida365Error) || ![400, 404].includes(error.status ?? 0)) {
      throw error;
    }
    data = {
      tasks: await request<Task[]>("/task/filter", {
        method: "POST",
        body: JSON.stringify({ projectIds: ["inbox"], status: [0] }),
      }),
    };
  }
  const tasks = data.tasks ?? [];
  const resolved = { ...project, ...data.project };
  // Inbox data can omit project metadata or return the alias alongside concrete task project IDs.
  if (resolved.id === "inbox") {
    resolved.id = tasks.find((task) => task.projectId && task.projectId !== "inbox")?.projectId ?? resolved.id;
  }
  return { project: resolved, tasks };
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  return request<Task>("/task", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function listRecentlyCompletedTasks(): Promise<Task[]> {
  const now = Date.now();
  const body = {
    startDate: new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString().replace(/Z$/, "+0000"),
    endDate: new Date(now).toISOString().replace(/Z$/, "+0000"),
  };
  return (await request<Task[]>("/task/completed", { method: "POST", body: JSON.stringify(body) })) ?? [];
}

type TaskUpdate = Pick<Task, "id" | "projectId"> & Partial<Task>;

export async function updateTask(task: TaskUpdate): Promise<Task | undefined> {
  return request<Task>(`/task/${encodeURIComponent(task.id)}`, {
    method: "POST",
    body: JSON.stringify(toApiTask(task)),
  });
}

export async function moveTask(task: Pick<Task, "id" | "projectId">, toProjectId: string): Promise<void> {
  await request("/task/move", {
    method: "POST",
    body: JSON.stringify([{ taskId: task.id, fromProjectId: task.projectId, toProjectId }]),
  });
}

export async function deleteTask(task: Pick<Task, "id" | "projectId">): Promise<void> {
  await request<void>(`/project/${encodeURIComponent(task.projectId)}/task/${encodeURIComponent(task.id)}`, {
    method: "DELETE",
  });
}

export async function completeTask(task: Pick<Task, "id" | "projectId">): Promise<void> {
  await request<void>(`/project/${encodeURIComponent(task.projectId)}/task/${encodeURIComponent(task.id)}/complete`, {
    method: "POST",
  });
}

export function describeApiError(error: unknown): string {
  if (error instanceof Dida365Error) {
    const detail = error.body ? ` ${error.body.slice(0, 180)}` : "";
    return `${error.message}${detail}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "未知错误";
}

function toApiTask(task: TaskUpdate): TaskUpdate {
  const apiTask = { ...task };
  delete apiTask.projectName;
  delete apiTask.projectColor;

  return apiTask;
}

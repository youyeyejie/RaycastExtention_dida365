import { getPreferenceValues } from "@raycast/api";
import { randomBytes } from "node:crypto";
import type { Task } from "../types.js";

const WEB_API_URL = "https://api.dida365.com/api/v2";
const UNPINNED_TIME = "-1";
const device = JSON.stringify({
  platform: "web",
  channel: "website",
  name: "dida365",
  version: 6430,
  id: randomBytes(12).toString("hex"),
});

type WebTask = {
  id: string;
  projectId: string;
  etag?: string;
  status?: number;
  pinnedTime?: string | null;
};

type WebSnapshot = {
  inboxId?: string;
  syncTaskBean?: { update?: WebTask[] };
};

async function request<T>(
  token: string,
  path: "/user/status" | "/batch/check/0" | "/batch/task" | `/task/${string}`,
  body?: object,
): Promise<T> {
  if (!/^[A-Za-z0-9._~+/%=-]+$/.test(token)) {
    throw new Error("请在扩展设置中填写网页 Cookie t 的值。");
  }
  const url = `${WEB_API_URL}${path}`;
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: `t=${token}`,
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
      "X-Device": device,
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
  }).catch(() => {
    throw new Error("无法连接滴答清单网页接口。");
  });
  if ((response.url && response.url !== url) || response.status === 401 || response.status === 403) {
    throw new Error("网页会话无效或已过期，请重新登录滴答清单并更新扩展设置。");
  }
  if (!response.ok) throw new Error(`滴答清单网页接口请求失败（HTTP ${response.status}）。`);
  return response.json().catch(() => {
    throw new Error("网页接口未返回预期数据，请检查网页会话。");
  }) as Promise<T>;
}

export async function hasVipMembership(): Promise<boolean> {
  const token = getPreferenceValues<Preferences>().webSessionToken?.trim();
  if (!token) return false;
  const status = await request<{ pro?: boolean }>(token, "/user/status");
  return status?.pro === true;
}

async function readWebTasks(token: string) {
  const snapshot = await request<WebSnapshot>(token, "/batch/check/0");
  const tasks = snapshot?.syncTaskBean?.update;
  if (!Array.isArray(tasks)) throw new Error("无法读取网页任务，请检查网页会话。");
  return { tasks, inboxId: snapshot.inboxId };
}

function pinnedIds(tasks: WebTask[]): string[] {
  return tasks
    .filter(isPinned)
    .sort((a, b) => Date.parse(b.pinnedTime ?? "") - Date.parse(a.pinnedTime ?? ""))
    .map((task) => task.id);
}

function isPinned(task: WebTask): boolean {
  return Boolean(task.pinnedTime) && task.pinnedTime !== UNPINNED_TIME;
}

export async function listWebPins(token: string): Promise<string[]> {
  return pinnedIds((await readWebTasks(token)).tasks);
}

async function writeWebTask(token: string, current: WebTask, changes: Record<string, unknown>) {
  if (!current.etag) throw new Error("网页接口未返回任务版本，请刷新后重试。");
  const result = await request<{ id2etag?: Record<string, string>; id2error?: Record<string, unknown> }>(
    token,
    "/batch/task",
    {
      add: [],
      update: [{ ...current, ...changes, modifiedTime: new Date().toISOString().replace(/Z$/, "+0000") }],
      delete: [],
      addAttachments: [],
      updateAttachments: [],
      deleteAttachments: [],
    },
  );
  if (result?.id2error?.[current.id] || !result?.id2etag?.[current.id]) {
    throw new Error("网页接口未确认更新，任务可能已变更，请刷新后重试。");
  }
}

export async function setWebPin(
  token: string,
  task: Pick<Task, "id" | "projectId">,
  pinned: boolean,
): Promise<string[]> {
  const snapshot = await readWebTasks(token);
  const projectId = task.projectId === "inbox" ? snapshot.inboxId : task.projectId;
  const findTask = (tasks: WebTask[]) => tasks.find((item) => item.id === task.id && item.projectId === projectId);
  const current = findTask(snapshot.tasks);
  if (!current) throw new Error("网页会话中找不到这项任务，请确认两个口令来自同一账号。");
  if (isPinned(current) === pinned) return pinnedIds(snapshot.tasks);

  async function readState() {
    const { tasks } = await readWebTasks(token);
    const saved = findTask(tasks);
    if (!saved) throw new Error("网页任务已移动或不可见，请刷新后重试。");
    return { tasks, saved };
  }

  await writeWebTask(token, current, {
    pinnedTime: pinned ? new Date().toISOString().replace(/Z$/, "+0000") : UNPINNED_TIME,
  });
  let result = await readState();
  for (const delay of [250, 750]) {
    if (isPinned(result.saved) === pinned || result.saved.pinnedTime !== current.pinnedTime) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    result = await readState();
  }
  if (isPinned(result.saved) !== pinned) throw new Error("网页端未确认置顶状态更新，请刷新后重试。");
  return pinnedIds(result.tasks);
}

export async function reopenTask(task: Task): Promise<void> {
  const token = getPreferenceValues<Preferences>().webSessionToken?.trim();
  if (!token) throw new Error("请在扩展设置中填写滴答清单网页会话，以取消任务完成状态。");
  const path = `/task/${encodeURIComponent(task.id)}?projectId=${encodeURIComponent(task.projectId)}` as const;
  const current = await request<WebTask>(token, path);
  if (current.id !== task.id || current.projectId !== task.projectId)
    throw new Error("网页会话中的任务与当前任务不一致。");
  if (current.status === 0) return;
  if (current.status !== 2) throw new Error("任务状态已变化，请刷新后重试。");
  await writeWebTask(token, current, { status: 0, completedTime: null, completedUserId: undefined });
  const saved = await request<WebTask>(token, path);
  if (saved.id !== task.id || saved.status !== 0) throw new Error("尚未确认任务已恢复，请刷新后查看。");
}

import { showToast, Toast } from "@raycast/api";
import { useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import { completeTask, describeApiError, updateTask } from "../api/dida365.js";
import type { ChecklistItem, Task } from "../types.js";
import { postponeDueDateToToday } from "../utils/date.js";
import { isChecklistItemCompleted } from "../utils/task.js";

export function useTaskActions(setTasks: Dispatch<SetStateAction<Task[]>>, onCompleted?: (task: Task) => void) {
  const checklistUpdates = useRef(new Map<string, Promise<Task>>());
  const pendingPostponements = useRef(new Set<string>());

  const handleComplete = useCallback(
    async (task: Task) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "正在完成任务…",
      });

      try {
        await completeTask(task);
        onCompleted?.({ ...task, status: 2, completedTime: new Date().toISOString() });
        setTasks((current) => current.filter((item) => item.id !== task.id));
        toast.style = Toast.Style.Success;
        toast.title = "任务已完成";
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "完成任务失败";
        toast.message = describeApiError(error);
      }
    },
    [setTasks, onCompleted],
  );

  const handleUpdateChecklistItem = useCallback(
    async (task: Task, itemIndex: number) => {
      const key = `${task.projectId}:${task.id}`;
      const previous = checklistUpdates.current.get(key) ?? Promise.resolve(task);
      const pending = previous.then(async (current) => {
        const item = current.items?.[itemIndex];
        if (!current.items || !item) return current;
        const completed = !isChecklistItemCompleted(item);
        const status: ChecklistItem["status"] = completed ? 1 : 0;

        const items = current.items.map((item, index) => (index === itemIndex ? { ...item, status } : item));
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: completed ? "正在完成检查项…" : "正在重新打开检查项…",
        });

        try {
          const updated = await updateTask({ id: current.id, projectId: current.projectId, items });
          const savedItems = updated?.items ?? items;
          const modifiedTime = updated?.modifiedTime ?? new Date().toISOString();
          setTasks((tasks) =>
            tasks.map((item) =>
              item.id === current.id && item.projectId === current.projectId
                ? { ...item, items: savedItems, modifiedTime }
                : item,
            ),
          );
          toast.style = Toast.Style.Success;
          toast.title = completed ? "检查项已完成" : "检查项已重新打开";
          return { ...current, items: savedItems, modifiedTime };
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = "更新检查项失败";
          toast.message = describeApiError(error);
          return current;
        }
      });
      checklistUpdates.current.set(key, pending);
      try {
        await pending;
      } finally {
        if (checklistUpdates.current.get(key) === pending) checklistUpdates.current.delete(key);
      }
    },
    [setTasks],
  );

  const handlePostponeToToday = useCallback(
    async (task: Task, timeZone: string) => {
      const dueDate = postponeDueDateToToday(task, timeZone);
      if (!dueDate || pendingPostponements.current.has(task.id)) return;

      pendingPostponements.current.add(task.id);
      try {
        const updated = await updateTask({ id: task.id, projectId: task.projectId, dueDate });
        setTasks((current) =>
          current.map((item) =>
            item.id === task.id && item.projectId === task.projectId
              ? {
                  ...item,
                  dueDate: updated?.dueDate ?? dueDate,
                  modifiedTime: updated?.modifiedTime ?? new Date().toISOString(),
                }
              : item,
          ),
        );
        await showToast({ style: Toast.Style.Success, title: "截止日期已顺延至今天" });
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "顺延截止日期失败",
          message: describeApiError(error),
        });
      } finally {
        pendingPostponements.current.delete(task.id);
      }
    },
    [setTasks],
  );

  return { handleComplete, handleUpdateChecklistItem, handlePostponeToToday };
}

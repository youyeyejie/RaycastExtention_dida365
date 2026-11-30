import { getPreferenceValues, LocalStorage, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { describeApiError } from "../api/dida365.js";
import { listWebPins, setWebPin } from "../api/web-pins.js";
import type { Task } from "../types.js";

const PINNED_TASKS_KEY = "tasks-pinned-ids";

export function useTaskPins() {
  const token = getPreferenceValues<Preferences>().webSessionToken?.trim();
  const [pinnedIds, setPinnedIds] = useState<string[]>();
  const latest = useRef<string[] | undefined>(undefined);
  const busy = useRef(false);

  const refreshPins = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (token) {
        latest.current = await listWebPins(token);
      } else {
        const stored = await LocalStorage.getItem<string>(PINNED_TASKS_KEY);
        const ids: unknown = stored ? JSON.parse(stored) : [];
        latest.current = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
      }
      setPinnedIds(latest.current);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "读取置顶任务失败",
        message: token ? describeApiError(error) : undefined,
      });
    } finally {
      busy.current = false;
    }
  }, [token]);

  useEffect(() => {
    void refreshPins();
  }, [refreshPins]);

  const togglePin = useCallback(
    async (task: Task) => {
      const current = latest.current;
      if (!current || busy.current) return;

      const pinned = !current.includes(task.id);
      busy.current = true;
      try {
        if (token) {
          latest.current = await setWebPin(token, task, pinned);
        } else {
          const next = pinned ? [task.id, ...current] : current.filter((id) => id !== task.id);
          await LocalStorage.setItem(PINNED_TASKS_KEY, JSON.stringify(next));
          latest.current = next;
        }
        setPinnedIds(latest.current);
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: token ? "同步置顶状态失败" : "保存置顶状态失败",
          message: token ? describeApiError(error) : undefined,
        });
      } finally {
        busy.current = false;
      }
    },
    [token],
  );

  return { pinnedIds, refreshPins, togglePin };
}

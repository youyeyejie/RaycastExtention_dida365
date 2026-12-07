import { showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { describeApiError, listOpenTasks } from "../api/dida365.js";
import { hasVipMembership } from "../api/web-pins.js";
import { isMissingApiToken } from "../setup.js";
import type { Project, Task } from "../types.js";

type UseOpenTasksOptions = {
  loadErrorTitle: string;
  filterTasks?: (tasks: Task[]) => Task[];
};

export function useOpenTasks({ loadErrorTitle, filterTasks }: UseOpenTasksOptions) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [showStartDate, setShowStartDate] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const loadTasks = useCallback(async () => {
    setIsLoading(true);
    try {
      const [loaded, isVip] = await Promise.all([listOpenTasks(), hasVipMembership().catch(() => false)]);
      setShowStartDate(isVip);
      setProjects(loaded.projects);
      setTasks(filterTasks ? filterTasks(loaded.tasks) : loaded.tasks);
      if (loaded.failedProjects.length) {
        await showToast({
          style: Toast.Style.Failure,
          title: "部分清单加载失败",
          message: loaded.failedProjects.join("、"),
        });
      }
    } catch (error) {
      if (isMissingApiToken(error)) {
        setNeedsSetup(true);
        return;
      }

      await showToast({
        style: Toast.Style.Failure,
        title: loadErrorTitle,
        message: describeApiError(error),
      });
    } finally {
      setIsLoading(false);
    }
  }, [filterTasks, loadErrorTitle]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  return { tasks, projects, showStartDate, setTasks, isLoading, needsSetup, loadTasks };
}

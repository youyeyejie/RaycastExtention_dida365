import { Action, ActionPanel, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { describeApiError, listRecentlyCompletedTasks } from "./api/dida365.js";
import { reopenTask } from "./api/web-pins.js";
import { isMissingApiToken } from "./setup.js";
import { EditTaskForm } from "./components/edit-task-form.js";
import { SetupTokenView } from "./components/setup-token-view.js";
import { TaskGroupList } from "./components/task-group-list.js";
import { useOpenTasks } from "./hooks/use-open-tasks.js";
import { useTaskActions } from "./hooks/use-task-actions.js";
import { useTaskPins } from "./hooks/use-task-pins.js";
import type { Project, Task } from "./types.js";
import { filterTasksBySearch, groupTasksWithPins, openTasksOnly } from "./utils/task.js";

export default function Command() {
  const { push } = useNavigation();
  const [searchText, setSearchText] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const { pinnedIds, refreshPins, togglePin } = useTaskPins();
  const { tasks, projects, setTasks, showStartDate, isLoading, needsSetup, loadTasks } = useOpenTasks({
    loadErrorTitle: "加载任务失败",
  });
  const [completedTasks, setCompletedTasks] = useState<Task[]>([]);
  const [lastCompletedId, setLastCompletedId] = useState<string>();
  const historyRequest = useRef(0);
  const loadHistory = useCallback(async () => {
    const generation = ++historyRequest.current;
    const started = Date.now();
    try {
      const history = await listRecentlyCompletedTasks();
      if (generation !== historyRequest.current) return;
      setCompletedTasks((current) => {
        const byId = new Map(history.map((task) => [task.id, { ...task, status: 2 }]));
        for (const task of current) {
          if (Date.parse(task.completedTime ?? "") >= started && !byId.has(task.id))
            byId.set(task.id, { ...task, status: 2 });
        }
        return [...byId.values()];
      });
    } catch (error) {
      if (!isMissingApiToken(error))
        await showToast({
          style: Toast.Style.Failure,
          title: "加载最近完成的任务失败",
          message: describeApiError(error),
        });
    }
  }, []);
  useEffect(() => {
    void loadHistory();
    return () => {
      historyRequest.current++;
    };
  }, [loadHistory]);
  const recordCompletion = useCallback((task: Task) => {
    setLastCompletedId(task.id);
    setCompletedTasks((current) => [task, ...current.filter((item) => item.id !== task.id)]);
  }, []);
  const { handleComplete, handleUpdateChecklistItem, handlePostponeToToday } = useTaskActions(
    setTasks,
    recordCompletion,
  );

  const filteredTasks = useMemo(() => {
    const visible = selectedProjectId ? tasks.filter((task) => task.projectId === selectedProjectId) : tasks;
    return filterTasksBySearch(openTasksOnly(visible), searchText);
  }, [searchText, selectedProjectId, tasks]);

  const taskGroups = useMemo(() => {
    const groups = groupTasksWithPins(filteredTasks, pinnedIds ?? []);
    const names = new Map(projects.map((project) => [project.id, project.name]));
    const history = completedTasks
      .filter((task) => !selectedProjectId || selectedProjectId === task.projectId)
      .map((task) => ({ ...task, projectName: names.get(task.projectId) ?? task.projectName ?? "其他清单" }));
    const matches = filterTasksBySearch(history, searchText).sort(
      (a, b) => Date.parse(b.completedTime ?? "") - Date.parse(a.completedTime ?? ""),
    );
    if (matches.length) groups.push({ key: "recently-completed", title: "最近完成 · 7 天", tasks: matches });
    return groups;
  }, [filteredTasks, pinnedIds, completedTasks, projects, selectedProjectId, searchText]);

  const handleRefresh = useCallback(async () => {
    await Promise.all([loadTasks(), refreshPins(), loadHistory()]);
  }, [loadTasks, refreshPins, loadHistory]);

  const reopening = useRef(new Set<string>());
  const handleReopen = useCallback(
    async (task: Task) => {
      if (reopening.current.has(task.id)) return;
      reopening.current.add(task.id);
      try {
        await reopenTask(task);
        setLastCompletedId((latest) => (latest === task.id ? undefined : latest));
        historyRequest.current++;
        setCompletedTasks((current) => current.filter((item) => item.id !== task.id));
        const open = { ...task, status: 0, completedTime: undefined, modifiedTime: new Date().toISOString() };
        setTasks((current) => [open, ...current.filter((item) => item.id !== task.id)]);
        await showToast({ style: Toast.Style.Success, title: "已恢复为未完成" });
      } catch (error) {
        await showToast({ style: Toast.Style.Failure, title: "取消完成失败", message: describeApiError(error) });
      } finally {
        reopening.current.delete(task.id);
      }
    },
    [setTasks],
  );

  const lastCompleted = completedTasks.find((task) => task.id === lastCompletedId);
  const undoCompletion = useCallback(async () => {
    if (lastCompleted) await handleReopen(lastCompleted);
  }, [lastCompleted, handleReopen]);

  const handleSave = useCallback(
    (task: Task) => {
      if (task.status === 2) {
        historyRequest.current++;
        setCompletedTasks((current) => current.map((item) => (item.id === task.id ? task : item)));
        return;
      }
      setTasks((current) => current.map((item) => (item.id === task.id ? task : item)));
    },
    [setTasks],
  );
  const handleEdit = useCallback(
    (task: Task) =>
      push(<EditTaskForm showStartDate={showStartDate} task={task} projects={projects} onSave={handleSave} />),
    [push, projects, handleSave, showStartDate],
  );
  const handleProjectFilter = useCallback(
    () =>
      push(<ProjectFilter projects={projects} selectedProjectId={selectedProjectId} onSelect={setSelectedProjectId} />),
    [projects, push, selectedProjectId],
  );

  if (needsSetup) {
    return <SetupTokenView />;
  }

  return (
    <TaskGroupList
      showStartDate={showStartDate}
      isLoading={isLoading}
      searchBarPlaceholder="搜索任务、备注或清单…"
      onSearchTextChange={setSearchText}
      onProjectFilter={handleProjectFilter}
      taskGroups={taskGroups}
      onReopen={handleReopen}
      onUndoCompletion={lastCompleted ? undoCompletion : undefined}
      onComplete={handleComplete}
      onPostponeToToday={handlePostponeToToday}
      onEdit={handleEdit}
      onTogglePin={pinnedIds ? togglePin : undefined}
      onUpdateChecklistItem={handleUpdateChecklistItem}
      onRefresh={handleRefresh}
    />
  );
}

function ProjectFilter({
  projects,
  selectedProjectId,
  onSelect,
}: {
  projects: Project[];
  selectedProjectId: string;
  onSelect: (id: string) => void;
}) {
  const { pop } = useNavigation();
  const options = [{ id: "", name: "全部清单" }, ...projects];
  return (
    <List navigationTitle="按清单筛选" searchBarPlaceholder="搜索清单…">
      {options.map(({ id, name }) => (
        <List.Item
          key={id}
          id={id || "all-projects"}
          title={name}
          icon={id === selectedProjectId ? Icon.Checkmark : undefined}
          actions={
            <ActionPanel>
              <Action
                title="应用筛选"
                onAction={() => {
                  onSelect(id);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

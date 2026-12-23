import { Alert, confirmAlert, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteTask, describeApiError, listRecentlyCompletedTasks, listTaskComments } from "./api/dida365.js";
import { reopenTask } from "./api/web-pins.js";
import { isMissingApiToken } from "./setup.js";
import { EditTaskForm } from "./components/edit-task-form.js";
import { SetupTokenView } from "./components/setup-token-view.js";
import { TaskGroupList } from "./components/task-group-list.js";
import { useOpenTasks } from "./hooks/use-open-tasks.js";
import { useTaskActions } from "./hooks/use-task-actions.js";
import { useTaskPins } from "./hooks/use-task-pins.js";
import type { Task, TaskComment } from "./types.js";
import { filterTasksBySearch, groupTasksWithPins, isInboxProject, openTasksOnly } from "./utils/task.js";

export default function Command() {
  const { push } = useNavigation();
  const [searchText, setSearchText] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selection, setSelection] = useState<string | null>(null);
  const [commentsByTask, setCommentsByTask] = useState(new Map<string, TaskComment[] | null>());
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

  const selectedTask = useMemo(() => {
    if (selection) {
      for (const group of taskGroups) {
        const selected = group.tasks.find(
          (task) => (task.status === 2 ? `completed-${task.id}` : task.id) === selection,
        );
        if (selected) return selected;
      }
    }
    return taskGroups[0]?.tasks[0];
  }, [selection, taskGroups]);
  const selectedId = selectedTask?.id;
  const projectId = selectedTask?.projectId;
  useEffect(() => {
    if (!selectedId || !projectId) return;
    const key = `${projectId}:${selectedId}`;
    if (commentsByTask.has(key)) return;
    let active = true;
    const timer = setTimeout(async () => {
      const comments = await listTaskComments(projectId, selectedId).catch(() => null);
      if (active) setCommentsByTask((current) => new Map(current).set(key, comments));
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [projectId, selectedId, commentsByTask]);

  const handleRefresh = useCallback(async () => {
    setCommentsByTask(new Map());
    await Promise.all([loadTasks(), refreshPins(), loadHistory()]);
  }, [loadTasks, refreshPins, loadHistory]);

  const deleting = useRef(new Set<string>());
  const handleDelete = useCallback(
    async (task: Task) => {
      if (deleting.current.has(task.id)) return;
      deleting.current.add(task.id);
      try {
        const confirmed = await confirmAlert({
          title: "删除任务？",
          message: task.title,
          primaryAction: { title: "删除", style: Alert.ActionStyle.Destructive },
          dismissAction: { title: "取消" },
        });
        if (!confirmed) return;
        await deleteTask(task);
        historyRequest.current++;
        setLastCompletedId((latest) => (latest === task.id ? undefined : latest));
        setTasks((current) => current.filter((item) => item.id !== task.id));
        setCompletedTasks((current) => current.filter((item) => item.id !== task.id));
        setCommentsByTask((current) => {
          const next = new Map(current);
          next.delete(`${task.projectId}:${task.id}`);
          return next;
        });
        await showToast({ style: Toast.Style.Success, title: "任务已删除" });
      } catch (error) {
        await showToast({ style: Toast.Style.Failure, title: "删除任务失败", message: describeApiError(error) });
      } finally {
        deleting.current.delete(task.id);
      }
    },
    [setTasks],
  );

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
  if (needsSetup) {
    return <SetupTokenView />;
  }

  return (
    <TaskGroupList
      showStartDate={showStartDate}
      isLoading={isLoading}
      searchBarPlaceholder="搜索任务、备注或清单…"
      onSearchTextChange={setSearchText}
      onSelectionChange={setSelection}
      commentsByTask={commentsByTask}
      searchBarAccessory={
        <List.Dropdown tooltip="按清单筛选" value={selectedProjectId} onChange={setSelectedProjectId}>
          <List.Dropdown.Item value="" title="全部清单" icon={Icon.BulletPoints} />
          {projects.map((project) => (
            <List.Dropdown.Item
              key={project.id}
              value={project.id}
              title={project.name}
              icon={{
                source: project.id === "inbox" || isInboxProject(project.name) ? Icon.Tray : Icon.CheckList,
                tintColor: project.color,
              }}
            />
          ))}
        </List.Dropdown>
      }
      taskGroups={taskGroups}
      onDelete={handleDelete}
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

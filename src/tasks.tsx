import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { useCallback, useMemo, useState } from "react";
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
  const { tasks, projects, setTasks, isLoading, needsSetup, loadTasks } = useOpenTasks({
    loadErrorTitle: "加载任务失败",
  });
  const { handleComplete, handleUpdateChecklistItem, handlePostponeToToday } = useTaskActions(setTasks);

  const filteredTasks = useMemo(() => {
    const visible = selectedProjectId ? tasks.filter((task) => task.projectId === selectedProjectId) : tasks;
    return filterTasksBySearch(openTasksOnly(visible), searchText);
  }, [searchText, selectedProjectId, tasks]);

  const taskGroups = useMemo(() => groupTasksWithPins(filteredTasks, pinnedIds ?? []), [filteredTasks, pinnedIds]);

  const handleRefresh = useCallback(async () => {
    await Promise.all([loadTasks(), refreshPins()]);
  }, [loadTasks, refreshPins]);

  const handleSave = useCallback(
    (task: Task) => {
      setTasks((current) => current.map((item) => (item.id === task.id ? task : item)));
    },
    [setTasks],
  );
  const handleEdit = useCallback(
    (task: Task) => push(<EditTaskForm task={task} projects={projects} onSave={handleSave} />),
    [push, projects, handleSave],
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
      isLoading={isLoading}
      searchBarPlaceholder="搜索任务、备注或清单…"
      onSearchTextChange={setSearchText}
      onProjectFilter={handleProjectFilter}
      taskGroups={taskGroups}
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

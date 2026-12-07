import { Action, ActionPanel, Form, Keyboard, showToast, Toast, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";
import { describeApiError, moveTask, updateTask } from "../api/dida365.js";
import type { Project, Task, TaskPriority } from "../types.js";
import { reminderTrigger, toDidaDate } from "../utils/date.js";
import { parseTaskDate } from "../utils/task-dates.js";
import { isChecklistTask } from "../utils/task.js";
import { dateInTimeZone, didaTimeZone } from "../utils/timezone.js";
import { ScheduleMode, ScheduleFields, readSchedule } from "./schedule-fields.js";
import { PriorityDropdown, ReminderDropdown } from "./form-fields.js";

type Values = {
  title: string;
  notes: string;
  projectId: string;
  priority: string;
  startDate: string;
  dueDate: string;
  reminder: string;
  newItems?: string;
} & Partial<Record<`item-${number}`, string>>;

export function EditTaskForm({
  showStartDate,
  task,
  projects,
  onSave,
}: {
  showStartDate: boolean;
  task: Task;
  projects: Project[];
  onSave: (task: Task) => void;
}) {
  const { pop } = useNavigation();
  const [isAllDay, setIsAllDay] = useState(Boolean(task.isAllDay));
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const persisted = useRef(task);
  const timeZone = didaTimeZone();
  const start = parseTaskDate(task.startDate);
  const due = parseTaskDate(task.dueDate);
  const initialStart = start ? dateInTimeZone(start, timeZone) : null;
  const initialDue = due ? dateInTimeZone(due, timeZone) : null;
  const isChecklist = isChecklistTask(task);
  const notesField = isChecklist || (!task.content && task.desc) ? "desc" : "content";
  const options = projects.some(({ id }) => id === task.projectId)
    ? projects
    : [{ id: task.projectId, name: task.projectName || "当前清单" }, ...projects];

  async function handleSubmit(values: Values) {
    if (saving.current) return;

    const title = values.title.trim();
    if (!title) {
      await showToast({ style: Toast.Style.Failure, title: "请输入任务标题" });
      return;
    }

    const current = persisted.current;
    const target = options.find(({ id }) => id === values.projectId);
    const changes: Partial<Task> = {};
    if (values.title !== current.title) changes.title = title;
    const currentNotesField = isChecklistTask(current) ? "desc" : notesField;
    if (values.notes !== (current[currentNotesField] ?? "")) changes[currentNotesField] = values.notes;
    const priority = Number(values.priority) as TaskPriority;
    if (priority !== (current.priority ?? 0)) changes.priority = priority;

    const allDayChanged = isAllDay !== Boolean(task.isAllDay);
    for (const [field, initial] of [
      ["startDate", initialStart],
      ["dueDate", initialDue],
    ] as const) {
      if (field === "startDate" && !showStartDate) continue;
      if (values[field] === "existing" && isAllDay && !allDayChanged) continue;
      let chosen: Date | null;
      try {
        chosen = readSchedule(values, field, initial, isAllDay, timeZone);
      } catch (error) {
        await showToast({ style: Toast.Style.Failure, title: "请检查日程", message: describeApiError(error) });
        return;
      }
      if (chosen?.getTime() === initial?.getTime() && !(chosen && allDayChanged)) continue;
      const encoded = toDidaDate(chosen, timeZone) ?? null;
      if (encoded !== (current[field] ?? null)) changes[field] = encoded;
    }

    const startDate = showStartDate
      ? parseTaskDate("startDate" in changes ? changes.startDate : current.startDate)
      : undefined;
    const dueDate = parseTaskDate("dueDate" in changes ? changes.dueDate : current.dueDate);
    if (
      Object.hasOwn(changes, "startDate") ||
      Object.hasOwn(changes, "dueDate") ||
      (allDayChanged && isAllDay !== Boolean(current.isAllDay))
    ) {
      changes.isAllDay = startDate || dueDate ? isAllDay : null;
      if (startDate || dueDate) changes.timeZone = timeZone;
      if (startDate && dueDate && startDate > dueDate) {
        await showToast({ style: Toast.Style.Failure, title: "截止时间不能早于开始时间" });
        return;
      }
    }

    if (values.reminder && values.reminder !== "keep") {
      const reminders = reminderTrigger(values.reminder) ?? [];
      if (reminders.length && !startDate && !dueDate) {
        await showToast({ style: Toast.Style.Failure, title: "请先设置开始或截止日期" });
        return;
      }
      if (JSON.stringify(reminders) !== JSON.stringify(current.reminders ?? [])) changes.reminders = reminders;
    }

    if (isChecklistTask(current) || values.newItems?.trim()) {
      const existing = current.items ?? [];
      const originalCount = task.items?.length ?? 0;
      const newTitles = (values.newItems ?? "")
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean);
      const editedItems = existing.slice(0, originalCount).map((item, index) => {
        const entered = values[`item-${index}`];
        return entered === task.items?.[index]?.title ? item : { ...item, title: entered?.trim() || item.title };
      });
      const lastOrder = Math.max(0, ...editedItems.map((item) => item.sortOrder ?? 0));
      const addedItems = newTitles.map((title, index) => ({
        ...existing[originalCount + index],
        title,
        sortOrder: existing[originalCount + index]?.sortOrder ?? lastOrder + index + 1,
      }));
      const items = [...editedItems, ...addedItems];
      if (JSON.stringify(items) !== JSON.stringify(existing)) changes.items = items;
      if (!isChecklistTask(current) && addedItems.length) {
        changes.kind = "CHECKLIST";
        changes.desc = values.notes;
      }
    }

    saving.current = true;
    setIsSaving(true);
    let updatedFields = false;
    try {
      if (Object.keys(changes).length) {
        const updated = await updateTask({
          ...changes,
          id: current.id,
          projectId: current.projectId,
          ...(current.status === 2 && { status: 2 }),
        });
        persisted.current = {
          ...current,
          ...changes,
          ...updated,
          projectId: current.projectId,
          modifiedTime: updated?.modifiedTime ?? new Date().toISOString(),
        };
        updatedFields = true;
        onSave(persisted.current);
      }
      if (target && target.id !== persisted.current.projectId) {
        await moveTask(persisted.current, target.id);
        persisted.current = {
          ...persisted.current,
          projectId: target.id,
          projectName: target.name,
          projectColor: target.color,
          modifiedTime: new Date().toISOString(),
        };
        onSave(persisted.current);
      }
      await showToast({ style: Toast.Style.Success, title: "任务已保存" });
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: updatedFields ? "详情已保存，移动清单失败" : "保存任务失败",
        message: describeApiError(error),
      });
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  return (
    <Form
      navigationTitle="编辑任务"
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="保存任务" shortcut={Keyboard.Shortcut.Common.Save} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" defaultValue={task.title} autoFocus title="标题" />
      <Form.Dropdown id="projectId" defaultValue={task.projectId} title="所属清单">
        {options.map((project) => (
          <Form.Dropdown.Item key={project.id} value={project.id} title={project.name} />
        ))}
      </Form.Dropdown>
      <PriorityDropdown priority={task.priority} />
      <Form.TextArea id="notes" defaultValue={task[notesField] ?? ""} title="备注" />
      <Form.Separator />
      <ScheduleMode allDay={isAllDay} onChange={setIsAllDay} />
      {showStartDate && <ScheduleFields field="startDate" title="开始" initial={initialStart} allDay={isAllDay} />}
      <ScheduleFields field="dueDate" title="截止" initial={initialDue} allDay={isAllDay} />
      <ReminderDropdown keepExisting />
      <Form.Separator />
      {task.items?.map((item, index) => (
        <Form.TextField
          key={item.id ?? index}
          id={`item-${index}`}
          defaultValue={item.title}
          title={`检查项 ${index + 1}`}
        />
      ))}
      <Form.TextArea id="newItems" placeholder="每行一项" title="添加检查项" />
    </Form>
  );
}

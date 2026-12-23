import { Action, ActionPanel, Form, Keyboard, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { createTask, describeApiError, listProjects } from "./api/dida365.js";
import { hasVipMembership } from "./api/web-pins.js";
import { PriorityDropdown, ProjectDropdown } from "./components/form-fields.js";
import { SetupTokenView } from "./components/setup-token-view.js";
import { isMissingApiToken } from "./setup.js";
import type { Project, TaskPriority } from "./types.js";
import { reminderTrigger, toDidaDate } from "./utils/date.js";
import { ScheduleFields, readSchedule, type ScheduleValues } from "./components/schedule-fields.js";
import { didaTimeZone } from "./utils/timezone.js";

type Values = ScheduleValues & {
  title: string;
  projectId?: string;
  priority: string;
  reminder: string;
  content?: string;
  checklist?: string;
};

export default function Command() {
  const { pop } = useNavigation();
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAllDay, setIsAllDay] = useState(true);
  const [showStartDate, setShowStartDate] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    Promise.all([listProjects(), hasVipMembership().catch(() => false)])
      .then(([loaded, isVip]) => {
        setProjects(loaded);
        setShowStartDate(isVip);
      })
      .catch(async (error) => {
        if (isMissingApiToken(error)) {
          setNeedsSetup(true);
          return;
        }

        await showToast({
          style: Toast.Style.Failure,
          title: "加载清单失败",
          message: describeApiError(error),
        });
      })
      .finally(() => setIsLoading(false));
  }, []);

  async function handleSubmit(values: Values) {
    const title = values.title.trim();

    if (!title) {
      await showToast({
        style: Toast.Style.Failure,
        title: "请输入任务标题",
      });
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "正在创建任务…",
    });

    try {
      const timeZone = didaTimeZone();
      const startDate = showStartDate ? readSchedule(values, "startDate", null, isAllDay, timeZone) : null;
      const dueDate = readSchedule(values, "dueDate", null, isAllDay, timeZone);
      if (startDate && dueDate && startDate > dueDate) {
        toast.style = Toast.Style.Failure;
        toast.title = "截止时间不能早于开始时间";
        return;
      }
      const scheduled = Boolean(startDate || dueDate);
      await createTask({
        title,
        projectId: values.projectId || undefined,
        content: values.content?.trim() || undefined,
        startDate: toDidaDate(startDate, timeZone),
        dueDate: toDidaDate(dueDate, timeZone),
        timeZone,
        isAllDay: scheduled && isAllDay,
        priority: Number(values.priority) as TaskPriority,
        reminders: scheduled ? reminderTrigger(values.reminder) : undefined,
        items: parseChecklist(values.checklist),
      });

      toast.style = Toast.Style.Success;
      toast.title = "任务已创建";
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "创建任务失败";
      toast.message = describeApiError(error);
    }
  }

  if (needsSetup) {
    return <SetupTokenView />;
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="创建任务" shortcut={Keyboard.Shortcut.Common.Save} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="标题" placeholder="要做什么？" autoFocus />

      <Form.TextArea id="content" title="备注" placeholder="选填" />
      <ProjectDropdown projects={projects} />
      <PriorityDropdown />
      <Form.Separator />

      <ScheduleFields showStartDate={showStartDate} allDay={isAllDay} onModeChange={setIsAllDay} />
      <Form.Separator />
      <Form.TextArea id="checklist" title="检查项" placeholder="每行一项" />
    </Form>
  );
}

function parseChecklist(value?: string) {
  const items = value
    ?.split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((title, index) => ({ title, sortOrder: index }));

  return items && items.length > 0 ? items : undefined;
}

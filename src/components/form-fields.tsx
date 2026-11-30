import { Form } from "@raycast/api";
import type { Project, TaskPriority } from "../types.js";

export function ProjectDropdown({ projects }: { projects: Project[] }) {
  return (
    <Form.Dropdown id="projectId" title="所属清单">
      <Form.Dropdown.Item value="" title="默认 / 收集箱" />
      {projects.map((project) => (
        <Form.Dropdown.Item key={project.id} value={project.id} title={project.name} />
      ))}
    </Form.Dropdown>
  );
}

export function PriorityDropdown({ priority = 0 }: { priority?: TaskPriority }) {
  return (
    <Form.Dropdown id="priority" title="优先级" defaultValue={String(priority)}>
      <Form.Dropdown.Item value="0" title="无" />
      <Form.Dropdown.Item value="1" title="低" />
      <Form.Dropdown.Item value="3" title="中" />
      <Form.Dropdown.Item value="5" title="高" />
    </Form.Dropdown>
  );
}

export function ReminderDropdown({ keepExisting = false }: { keepExisting?: boolean }) {
  return (
    <Form.Dropdown id="reminder" title="提醒" defaultValue={keepExisting ? "keep" : "none"}>
      {keepExisting && <Form.Dropdown.Item value="keep" title="保留原有提醒" />}
      <Form.Dropdown.Item value="none" title="无提醒" />
      <Form.Dropdown.Item value="at_due" title="到期时" />
      <Form.Dropdown.Item value="5m" title="提前 5 分钟" />
      <Form.Dropdown.Item value="10m" title="提前 10 分钟" />
      <Form.Dropdown.Item value="30m" title="提前 30 分钟" />
      <Form.Dropdown.Item value="1h" title="提前 1 小时" />
      <Form.Dropdown.Item value="1d" title="提前 1 天" />
    </Form.Dropdown>
  );
}

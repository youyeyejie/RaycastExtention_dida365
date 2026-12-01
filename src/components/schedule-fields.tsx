import { Form } from "@raycast/api";
import { useState, type ReactElement } from "react";
import { nowInTimeZone } from "../utils/timezone.js";

type DateField = "startDate" | "dueDate";
type ScheduleValues = Partial<Record<`${DateField}${"" | "Custom" | "Time" | "TimeCustom"}`, string>>;
const timePresets = ["00:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"];

export function ScheduleMode({ allDay, onChange }: { allDay: boolean; onChange: (value: boolean) => void }) {
  return (
    <Form.Dropdown
      id="scheduleMode"
      title="日程"
      value={allDay ? "allDay" : "timed"}
      onChange={(value) => onChange(value === "allDay")}
    >
      <Form.Dropdown.Item value="allDay" title="全天" />
      <Form.Dropdown.Item value="timed" title="指定时间" />
    </Form.Dropdown>
  );
}

function calendarDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function ScheduleFields({
  field,
  title,
  initial,
  allDay,
  scheduledFields,
}: {
  field: DateField;
  title: string;
  initial?: Date | null;
  allDay: boolean;
  scheduledFields?: ReactElement;
}) {
  const [preset, setPreset] = useState(initial ? "existing" : "none");
  const [custom, setCustom] = useState(initial ? calendarDate(initial) : "");
  const [customTime, setCustomTime] = useState(
    initial ? [initial.getHours(), initial.getMinutes()].map((v) => String(v).padStart(2, "0")).join(":") : "09:00",
  );
  const [timePreset, setTimePreset] = useState(timePresets.includes(customTime) ? customTime : "custom");
  return (
    <>
      <Form.Dropdown id={field} title={title + "日期"} value={preset} onChange={setPreset}>
        {initial && <Form.Dropdown.Item value="existing" title={calendarDate(initial)} />}
        <Form.Dropdown.Item value="none" title="无日期" />
        <Form.Dropdown.Item value="today" title="今天" />
        <Form.Dropdown.Item value="tomorrow" title="明天" />
        <Form.Dropdown.Item value="dayAfterTomorrow" title="后天" />
        <Form.Dropdown.Item value="monday" title="下周一" />
        <Form.Dropdown.Item value="inSevenDays" title="七天后" />
        <Form.Dropdown.Item value="custom" title="自定义日期…" />
      </Form.Dropdown>
      {preset === "custom" && (
        <Form.TextField
          id={field + "Custom"}
          title={title + "日期"}
          placeholder="YYYY-MM-DD"
          value={custom}
          onChange={setCustom}
        />
      )}
      {preset !== "none" && !allDay && (
        <>
          <Form.Dropdown id={field + "Time"} title={title + "时间"} value={timePreset} onChange={setTimePreset}>
            {timePresets.map((time) => (
              <Form.Dropdown.Item key={time} value={time} title={time} />
            ))}
            <Form.Dropdown.Item value="custom" title="自定义时间…" />
          </Form.Dropdown>
          {timePreset === "custom" && (
            <Form.TextField
              id={field + "TimeCustom"}
              title="自定义时间"
              placeholder="HH:mm"
              value={customTime}
              onChange={setCustomTime}
            />
          )}
        </>
      )}
      {preset !== "none" && scheduledFields}
    </>
  );
}

export function readSchedule(
  values: ScheduleValues,
  field: DateField,
  initial: Date | null,
  allDay: boolean,
  zone: string,
) {
  const preset = values[field];
  if (!preset || preset === "none") return null;
  const date = preset === "existing" && initial ? new Date(initial) : nowInTimeZone(zone);
  if (preset === "custom") {
    const input = values[`${field}Custom`]?.trim() ?? "";
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
    if (match) date.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (!match || calendarDate(date) !== input) throw new Error("请输入有效日期，格式为 YYYY-MM-DD。");
  } else if (preset === "tomorrow") date.setDate(date.getDate() + 1);
  else if (preset === "dayAfterTomorrow") date.setDate(date.getDate() + 2);
  else if (preset === "inSevenDays") date.setDate(date.getDate() + 7);
  else if (preset === "monday") date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7));
  if (allDay) date.setHours(0, 0, 0, 0);
  else {
    const selected = values[`${field}Time`];
    const time = selected === "custom" ? values[`${field}TimeCustom`] : selected;
    const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time?.trim() ?? "");
    if (!match) throw new Error("请输入有效时间，格式为 HH:mm。");
    const hour = Number(match[1]),
      minute = Number(match[2]);
    const seconds =
      preset === "existing" && initial?.getHours() === hour && initial.getMinutes() === minute
        ? initial.getSeconds()
        : 0;
    date.setHours(hour, minute, seconds, 0);
  }
  return date;
}

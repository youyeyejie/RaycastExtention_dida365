import type { Task } from "../types.js";
import { parseTaskDate, taskDueStatus } from "./task-dates.js";
import { dateInTimeZone, didaTimeZone, timeZoneOffsetMinutes } from "./timezone.js";

const taskDateFormatters = new Map<string, Intl.DateTimeFormat>();
const taskDateFormats = {
  compact: { month: "numeric", day: "numeric" },
  day: { dateStyle: "medium" },
  time: { dateStyle: "medium", timeStyle: "short", hour12: false },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export function toDidaDate(date?: Date | null, timeZone = didaTimeZone()): string | undefined {
  if (!date) {
    return undefined;
  }

  const offsetMinutes = timeZoneOffsetMinutes(date, timeZone);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = String(Math.floor(abs / 60)).padStart(2, "0");
  const minutes = String(abs % 60).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}${sign}${hours}${minutes}`;
}

export function formatTaskDate(value?: string | Date, timeZone = didaTimeZone(), isAllDay = false): string {
  if (!value) {
    return "未设置日期";
  }

  const date = value instanceof Date ? value : parseTaskDate(value);
  if (!date || Number.isNaN(date.getTime())) return typeof value === "string" ? value : "未设置日期";
  return taskDateFormatter(timeZone, isAllDay ? "day" : "time").format(date);
}

export function postponeDueDateToToday(task: Task, timeZone: string, now = new Date()): string | undefined {
  const due = parseTaskDate(task.dueDate);
  if (!due || taskDueStatus(task, timeZone, now) !== "overdue") return undefined;

  const today = dateInTimeZone(now, timeZone);
  if (task.isAllDay) {
    today.setHours(0, 0, 0, 0);
  } else {
    const oldTime = dateInTimeZone(due, timeZone);
    today.setHours(oldTime.getHours(), oldTime.getMinutes(), oldTime.getSeconds(), 0);
    const rescheduled = parseTaskDate(toDidaDate(today, timeZone));
    if (!rescheduled || rescheduled <= now) today.setHours(23, 59, 59, 0);
  }
  return toDidaDate(today, timeZone);
}

export function formatCompactTaskDate(value: string | null | undefined, timeZone: string): string | undefined {
  const date = parseTaskDate(value);
  return date && taskDateFormatter(timeZone, "compact").format(date);
}

function taskDateFormatter(timeZone: string, format: keyof typeof taskDateFormats): Intl.DateTimeFormat {
  const key = `${timeZone}:${format}`;
  let formatter = taskDateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("zh-CN", { timeZone, ...taskDateFormats[format] });
    taskDateFormatters.set(key, formatter);
  }
  return formatter;
}

export function reminderTrigger(kind: string): string[] | undefined {
  switch (kind) {
    case "at_due":
      return ["TRIGGER:PT0S"];
    case "5m":
      return ["TRIGGER:-PT5M"];
    case "10m":
      return ["TRIGGER:-PT10M"];
    case "30m":
      return ["TRIGGER:-PT30M"];
    case "1h":
      return ["TRIGGER:-PT1H"];
    case "1d":
      return ["TRIGGER:-P1D"];
    default:
      return undefined;
  }
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

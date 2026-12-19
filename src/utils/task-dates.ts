import type { Task } from "../types.js";
import { didaTimeZone } from "./timezone.js";

const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

export function parseTaskDate(value?: unknown): Date | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const input = typeof value === "string" ? value.trim() : value;
  let date: Date;
  if (typeof input === "number" || /^\d{10}(?:\d{3})?$/.test(input)) {
    const timestamp = Number(input);
    date = new Date(Math.abs(timestamp) < 1e11 ? timestamp * 1000 : timestamp);
  } else {
    date = new Date(input.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  }
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function isTodayTask(task: Task, timeZone = didaTimeZone()): boolean {
  const date = parseTaskDate(task.dueDate);
  return Boolean(date && isSameDateInTimeZone(date, new Date(), timeZone));
}

export function taskDueStatus(
  task: Task,
  timeZone: string,
  now = new Date(),
): "overdue" | "today" | "tomorrow" | undefined {
  const due = parseTaskDate(task.dueDate);
  if (!due) return undefined;

  const dueKey = dateKey(due, timeZone);
  const dueToday = dueKey === dateKey(now, timeZone);
  if (due < now && (!task.isAllDay || !dueToday)) return "overdue";
  if (dueToday) return "today";

  // Advance the local calendar date in UTC so DST cannot shift the target day.
  const parts = dateKeyFormatter(timeZone).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
  return dueKey === dateKey(tomorrow, "UTC") ? "tomorrow" : undefined;
}

function isSameDateInTimeZone(a: Date, b: Date, timeZone: string): boolean {
  return dateKey(a, timeZone) === dateKey(b, timeZone);
}

function dateKey(date: Date, timeZone: string): string {
  return dateKeyFormatter(timeZone).format(date);
}

function dateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dateKeyFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dateKeyFormatters.set(timeZone, formatter);
  }
  return formatter;
}

import type { Task } from "../types.js";
import { didaTimeZone } from "./timezone.js";

const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

export function parseTaskDate(value?: string | null): Date | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function isTodayTask(task: Task, timeZone = didaTimeZone()): boolean {
  const date = parseTaskDate(task.dueDate);
  return Boolean(date && isSameDateInTimeZone(date, new Date(), timeZone));
}

export function taskDueStatus(task: Task, timeZone: string): "overdue" | "today" | undefined {
  const due = parseTaskDate(task.dueDate);
  if (!due) return undefined;

  const now = new Date();
  const dueToday = isSameDateInTimeZone(due, now, timeZone);
  if (due < now && (!task.isAllDay || !dueToday)) return "overdue";
  return dueToday ? "today" : undefined;
}

function isSameDateInTimeZone(a: Date, b: Date, timeZone: string): boolean {
  return dateKey(a, timeZone) === dateKey(b, timeZone);
}

function dateKey(date: Date, timeZone: string): string {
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
  return formatter.format(date);
}

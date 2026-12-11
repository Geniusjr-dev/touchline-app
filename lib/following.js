"use client";

import { useSyncExternalStore } from "react";

const key = "touchline-following-v1";
const event = "touchline-following-change";
const empty = "[]";

function snapshot() {
  try {
    return window.localStorage.getItem(key) || empty;
  } catch {
    return empty;
  }
}

function subscribe(callback) {
  const onStorage = (change) => {
    if (change.key === key || change.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(event, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(event, callback);
  };
}

function read(value) {
  try {
    const items = JSON.parse(value);
    return Array.isArray(items) ? items.filter((item) => item?.id && ["team", "competition", "match"].includes(item.type)) : [];
  } catch {
    return [];
  }
}

export function useFollowing() {
  return read(useSyncExternalStore(subscribe, snapshot, () => empty));
}

export function toggleFollow(item) {
  const items = read(snapshot());
  const matches = (saved) => saved.type === item.type && saved.id === item.id;
  const next = items.some(matches) ? items.filter((saved) => !matches(saved)) : [...items, item];
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(event));
    return true;
  } catch {
    return false;
  }
}

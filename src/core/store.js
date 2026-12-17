const STORAGE_KEY = "affirmation-roam-selected-v1";

function readSelection() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved)
      ? [...new Set(saved.filter((value) => typeof value === "string"))]
      : [];
  } catch {
    return [];
  }
}

export const state = {
  lang: "cn",
  view: "explore",
  exploreItems: [],
  exploreLoading: false,
  exploreError: "",
  focusUid: null,
  focusRecord: null,
  discoverItems: [],
  discoverLoading: false,
  discoverError: "",
  discoverKey: "",
  selectedUids: readSelection(),
  spellItems: [],
  spellText: "",
  spellLoading: false,
  spellError: "",
  spellKey: "",
  spellListExpanded: false,
  collections: {
    items: [],
    loaded: false,
    loading: false,
    error: "",
    activeId: null,
    active: null,
    detailItems: [],
    detailLoading: false,
    detailError: "",
    requestId: 0,
    managerOpen: false,
    managerError: "",
    editingId: null,
    adminToken: "",
    draftName: "",
    draftDescription: "",
    draftUids: [],
  },
  browse: {
    mode: "root",
    categories: [],
    rootCategories: [],
    rootKey: null,
    rootLabel: "",
    rootLabelEn: "",
    rootLabelCn: "",
    childKey: null,
    childLabel: "",
    childLabelEn: "",
    childLabelCn: "",
    uids: [],
    items: [],
    loading: false,
    loadingMore: false,
    error: "",
    requestId: 0,
    loaded: false,
  },
};

const listeners = new Set();
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notify() {
  for (const listener of listeners) listener(state);
}

export function setLanguage(lang) {
  if (lang !== "cn" && lang !== "en") return;
  if (state.lang === lang) return;
  state.lang = lang;
  state.discoverKey = "";
  state.spellKey = "";
  notify();
}

export function setView(view) {
  state.view = view;
  notify();
}

export function setFocus(record) {
  if (!record?.uid) return;
  state.focusUid = record.uid;
  state.focusRecord = record;
  state.discoverKey = "";
  state.discoverItems = [];
  state.discoverError = "";
  state.view = "discover";
  notify();
}

export function toggleSelection(uid) {
  if (!uid) return;
  const current = new Set(state.selectedUids);
  if (current.has(uid)) current.delete(uid);
  else current.add(uid);
  state.selectedUids = [...current];
  persistSelection();
  notify();
}

export function removeSelection(uid) {
  state.selectedUids = state.selectedUids.filter((item) => item !== uid);
  persistSelection();
  notify();
}

export function addSelections(uids) {
  if (!Array.isArray(uids) || uids.length === 0) return 0;
  const selected = new Set(state.selectedUids);
  let added = 0;
  for (const uid of uids) {
    if (typeof uid !== "string" || !uid || selected.has(uid)) continue;
    selected.add(uid);
    added++;
  }
  if (added > 0) {
    state.selectedUids = [...selected];
    persistSelection();
    notify();
  }
  return added;
}

export function replaceSelection(uids) {
  state.selectedUids = Array.isArray(uids)
    ? [...new Set(uids.filter((value) => typeof value === "string" && value))]
    : [];
  persistSelection();
  notify();
}

export function clearSelection() {
  state.selectedUids = [];
  persistSelection();
  notify();
}

function persistSelection() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.selectedUids));
  } catch {
    // Selection remains available for the current session if storage is unavailable.
  }
}

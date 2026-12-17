import "./styles.css";
import { api } from "./api/client.js";
import {
  addSelections,
  clearSelection,
  notify,
  removeSelection,
  replaceSelection,
  setLanguage,
  setView,
  setFocus,
  state,
  subscribe,
  toggleSelection,
} from "./core/store.js";
import { renderIcons } from "./ui/icons.js";
import { button, element } from "./ui/dom.js";

const app = document.querySelector("#app");
let exploreRequest = 0;
let discoverRequest = 0;
let spellRequest = 0;
let toastTimer = null;
let renderedView = null;
let swipeStart = null;
let suppressClickUntil = 0;
const TAB_ORDER = ["explore", "browse", "discover", "spell", "collections"];
const BROWSE_BATCH_SIZE = 36;

function shell() {
  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#explore" aria-label="肯定句漫游首页" data-brand-home>
        <span class="brand-mark"><i data-lucide="sparkles"></i></span>
        <span class="brand-copy"><strong>肯定句漫游</strong><small>AFFIRMATION SPACE</small></span>
      </a>
      <div class="header-actions">
        <div class="language-switch" role="group" aria-label="肯定句语言">
          <button type="button" class="language-option is-active" data-lang="cn">中</button>
          <button type="button" class="language-option" data-lang="en">EN</button>
        </div>
        <button type="button" class="collection-button" data-open-spell aria-label="打开已选肯定句" title="已选肯定句">
          <i data-lucide="shopping-cart"></i>
          <span class="collection-count" data-selection-count>0</span>
        </button>
      </div>
    </header>
    <nav class="tabbar" aria-label="主导航">
      <button type="button" class="tab-button is-active" data-view="explore" aria-label="探索" title="探索"><i data-lucide="compass"></i><span>探索</span></button>
      <button type="button" class="tab-button" data-view="browse" aria-label="浏览" title="浏览"><i data-lucide="book-open"></i><span>浏览</span></button>
      <button type="button" class="tab-button" data-view="discover" aria-label="发现" title="发现"><i data-lucide="panels-top-left"></i><span>发现</span></button>
      <button type="button" class="tab-button" data-view="spell" aria-label="咒语" title="咒语"><i data-lucide="wand-sparkles"></i><span>咒语</span></button>
      <button type="button" class="tab-button" data-view="collections" aria-label="集合" title="集合"><i data-lucide="library"></i><span>集合</span></button>
    </nav>
    <main class="main-scroll" id="main-scroll" aria-live="polite">
      <div class="page-content" id="page-content"></div>
    </main>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  `;
  renderIcons(app);
}

function pageHeading(title, subtitle = "", trailing = null) {
  const row = element("div", "page-heading");
  const copy = element("div", "page-heading-copy");
  copy.append(element("h1", "page-title", title));
  if (subtitle) copy.append(element("p", "page-subtitle", subtitle));
  row.append(copy);
  if (trailing) row.append(trailing);
  return row;
}

function iconButton(iconName, label, className, onClick) {
  const node = button(className, iconName, null, onClick);
  node.setAttribute("aria-label", label);
  node.title = label;
  return node;
}

function skeletonCard() {
  const card = element("div", "sentence-card skeleton-card");
  card.innerHTML = `
    <div class="skeleton-line skeleton-short"></div>
    <div class="skeleton-line skeleton-title"></div>
    <div class="skeleton-line"></div>
    <div class="skeleton-line"></div>
    <div class="skeleton-line skeleton-core"></div>
  `;
  return card;
}

function sentenceCard(record, options = {}) {
  const { mode = "open", selected = false, similarity = null, marker = "" } = options;
  const card = element("button", `sentence-card${selected ? " is-selected" : ""}${mode === "select" ? " is-selectable" : ""}`);
  card.type = "button";
  card.dataset.uid = record.uid;
  card.setAttribute("aria-pressed", String(selected));

  const top = element("div", "sentence-card-top");
  top.append(element("span", "card-eyebrow", marker || (mode === "select" ? "加入咒语" : "随机发现")));
  if (Number.isFinite(similarity)) {
    top.append(element("span", "similarity-tag", `${(similarity * 100).toFixed(1)}%`));
  } else if (mode === "select") {
    const mark = element("span", "selection-mark");
    const markIcon = element("i");
    markIcon.setAttribute("data-lucide", selected ? "check" : "plus");
    mark.append(markIcon);
    top.append(mark);
  } else {
    const arrow = element("span", "card-open-mark");
    const arrowIcon = element("i");
    arrowIcon.setAttribute("data-lucide", "arrow-up-right");
    arrow.append(arrowIcon);
    top.append(arrow);
  }

  card.append(
    top,
    element("h2", "sentence-title", record.title),
    element("p", "sentence-intro", record.intro),
    element("span", "card-divider"),
    element("p", "sentence-core", record.core_sentence),
  );

  card.addEventListener("click", () => {
    if (mode === "select") {
      toggleSelection(record.uid);
      if (state.view === "spell") loadSpell();
      return;
    }
    state.focusUid = record.uid;
    state.focusRecord = record;
    state.discoverKey = "";
    state.discoverItems = [];
    state.discoverError = "";
    state.view = "discover";
    notify();
    loadDiscover(record.uid);
  });
  return card;
}

function emptyState(iconName, title, description, actionLabel, action) {
  const wrap = element("section", "empty-state");
  const icon = element("div", "empty-icon");
  const glyph = element("i");
  glyph.setAttribute("data-lucide", iconName);
  icon.append(glyph);
  wrap.append(icon, element("h2", "empty-title", title), element("p", "empty-description", description));
  if (actionLabel && action) wrap.append(button("primary-button", "compass", actionLabel, action));
  return wrap;
}

function errorState(message, retry) {
  const wrap = element("div", "inline-error");
  wrap.append(element("p", "error-message", message));
  if (retry) wrap.append(button("text-button", "refresh-cw", "重试", retry));
  return wrap;
}

function renderExplore() {
  const page = element("section", "page page-explore");
  const refresh = iconButton("refresh-cw", "换一组", "icon-action refresh-action", () => loadExplore(true));
  page.append(pageHeading("探索", "从随机句子里发现新的表达", refresh));

  if (state.exploreItems.length) {
    const grid = element("div", "sentence-grid explore-grid");
    state.exploreItems.forEach((record) => grid.append(sentenceCard(record, { mode: "open" })));
    page.append(grid);
  } else if (state.exploreLoading) {
    const grid = element("div", "sentence-grid explore-grid");
    for (let i = 0; i < 6; i++) grid.append(skeletonCard());
    page.append(grid);
  } else if (!state.exploreError) {
    page.append(emptyState("compass", "开始探索", "刷新一组随机肯定句。", "换一组", () => loadExplore(true)));
  }

  if (state.exploreError) page.append(errorState(state.exploreError, () => loadExplore(true)));
  if (state.exploreLoading && state.exploreItems.length > 0) {
    page.append(element("div", "refresh-status", "正在换一组…"));
  }
  return page;
}

function categoryCard(category, level) {
  const card = element("button", "category-card");
  card.type = "button";
  const iconWrap = element("span", "category-icon");
  const icon = element("i");
  icon.setAttribute("data-lucide", "folder");
  iconWrap.append(icon);
  const copy = element("span", "category-copy");
  copy.append(element("strong", "category-name", category.label), element("small", "category-subtitle", category.labelEn));
  const arrow = element("i", "category-arrow");
  arrow.setAttribute("data-lucide", "chevron-right");
  card.append(iconWrap, copy, arrow);
  card.addEventListener("click", () => {
    if (level === "root") openRootCategory(category);
    else openChildCategory(category);
  });
  return card;
}

function renderBreadcrumbs(browse) {
  const row = element("div", "browse-breadcrumbs");
  const home = button("breadcrumb-button", "grid-2x2", "全部分类", () => loadBrowseRoot(true));
  row.append(home);
  if (browse.rootKey) {
    const separator = element("span", "breadcrumb-separator", "/");
    const rootButton = button("breadcrumb-button", "folder", browse.rootLabel, () => openRootCategory({
      key: browse.rootKey,
      label: state.lang === "cn" ? browse.rootLabelCn : browse.rootLabelEn,
      labelEn: browse.rootLabelEn,
      labelCn: browse.rootLabelCn,
    }));
    row.append(separator, rootButton);
  }
  if (browse.mode === "items" && browse.childLabel) {
    row.append(element("span", "breadcrumb-separator", "/"), element("span", "breadcrumb-current", browse.childLabel));
  }
  return row;
}

function renderBrowse() {
  const page = element("section", "page page-browse");
  const browse = state.browse;
  page.append(pageHeading("浏览", "按分类查看全部肯定句"));

  if (browse.mode !== "root") page.append(renderBreadcrumbs(browse));

  if (browse.mode === "root" || browse.mode === "sub") {
    if (browse.loading && !browse.categories.length) {
      const grid = element("div", "category-grid");
      for (let i = 0; i < 8; i++) grid.append(element("div", "category-skeleton"));
      page.append(grid);
    } else if (browse.error) {
      page.append(errorState(browse.error, () => reloadBrowse()));
    } else if (browse.categories.length) {
      const grid = element("div", "category-grid");
      browse.categories.forEach((category) => grid.append(categoryCard(category, browse.mode === "root" ? "root" : "child")));
      page.append(grid);
    } else if (!browse.loading) {
      page.append(emptyState("folder", "暂无分类", "当前分类没有可浏览的子分类。", "返回全部分类", () => loadBrowseRoot(true)));
    }
  } else {
    const countRow = element("div", "browse-count-row");
    countRow.append(
      element("span", "browse-count", `${browse.items.length.toLocaleString()} / ${browse.uids.length.toLocaleString()}`),
      element("span", "browse-count-caption", "条内容已载入"),
    );
    const remainingCount = browse.uids.reduce((count, uid) => count + (state.selectedUids.includes(uid) ? 0 : 1), 0);
    if (remainingCount > 0) {
      const addAll = button("bulk-add-button", "list-checks", `全部添加 · ${remainingCount}`, () => {
        const added = addSelections(browse.uids);
        showToast(added > 0 ? `已添加 ${added} 条` : "内容已全部添加");
      });
      countRow.append(addAll);
    } else if (browse.uids.length > 0) {
      countRow.append(element("span", "browse-all-added", "已全部添加"));
    }
    page.append(countRow);

    if (browse.loading && browse.items.length === 0) {
      const grid = element("div", "sentence-grid browse-sentence-grid");
      for (let i = 0; i < 6; i++) grid.append(skeletonCard());
      page.append(grid);
    } else if (browse.error && browse.items.length === 0) {
      page.append(errorState(browse.error, () => reloadBrowse()));
    } else if (browse.items.length) {
      const grid = element("div", "sentence-grid browse-sentence-grid");
      browse.items.forEach((record) => grid.append(sentenceCard(record, {
        mode: "select",
        selected: state.selectedUids.includes(record.uid),
        marker: "浏览内容",
      })));
      page.append(grid);
      if (browse.error) page.append(errorState(browse.error, () => loadBrowseMore()));
      if (browse.items.length < browse.uids.length) {
        const more = button("load-more-button", browse.loadingMore ? "loader-circle" : "plus", browse.loadingMore ? "正在加载…" : `加载更多 · ${Math.min(BROWSE_BATCH_SIZE, browse.uids.length - browse.items.length)} 条`, () => loadBrowseMore());
        more.disabled = browse.loadingMore;
        const moreWrap = element("div", "load-more-wrap");
        moreWrap.append(more);
        page.append(moreWrap);
      } else {
        page.append(element("div", "end-of-list", "已显示全部内容"));
      }
    } else if (!browse.loading) {
      page.append(emptyState("book-open", "这里还没有内容", "该分类暂时没有可显示的肯定句。", "返回上一级", () => browseBack()));
    }
  }
  return page;
}

function renderDiscover() {
  const page = element("section", "page page-discover");
  page.append(pageHeading("发现", state.focusUid ? "从这句话出发，继续发现相似表达" : ""));
  if (!state.focusUid) {
    page.append(emptyState("panels-top-left", "从一句肯定句开始", "回到探索或浏览，选择一张卡片。", "去探索", () => navigate("explore")));
    return page;
  }

  const own = state.discoverItems.find((item) => item.uid === state.focusUid) ?? state.focusRecord;
  if (own) {
    const ownSection = element("section", "discover-section");
    ownSection.append(element("div", "section-heading", "当前句"));
    ownSection.append(sentenceCard(own, {
      mode: "select",
      selected: state.selectedUids.includes(own.uid),
      marker: "探索起点",
    }));
    page.append(ownSection);
  }

  const neighborSection = element("section", "discover-section");
  neighborSection.append(element("div", "section-heading", "相似表达"));
  const neighbors = state.discoverItems.filter((item) => item.uid !== state.focusUid);
  if (neighbors.length) {
    const grid = element("div", "sentence-grid neighbor-grid");
    neighbors.forEach((record) => grid.append(sentenceCard(record, {
      mode: "select",
      selected: state.selectedUids.includes(record.uid),
      similarity: record.similarity,
    })));
    neighborSection.append(grid);
  } else if (state.discoverLoading) {
    const grid = element("div", "sentence-grid neighbor-grid");
    for (let i = 0; i < 4; i++) grid.append(skeletonCard());
    neighborSection.append(grid);
  } else if (!state.discoverError) {
    neighborSection.append(element("p", "muted-empty", "暂时没有相似句。"));
  }
  if (state.discoverError) neighborSection.append(errorState(state.discoverError, () => loadDiscover(state.focusUid, true)));
  page.append(neighborSection);
  if (state.discoverLoading && state.discoverItems.length > 0) page.append(element("div", "refresh-status", "正在更新…"));
  return page;
}

function renderSpell() {
  const page = element("section", "page page-spell");
  const actions = element("div", "spell-heading-actions");
  actions.append(iconButton("refresh-cw", "重新生成", "icon-action", () => loadSpell(true)));
  page.append(pageHeading("咒语", state.selectedUids.length ? `${state.selectedUids.length} 条肯定句` : "", actions));

  if (state.selectedUids.length === 0) {
    page.append(emptyState("shopping-cart", "还没有选择肯定句", "在探索、浏览或发现页面选择想保留的表达。", "去浏览", () => navigate("browse")));
    return page;
  }

  const materialPanel = element("section", "material-panel");
  const materialHeader = element("div", "material-panel-header");
  const summaryToggle = element("button", "material-summary");
  summaryToggle.type = "button";
  summaryToggle.setAttribute("aria-expanded", String(state.spellListExpanded));
  summaryToggle.setAttribute("aria-controls", "selected-material-list");
  const summaryCopy = element("span", "material-summary-copy");
  summaryCopy.append(
    element("span", "material-title", "已选内容"),
    element("span", "material-count", String(state.selectedUids.length)),
  );
  const summaryChevron = element("i");
  summaryChevron.setAttribute("data-lucide", state.spellListExpanded ? "chevron-up" : "chevron-down");
  summaryToggle.append(summaryCopy, summaryChevron);
  summaryToggle.addEventListener("click", () => {
    state.spellListExpanded = !state.spellListExpanded;
    notify();
  });
  materialHeader.append(summaryToggle);
  materialHeader.append(iconButton("trash-2", "清空全部已选内容", "clear-material", () => {
    clearSelection();
    state.spellListExpanded = false;
    loadSpell(true);
    showToast("已清空");
  }));
  materialPanel.append(materialHeader);

  if (state.spellListExpanded) {
    const list = element("div", "material-list");
    list.id = "selected-material-list";
    state.spellItems.forEach((item, index) => {
      const row = element("div", "material-row");
      const openButton = element("button", "material-open");
      openButton.type = "button";
      openButton.setAttribute("aria-label", `在发现中查看：${item.title}`);
      openButton.append(element("span", "material-index", String(index + 1).padStart(2, "0")));
      const copy = element("div", "material-copy");
      copy.append(element("strong", "", item.title), element("p", "", item.core_sentence));
      openButton.append(copy);
      openButton.addEventListener("click", () => {
        setFocus(item);
        loadDiscover(item.uid);
      });
      row.append(openButton);
      row.append(iconButton("x", `移除${item.title}`, "remove-material", () => {
        removeSelection(item.uid);
        loadSpell(true);
      }));
      list.append(row);
    });
    if (state.spellLoading && state.spellItems.length === 0) {
      list.append(element("p", "muted-empty", "正在载入已选内容…"));
    } else if (state.spellItems.length === 0) {
      list.append(element("p", "muted-empty", "素材信息暂时无法加载。"));
    }
    materialPanel.append(list);
  }
  page.append(materialPanel);

  const outputPanel = element("section", "spell-panel");
  const outputHeader = element("div", "spell-panel-header");
  outputHeader.append(element("span", "spell-panel-label", "SPELL"));
  if (!state.spellLoading && state.spellText) outputHeader.append(iconButton("copy", "复制咒语", "copy-button", copySpell));
  outputPanel.append(outputHeader);
  if (state.spellLoading) {
    const loading = element("div", "spell-loading");
    const icon = element("i");
    icon.setAttribute("data-lucide", "loader-circle");
    loading.append(icon, element("span", "", "正在生成…"));
    outputPanel.append(loading);
  } else if (state.spellError) {
    outputPanel.append(errorState(state.spellError, () => loadSpell(true)));
  } else if (state.spellText) {
    outputPanel.append(element("pre", "spell-output", state.spellText));
  } else {
    outputPanel.append(element("p", "muted-empty", "等待生成。"));
  }
  page.append(outputPanel);
  return page;
}


async function loadCollections(force = false) {
  const collections = state.collections;
  if (collections.loading && !force) return;
  collections.loading = true;
  collections.error = "";
  collections.loaded = false;
  notify();
  try {
    collections.items = await api.getCollections();
    collections.loaded = true;
  } catch (error) {
    collections.error = error.message || "集合列表加载失败。";
  } finally {
    collections.loading = false;
    notify();
  }
}

async function openCollection(collectionId) {
  const collections = state.collections;
  const requestId = ++collections.requestId;
  collections.activeId = collectionId;
  collections.active = null;
  collections.detailItems = [];
  collections.detailLoading = true;
  collections.detailError = "";
  notify();

  try {
    const record = await api.getCollection(collectionId);
    if (requestId !== collections.requestId) return;
    collections.active = record;
    collections.detailItems = await api.getListByUidList(record.uid_list ?? [], state.lang);
    if (requestId !== collections.requestId) return;
  } catch (error) {
    if (requestId !== collections.requestId) return;
    collections.detailError = error.message || "集合内容加载失败。";
  } finally {
    if (requestId === collections.requestId) {
      collections.detailLoading = false;
      notify();
    }
  }
}

function beginCollectionEdit(item) {
  state.collections.managerOpen = true;
  openCollection(item.id).then(() => {
    const active = state.collections.active;
    if (!active || active.id !== item.id) return;
    state.collections.editingId = active.id;
    state.collections.draftName = active.name;
    state.collections.draftDescription = active.description;
    state.collections.draftUids = [...(active.uid_list ?? [])];
    notify();
  });
}

function resetCollectionEditor() {
  const collections = state.collections;
  collections.editingId = null;
  collections.draftName = "";
  collections.draftDescription = "";
  collections.draftUids = [];
  collections.managerError = "";
}

async function savePublicCollection() {
  const collections = state.collections;
  const name = collections.draftName.trim();
  const description = collections.draftDescription.trim();
  const editing = Boolean(collections.editingId);
  const uidList = editing ? collections.draftUids : state.selectedUids;

  if (!name) {
    collections.managerError = "请填写集合名称。";
    notify();
    return;
  }
  if (!uidList.length) {
    collections.managerError = "集合至少需要一条肯定句。";
    notify();
    return;
  }

  collections.managerError = "";
  try {
    const payload = { name, description, uid_list: uidList };
    const editedId = collections.editingId;
    if (editing) {
      await api.updateCollection(editedId, payload, collections.adminToken);
      showToast("集合已更新");
    } else {
      await api.createCollection(payload, collections.adminToken);
      showToast("集合已创建");
    }
    resetCollectionEditor();
    await loadCollections(true);
    if (editing && editedId) await openCollection(editedId);
  } catch (error) {
    collections.managerError = error.message || "保存集合失败。";
    notify();
  }
}

async function deletePublicCollection(item) {
  const collections = state.collections;
  if (!collections.adminToken) return;
  if (!confirm(`确定删除集合「${item.name}」吗？`)) return;
  try {
    await api.deleteCollection(item.id, collections.adminToken);
    if (collections.activeId === item.id) {
      collections.activeId = null;
      collections.active = null;
      collections.detailItems = [];
    }
    showToast("集合已删除");
    await loadCollections(true);
  } catch (error) {
    collections.managerError = error.message || "删除集合失败。";
    collections.managerOpen = true;
    notify();
  }
}

function renderCollectionManager() {
  const collections = state.collections;
  const panel = element("section", "collection-manager");
  panel.append(element("div", "section-heading", "集合管理"));

  const tokenLabel = element("label", "collection-field-label", "管理 Token");
  const tokenInput = element("input", "collection-field");
  tokenInput.type = "password";
  tokenInput.autocomplete = "off";
  tokenInput.placeholder = "输入管理 Token";
  tokenInput.value = collections.adminToken;
  tokenInput.addEventListener("input", () => {
    collections.adminToken = tokenInput.value;
  });
  panel.append(
    tokenLabel,
    tokenInput,
    button("text-button", "key-round", "使用 Token", () => {
      collections.adminToken = tokenInput.value.trim();
      collections.managerError = "";
      notify();
    }),
  );

  if (collections.adminToken) {
    const nameLabel = element("label", "collection-field-label", "集合名称");
    const nameInput = element("input", "collection-field");
    nameInput.type = "text";
    nameInput.maxLength = 120;
    nameInput.placeholder = "例如：睡前放松";
    nameInput.value = collections.draftName;
    nameInput.addEventListener("input", () => {
      collections.draftName = nameInput.value;
    });

    const descriptionLabel = element("label", "collection-field-label", "描述");
    const descriptionInput = element("textarea", "collection-field collection-description");
    descriptionInput.rows = 2;
    descriptionInput.maxLength = 500;
    descriptionInput.placeholder = "简单介绍这个集合";
    descriptionInput.value = collections.draftDescription;
    descriptionInput.addEventListener("input", () => {
      collections.draftDescription = descriptionInput.value;
    });
    panel.append(nameLabel, nameInput, descriptionLabel, descriptionInput);

    const count = collections.editingId
      ? collections.draftUids.length
      : state.selectedUids.length;
    panel.append(element(
      "p",
      "collection-manager-hint",
      collections.editingId
        ? `当前编辑集合包含 ${count} 条肯定句。`
        : `将当前已选的 ${count} 条肯定句保存为公开集合。`,
    ));

    if (collections.editingId) {
      panel.append(button(
        "text-button",
        "refresh-cw",
        "替换为当前已选内容",
        () => {
          collections.draftUids = [...state.selectedUids];
          notify();
        },
      ));
    }

    const actions = element("div", "collection-manager-actions");
    actions.append(button(
      "primary-button",
      "",
      collections.editingId ? "保存修改" : "创建集合",
      savePublicCollection,
    ));
    if (collections.editingId) {
      actions.append(button("text-button", "", "取消编辑", () => {
        resetCollectionEditor();
        notify();
      }));
    }
    panel.append(actions);
  } else {
    panel.append(element(
      "p",
      "collection-manager-hint",
      "输入管理 Token 后即可创建、编辑或删除公开集合。",
    ));
  }

  if (collections.managerError) {
    panel.append(element("p", "collection-manager-error", collections.managerError));
  }
  return panel;
}

function renderCollections() {
  const collections = state.collections;
  const page = element("section", "page page-collections");
  const actions = element("div", "spell-heading-actions");
  actions.append(iconButton("refresh-cw", "刷新集合", "icon-action", () => loadCollections(true)));
  actions.append(iconButton(
    collections.managerOpen ? "x" : "sliders-horizontal",
    collections.managerOpen ? "关闭管理" : "管理集合",
    "icon-action",
    () => {
      collections.managerOpen = !collections.managerOpen;
      notify();
    },
  ));
  page.append(pageHeading("集合", "浏览公开肯定句集合，也可以管理自己的集合", actions));

  if (collections.managerOpen) page.append(renderCollectionManager());

  if (collections.activeId) {
    const back = button("text-button", "arrow-left", "返回集合列表", () => {
      collections.activeId = null;
      collections.active = null;
      collections.detailItems = [];
      collections.detailError = "";
      notify();
    });
    page.append(back);
    if (collections.detailLoading) {
      page.append(element("p", "muted-empty", "正在载入集合…"));
    } else if (collections.detailError) {
      page.append(errorState(collections.detailError, () => openCollection(collections.activeId)));
    } else if (collections.active) {
      const panel = element("section", "collection-detail-panel");
      panel.append(
        element("h2", "collection-detail-title", collections.active.name),
        element("p", "collection-detail-description", collections.active.description || "暂无描述"),
        element("p", "collection-manager-hint", `${collections.active.uid_count} 条肯定句`),
      );

      const detailActions = element("div", "collection-manager-actions");
      detailActions.append(button("primary-button", "check", "导入并打开咒语", () => {
        replaceSelection(collections.active.uid_list ?? []);
        showToast("集合已导入");
        navigate("spell");
      }));
      detailActions.append(button("text-button", "", "合并到当前选择", () => {
        const added = addSelections(collections.active.uid_list ?? []);
        showToast(`已合并，新增 ${added} 条`);
        navigate("spell");
      }));
      panel.append(detailActions);
      page.append(panel);

      const preview = element("section", "collection-preview");
      preview.append(element("div", "section-heading", "集合内容"));
      const list = element("div", "collection-sentence-list");
      collections.detailItems.slice(0, 12).forEach((record) => {
        const row = element("div", "collection-sentence-row");
        row.append(
          element("strong", "", record.title),
          element("p", "", record.core_sentence),
        );
        list.append(row);
      });
      preview.append(list);
      if (collections.detailItems.length > 12) {
        preview.append(element("p", "muted-empty", `另有 ${collections.detailItems.length - 12} 条未显示。`));
      }
      page.append(preview);
    }
  } else if (collections.loading && !collections.items.length) {
    page.append(element("p", "muted-empty", "正在载入公开集合…"));
  } else if (collections.error) {
    page.append(errorState(collections.error, () => loadCollections(true)));
  } else if (collections.items.length) {
    const list = element("div", "collection-card-list");
    collections.items.forEach((item) => {
      const card = element("article", "collection-card");
      const copy = element("div", "collection-card-copy");
      copy.append(
        element("h2", "collection-card-title", item.name),
        element("p", "collection-card-description", item.description || "暂无描述"),
        element("span", "collection-card-count", `${item.uid_count} 条肯定句`),
      );
      card.append(copy);
      const actionsRow = element("div", "collection-card-actions");
      actionsRow.append(button("text-button", "", "查看", () => openCollection(item.id)));
      if (collections.adminToken) {
        actionsRow.append(button("text-button", "", "编辑", () => beginCollectionEdit(item)));
        actionsRow.append(button("text-button", "", "删除", () => deletePublicCollection(item)));
      }
      card.append(actionsRow);
      list.append(card);
    });
    page.append(list);
  } else if (!collections.loading) {
    page.append(emptyState(
      "library",
      "还没有公开集合",
      "输入管理 Token 后，可以把当前选择保存为公开集合。",
      null,
      null,
    ));
  }

  if (collections.loading && collections.items.length > 0) {
    page.append(element("div", "refresh-status", "正在更新集合列表…"));
  }
  return page;
}

function renderPage() {
  const content = app.querySelector("#page-content");
  if (!content) return;
  const scroll = app.querySelector("#main-scroll");
  const previousScroll = scroll?.scrollTop ?? 0;
  const nextView = state.view;
  let page;
  if (state.view === "browse") page = renderBrowse();
  else if (state.view === "discover") page = renderDiscover();
  else if (state.view === "spell") page = renderSpell();
  else if (state.view === "collections") page = renderCollections();
  else page = renderExplore();
  content.replaceChildren(page);
  if (scroll) {
    scroll.classList.toggle("is-explore-view", nextView === "explore");
    scroll.scrollTop = renderedView === nextView ? previousScroll : 0;
  }
  renderedView = nextView;
  renderIcons(content);
}

function updateHeader() {
  app.querySelectorAll("[data-view]").forEach((tab) => {
    const active = tab.dataset.view === state.view;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-current", active ? "page" : "false");
  });
  app.querySelectorAll("[data-lang]").forEach((option) => {
    const active = option.dataset.lang === state.lang;
    option.classList.toggle("is-active", active);
    option.setAttribute("aria-pressed", String(active));
  });
  const count = app.querySelector("[data-selection-count]");
  if (count) count.textContent = String(state.selectedUids.length);
  const cart = app.querySelector("[data-open-spell]");
  if (cart) cart.classList.toggle("has-items", state.selectedUids.length > 0);
}

function normalizeCategories(data) {
  if (!data || !Array.isArray(data.en) || !Array.isArray(data.cn)) return [];
  return data.en.map((key, index) => ({
    key,
    labelEn: String(key),
    labelCn: String(data.cn[index] ?? key),
    label: state.lang === "cn" ? String(data.cn[index] ?? key) : String(key),
  }));
}

async function loadExplore(force = false) {
  if (state.exploreLoading && !force) return;
  const requestId = ++exploreRequest;
  state.exploreLoading = true;
  state.exploreError = "";
  notify();
  try {
    const items = await api.getRandomList(6, state.lang);
    if (requestId !== exploreRequest) return;
    state.exploreItems = items.filter((item) => item?.uid);
    state.exploreError = state.exploreItems.length ? "" : "暂时没有获取到肯定句。";
  } catch (error) {
    if (requestId !== exploreRequest) return;
    state.exploreError = error.message || "获取失败，请重试。";
  } finally {
    if (requestId === exploreRequest) {
      state.exploreLoading = false;
      notify();
    }
  }
}

async function loadDiscover(uid = state.focusUid, force = false) {
  if (!uid) return;
  const key = `${uid}:${state.lang}`;
  if (!force && state.discoverKey === key && state.discoverItems.length) {
    if (state.view !== "discover") setView("discover");
    return;
  }

  const requestId = ++discoverRequest;
  state.discoverLoading = true;
  state.discoverError = "";
  state.discoverItems = [];
  notify();
  try {
    const neighbors = await api.getNeighborsByUid(uid);
    const uniqueNeighbors = [];
    const seen = new Set([uid]);
    for (const neighbor of neighbors) {
      if (!neighbor?.uid || seen.has(neighbor.uid)) continue;
      seen.add(neighbor.uid);
      uniqueNeighbors.push(neighbor);
    }
    const uidList = [uid, ...uniqueNeighbors.map((item) => item.uid)];
    const records = await api.getListByUidList(uidList, state.lang);
    if (requestId !== discoverRequest) return;
    const recordMap = new Map(records.filter((item) => item?.uid).map((item) => [item.uid, item]));
    const own = recordMap.get(uid) ?? await api.getListByUid(uid, state.lang);
    if (requestId !== discoverRequest) return;
    const similar = uniqueNeighbors.map((neighbor) => {
      const record = recordMap.get(neighbor.uid);
      return record ? { ...record, similarity: Number(neighbor.similarity) } : null;
    }).filter(Boolean);
    state.focusRecord = own ?? state.focusRecord;
    state.discoverItems = [...(own ? [own] : []), ...similar];
    state.discoverKey = key;
    if (!own) state.discoverError = "无法获取当前肯定句。";
  } catch (error) {
    if (requestId !== discoverRequest) return;
    state.discoverError = error.message || "相似句加载失败。";
    try {
      const own = await api.getListByUid(uid, state.lang);
      if (requestId !== discoverRequest) return;
      if (own) {
        state.focusRecord = own;
        state.discoverItems = [own];
        state.discoverKey = key;
      }
    } catch {
      // Keep the original API error visible.
    }
  } finally {
    if (requestId === discoverRequest) {
      state.discoverLoading = false;
      notify();
    }
  }
}

async function loadSpell(force = false) {
  const requestId = ++spellRequest;
  const uidList = [...state.selectedUids];
  if (!uidList.length) {
    state.spellItems = [];
    state.spellText = "";
    state.spellError = "";
    state.spellLoading = false;
    state.spellKey = "";
    notify();
    return;
  }

  const key = `${state.lang}:${uidList.join(",")}`;
  if (!force && state.spellKey === key && state.spellText) return;
  state.spellKey = key;
  state.spellLoading = true;
  state.spellError = "";
  state.spellText = "";
  notify();
  const [spellResult, itemsResult] = await Promise.allSettled([
    api.getSpellByUidList(uidList, state.lang),
    api.getListByUidList(uidList, state.lang),
  ]);
  if (requestId !== spellRequest) return;
  if (spellResult.status === "fulfilled") state.spellText = spellResult.value;
  else state.spellError = spellResult.reason?.message || "咒语生成失败。";
  state.spellItems = itemsResult.status === "fulfilled" ? itemsResult.value : [];
  state.spellLoading = false;
  notify();
}

async function loadBrowseRoot(force = false) {
  const browse = state.browse;
  if (browse.loading && !force) return;
  const requestId = ++browse.requestId;
  browse.mode = "root";
  browse.rootKey = null;
  browse.rootLabel = "";
  browse.rootLabelEn = "";
  browse.rootLabelCn = "";
  browse.childKey = null;
  browse.childLabel = "";
  browse.childLabelEn = "";
  browse.childLabelCn = "";
  browse.categories = [];
  browse.items = [];
  browse.uids = [];
  browse.loading = true;
  browse.loadingMore = false;
  browse.error = "";
  browse.loaded = false;
  notify();
  try {
    const data = await api.getCategories("root", "root");
    if (requestId !== browse.requestId) return;
    browse.rootCategories = normalizeCategories(data);
    browse.categories = browse.rootCategories;
    browse.loaded = true;
    if (!browse.categories.length) browse.error = "分类数据格式不正确或暂无分类。";
  } catch (error) {
    if (requestId !== browse.requestId) return;
    browse.error = error.message || "分类加载失败。";
  } finally {
    if (requestId === browse.requestId) {
      browse.loading = false;
      notify();
    }
  }
}

async function openRootCategory(category) {
  const browse = state.browse;
  browse.rootKey = category.key;
  browse.rootLabel = category.label;
  browse.rootLabelEn = category.labelEn;
  browse.rootLabelCn = category.labelCn;
  browse.childKey = null;
  browse.childLabel = "";
  browse.childLabelEn = "";
  browse.childLabelCn = "";
  const requestId = ++browse.requestId;
  browse.mode = "sub";
  browse.categories = [];
  browse.items = [];
  browse.uids = [];
  browse.loading = true;
  browse.loadingMore = false;
  browse.error = "";
  notify();

  try {
    const data = await api.getCategories(category.key, "root");
    if (requestId !== browse.requestId) return;
    if (Array.isArray(data)) {
      await setBrowseItems(data, requestId);
      return;
    }
    browse.categories = normalizeCategories(data);
    if (!browse.categories.length) browse.error = "当前分类没有可浏览的子分类。";
  } catch (error) {
    if (requestId !== browse.requestId) return;
    browse.error = error.message || "子分类加载失败。";
  } finally {
    if (requestId === browse.requestId && browse.mode === "sub") {
      browse.loading = false;
      notify();
    }
  }
}

async function openChildCategory(category) {
  const browse = state.browse;
  browse.childKey = category.key;
  browse.childLabel = category.label;
  browse.childLabelEn = category.labelEn;
  browse.childLabelCn = category.labelCn;
  const requestId = ++browse.requestId;
  browse.mode = "items";
  browse.categories = [];
  browse.items = [];
  browse.uids = [];
  browse.loading = true;
  browse.loadingMore = false;
  browse.error = "";
  notify();
  try {
    const data = await api.getCategories(browse.rootKey, category.key);
    if (requestId !== browse.requestId) return;
    if (!Array.isArray(data)) throw new Error("分类接口未返回内容 UID 列表。");
    await setBrowseItems(data, requestId);
  } catch (error) {
    if (requestId !== browse.requestId) return;
    browse.error = error.message || "内容加载失败。";
  } finally {
    if (requestId === browse.requestId) {
      browse.loading = false;
      notify();
    }
  }
}

async function setBrowseItems(uids, requestId) {
  const browse = state.browse;
  if (requestId !== browse.requestId) return;
  browse.mode = "items";
  browse.uids = [...new Set(uids.filter((uid) => typeof uid === "string" && uid))];
  browse.items = [];
  browse.error = "";
  if (!browse.uids.length) {
    browse.loading = false;
    notify();
    return;
  }
  await loadBrowseChunk(requestId, false);
}

async function loadBrowseChunk(requestId, append) {
  const browse = state.browse;
  if (requestId !== browse.requestId) return;
  const start = append ? browse.items.length : 0;
  const batch = browse.uids.slice(start, start + BROWSE_BATCH_SIZE);
  if (!batch.length) return;
  browse.loading = !append;
  browse.loadingMore = append;
  browse.error = "";
  notify();
  try {
    const records = await api.getListByUidList(batch, state.lang);
    if (requestId !== browse.requestId) return;
    const valid = records.filter((item) => item?.uid);
    browse.items = append ? [...browse.items, ...valid] : valid;
  } catch (error) {
    if (requestId !== browse.requestId) return;
    browse.error = error.message || "内容加载失败。";
  } finally {
    if (requestId === browse.requestId) {
      browse.loading = false;
      browse.loadingMore = false;
      notify();
    }
  }
}

async function loadBrowseMore() {
  const browse = state.browse;
  if (browse.loadingMore || browse.loading || browse.items.length >= browse.uids.length) return;
  await loadBrowseChunk(browse.requestId, true);
}

function browseBack() {
  const browse = state.browse;
  if (browse.mode === "items" && browse.childKey) {
    openRootCategory({
      key: browse.rootKey,
      label: browse.rootLabel,
      labelEn: browse.rootLabelEn,
      labelCn: browse.rootLabelCn,
    });
  } else {
    loadBrowseRoot(true);
  }
}

async function reloadBrowse() {
  const browse = state.browse;
  if (browse.mode === "root" || !browse.rootKey) {
    await loadBrowseRoot(true);
    return;
  }
  const rootCategory = {
    key: browse.rootKey,
    label: state.lang === "cn" ? browse.rootLabelCn : browse.rootLabelEn,
    labelEn: browse.rootLabelEn,
    labelCn: browse.rootLabelCn,
  };
  if (browse.mode === "sub") {
    await openRootCategory(rootCategory);
    return;
  }

  const childCategory = browse.childKey ? {
    key: browse.childKey,
    label: state.lang === "cn" ? browse.childLabelCn : browse.childLabelEn,
    labelEn: browse.childLabelEn,
    labelCn: browse.childLabelCn,
  } : null;
  const requestId = ++browse.requestId;
  browse.items = [];
  browse.uids = [];
  browse.loading = true;
  browse.loadingMore = false;
  browse.error = "";
  browse.rootLabel = rootCategory.label;
  if (childCategory) browse.childLabel = childCategory.label;
  notify();
  try {
    const data = await api.getCategories(browse.rootKey, browse.childKey ?? "root");
    if (requestId !== browse.requestId) return;
    if (Array.isArray(data)) await setBrowseItems(data, requestId);
    else {
      browse.mode = "sub";
      browse.categories = normalizeCategories(data);
    }
  } catch (error) {
    if (requestId !== browse.requestId) return;
    browse.error = error.message || "浏览内容刷新失败。";
  } finally {
    if (requestId === browse.requestId) {
      browse.loading = false;
      notify();
    }
  }
}

function navigate(view) {
  if (!["explore", "browse", "discover", "spell", "collections"].includes(view)) return;
  if (state.view === view) {
    if (view === "explore") loadExplore(true);
    else if (view === "browse") reloadBrowse();
    else if (view === "spell") loadSpell(true);
    else if (view === "collections") loadCollections(true);
    else if (view === "discover" && state.focusUid) loadDiscover(state.focusUid, true);
    return;
  }
  setView(view);
  if (view === "explore") {
    if (!state.exploreItems.length) loadExplore();
  } else if (view === "browse") {
    if (!state.browse.loaded) loadBrowseRoot();
  } else if (view === "discover") {
    if (state.focusUid) loadDiscover(state.focusUid);
  } else if (view === "spell") {
    loadSpell();
  } else {
    if (!state.collections.loaded) loadCollections();
  }
}

function handleLanguage(lang) {
  if (state.lang === lang) return;
  setLanguage(lang);
  if (state.view === "explore") loadExplore(true);
  else if (state.view === "discover" && state.focusUid) loadDiscover(state.focusUid, true);
  else if (state.view === "browse") reloadBrowse();
  else if (state.view === "spell") loadSpell(true);
  else if (state.view === "collections" && state.collections.activeId) openCollection(state.collections.activeId);
}

async function copySpell() {
  if (!state.spellText) return;
  try {
    await navigator.clipboard.writeText(state.spellText);
    showToast("已复制");
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = state.spellText;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    showToast(copied ? "已复制" : "复制失败");
  }
}

function showToast(message) {
  const toast = app.querySelector("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
}

function setupTabSwipe() {
  const surface = app.querySelector("#main-scroll");
  if (!surface) return;

  surface.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || event.isPrimary === false) return;
    swipeStart = { x: event.clientX, y: event.clientY };
  }, { passive: true });

  surface.addEventListener("pointerup", (event) => {
    if (!swipeStart || event.pointerType !== "touch") return;
    const deltaX = event.clientX - swipeStart.x;
    const deltaY = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(deltaX) < 64 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    const currentIndex = TAB_ORDER.indexOf(state.view);
    const nextView = TAB_ORDER[currentIndex + (deltaX < 0 ? 1 : -1)];
    if (!nextView) return;
    suppressClickUntil = Date.now() + 450;
    navigate(nextView);
  }, { passive: true });

  surface.addEventListener("pointercancel", () => {
    swipeStart = null;
  }, { passive: true });
}

app.addEventListener("click", (event) => {
  if (Date.now() < suppressClickUntil) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  const tab = event.target.closest("[data-view]");
  if (tab) {
    navigate(tab.dataset.view);
    return;
  }
  const language = event.target.closest("[data-lang]");
  if (language) {
    handleLanguage(language.dataset.lang);
    return;
  }
  if (event.target.closest("[data-open-spell]")) {
    navigate("spell");
    return;
  }
  if (event.target.closest("[data-brand-home]")) {
    event.preventDefault();
    navigate("explore");
  }
});

shell();
setupTabSwipe();
subscribe(() => {
  updateHeader();
  renderPage();
});
updateHeader();
renderPage();
loadExplore();

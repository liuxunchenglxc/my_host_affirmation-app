export function element(tag, className = "", text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

export function button(className, iconName, label, onClick) {
  const node = element("button", className);
  node.type = "button";
  if (iconName) {
    const icon = element("i");
    icon.setAttribute("data-lucide", iconName);
    node.append(icon);
  }
  if (label) node.append(element("span", "button-label", label));
  if (onClick) node.addEventListener("click", onClick);
  if (label) node.setAttribute("aria-label", label);
  return node;
}

export function setChildren(node, ...children) {
  node.replaceChildren(...children.filter(Boolean));
  return node;
}

export function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

/** Small helpers for building forms the way Foundry lays them out. */
export function el(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

export function group(label, fields, hint) {
  const [field] = fields;
  const node = el("div", { className: "form-group" }, el("label", { textContent: label, htmlFor: field.id }), el("div", { className: "form-fields" }, ...fields));
  if (hint) node.append(hint);
  return node;
}

export const button = (name, icon, label, type = "button") => el("button", { type, className: `kma-${name}` }, el("i", { className: icon }), label && ` ${label}`);

/** A button with only an icon, named by its tooltip. */
export function iconButton(name, icon, tooltip) {
  const node = button(name, icon, "");
  node.classList.add("kma-icon-button");
  node.dataset.tooltip = tooltip;
  node.ariaLabel = tooltip;
  return node;
}

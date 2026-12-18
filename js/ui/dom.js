// A small helper for building the screens.

/** Make an element. props are set as properties, attrs as attributes, and children are appended. */
export function el(tag, { attrs = {}, ...props } = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

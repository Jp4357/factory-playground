import { render } from "@testing-library/react";
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

// React can't render async server components in jsdom, so await them first:
// every async function component in the tree is called and replaced by what
// it returns. Client and sync components are left for React to render.
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    return Promise.all(node.map(resolveTree));
  }
  if (!isValidElement(node)) {
    return node;
  }
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (typeof element.type === "function" && element.type.constructor.name === "AsyncFunction") {
    const component = element.type as (props: unknown) => Promise<ReactNode>;
    return resolveTree(await component(element.props));
  }
  if (element.props.children === undefined) {
    return element;
  }
  const children = await resolveTree(element.props.children);
  return cloneElement(element, undefined, ...Children.toArray(children));
}

export async function renderServer(page: ReactNode) {
  return render(<>{await resolveTree(page)}</>);
}

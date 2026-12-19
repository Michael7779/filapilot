import { lazy, type ComponentType, type LazyExoticComponent } from "react";

// Seiten erst beim ersten Aufruf laden: der Start der App wird dadurch deutlich kleiner.
export function lazyPage<Name extends string>(
  load: () => Promise<Record<Name, ComponentType>>,
  name: Name
): LazyExoticComponent<ComponentType> {
  return lazy(async () => ({ default: (await load())[name] }));
}

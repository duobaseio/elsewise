export { by, type Comparator, chain, descending, natural, text } from './compare';
export { isEqual } from './equal';
export { kebabCase } from './name';
export type { Part, Unsatisfied } from './plugins/graph';
export { InstalledPlugin, InvalidPlugin, PluginEntry } from './plugins/plugin';
export {
  type EnabledSnapshot,
  type Lifecycle,
  PluginResolver,
  type PluginSnapshot,
} from './plugins/plugin-resolver';
export { APPLICATION_SCOPE, PluginScope } from './plugins/scope';

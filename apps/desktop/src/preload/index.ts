import type {
  DaemonBridge,
  PluginsBridge,
  ProjectsBridge,
  SettingsBridge,
  WindowBridge,
  WorkspacesBridge,
} from '@elsewise/bridge';
import { contextBridge, ipcRenderer, webUtils } from 'electron';

// The app's version from package.json, defined by bundle.mjs.
declare const ELSEWISE_VERSION: string;

const daemon: DaemonBridge = {
  connection: () => ipcRenderer.invoke('daemon:connection'),
};

const plugins: PluginsBridge = {
  list: () => ipcRenderer.invoke('plugins:list'),
  get: (id) => ipcRenderer.invoke('plugins:get', id),
  set: (installed) => ipcRenderer.invoke('plugins:set', installed),
};

const settings: SettingsBridge = {
  frontend: () => ipcRenderer.invoke('settings:frontend'),
  setFrontend: (value) => ipcRenderer.invoke('settings:set-frontend', value),
  userProject: (project) => ipcRenderer.invoke('settings:user-project', project),
  setUserProject: (project, value) => ipcRenderer.invoke('settings:set-user-project', project, value),
  deleteUserProject: (project) => ipcRenderer.invoke('settings:delete-user-project', project),
  pluginFrontend: (plugin) => ipcRenderer.invoke('settings:plugin-frontend', plugin),
  setPluginFrontend: (plugin, value) => ipcRenderer.invoke('settings:set-plugin-frontend', plugin, value),
  pluginUserProject: (plugin, project) => ipcRenderer.invoke('settings:plugin-user-project', plugin, project),
  setPluginUserProject: (plugin, project, value) =>
    ipcRenderer.invoke('settings:set-plugin-user-project', plugin, project, value),
  userThemes: () => ipcRenderer.invoke('settings:user-themes'),
  setUserTheme: (id, theme) => ipcRenderer.invoke('settings:set-user-theme', id, theme),
  deleteUserTheme: (id) => ipcRenderer.invoke('settings:delete-user-theme', id),
  userKeymaps: () => ipcRenderer.invoke('settings:user-keymaps'),
  setUserKeymap: (id, keymap) => ipcRenderer.invoke('settings:set-user-keymap', id, keymap),
  deleteUserKeymap: (id) => ipcRenderer.invoke('settings:delete-user-keymap', id),
  userSystemIconThemes: () => ipcRenderer.invoke('settings:user-system-icon-themes'),
  userFileIconThemes: () => ipcRenderer.invoke('settings:user-file-icon-themes'),
  onChange: (listener) => {
    ipcRenderer.on('settings:changed', (_event, changed) => listener(changed));
  },
};

const projects: ProjectsBridge = {
  layout: () => ipcRenderer.invoke('projects:layout'),
  setLayout: (layout) => ipcRenderer.invoke('projects:set-layout', layout),
};

const workspaces: WorkspacesBridge = {
  state: (workspace) => ipcRenderer.invoke('workspaces:state', workspace),
  setState: (workspace, state) => ipcRenderer.invoke('workspaces:set-state', workspace, state),
  delete: (id) => ipcRenderer.invoke('workspaces:delete', id),
};

let close: (() => Promise<void>) | undefined;
ipcRenderer.on('window:close', async () => {
  try {
    if (close !== undefined) {
      await close();
    }
  } finally {
    ipcRenderer.send('window:closed');
  }
});

const window: WindowBridge = {
  cut: () => ipcRenderer.send('window:cut'),
  copy: () => ipcRenderer.send('window:copy'),
  paste: () => ipcRenderer.send('window:paste'),
  absolutePathOf: (file) => webUtils.getPathForFile(file),
  showPath: (absolutePath) => ipcRenderer.invoke('window:show-path', absolutePath),
  pickPaths: (options) => ipcRenderer.invoke('window:pick-paths', options),
  setBrightness: (brightness) => ipcRenderer.send('window:brightness', brightness),
  setBackground: (color) => ipcRenderer.send('window:background', color),
  onClose: (listener) => {
    close = listener;
  },
};

contextBridge.exposeInMainWorld('bridge', {
  version: ELSEWISE_VERSION,
  daemon,
  plugins,
  settings,
  projects,
  window,
  workspaces,
});

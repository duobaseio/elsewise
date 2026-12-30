import path from 'node:path';

/**
 * Where the directory where the daemon's settings live.
 */
export interface ConfigDirectory {
  /**
   * The directory itself.
   */
  root: string;

  /**
   * The settings file.
   */
  settings: string;

  /**
   * The folder with the plugins' settings.
   */
  plugins: string;
}

/**
 * Where the directory where the application's state lives.
 */
export interface DataDirectory {
  /**
   * The directory itself.
   */
  root: string;

  /**
   * The SQLite database file.
   */
  database: string;

  /**
   * The folder with the installed plugins.
   */
  plugins: string;

  /**
   * The file listing which plugins are enabled.
   */
  pluginsManifest: string;

  /**
   * The folder with the plugins' data folders.
   */
  pluginsData: string;

  /**
   * The folder with the startup scripts the terminals' shells load.
   */
  terminalIntegrations: string;
}

/**
 * Where the directory where the projects and workspaces are saved.
 */
export interface CodeDirectory {
  /**
   * The directory itself.
   */
  root: string;

  /**
   * Where the projects' folders are stored (e.g. workspaces/<project>/<worktree>).
   */
  workspaces: string;
}

/**
 * Returns the config directory under the root.
 */
export function configDirectory(root: string): ConfigDirectory {
  return {
    root,
    settings: path.join(root, 'settings.json'),
    plugins: path.join(root, 'plugin'),
  };
}

/**
 * Returns the data directory under the root.
 */
export function dataDirectory(root: string): DataDirectory {
  return {
    root,
    database: path.join(root, 'elsewise.db'),
    plugins: path.join(root, 'plugin', 'installed'),
    pluginsManifest: path.join(root, 'plugin', 'manifest.json'),
    pluginsData: path.join(root, 'plugin', 'data'),
    terminalIntegrations: path.join(root, 'terminal', 'integrations'),
  };
}

/**
 * Returns the code directory under the root.
 */
export function codeDirectory(root: string): CodeDirectory {
  return {
    root,
    workspaces: path.join(root, 'workspaces'),
  };
}

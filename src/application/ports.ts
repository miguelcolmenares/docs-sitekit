/** Everything the use cases need from the outside world. Adapters live in infrastructure. */
export interface FileSystem {
  exists(path: string): boolean;
  isDirectory(path: string): boolean;
  /**
   * Optional physical-entry inspection that does not follow symbolic links. The Node adapter
   * supplies it for managed-path safety; older abstract adapters retain their existing file and
   * directory model and remain responsible for equivalent physical-path protection.
   * "file" means an ordinary single-link regular file; symlinks and shared inodes are "other".
   */
  pathKind?(path: string): "missing" | "file" | "directory" | "other";
  readText(path: string): string;
  writeText(path: string, content: string): void;
  /** Deletes a file. A file that is not there is not an error. */
  remove(path: string): void;
  /** Every file under a directory, as paths relative to it, with forward slashes. */
  listFiles(directory: string): string[];
}

/** Whether a repository is public, private, internal, or could not be determined. */
export type RepositoryVisibility = "public" | "private" | "internal" | "unknown";

/** What the use cases ask of the machine they run on: the git remote, the working tree and the repository visibility. */
export interface Environment {
  /** `git remote get-url origin`, or undefined. */
  remoteUrl(directory: string): string | undefined;
  /** Ask the host whether a repository is private. */
  repositoryVisibility(repositoryUrl: string): RepositoryVisibility;
  /**
   * Whether the working tree of the repository has changes that are not committed, new files
   * included. Undefined when it cannot be told, for example when the folder is not a git repository.
   */
  hasUncommittedChanges(directory: string): boolean | undefined;
  /**
   * The branch the repository is developed on: the one `origin` points its HEAD at, else the branch
   * that is checked out. Undefined when git cannot tell.
   */
  defaultBranch(directory: string): string | undefined;
  /** Whether the clone is shallow (its history was cut). Undefined when it cannot be told, for example outside git. */
  isShallowClone(directory: string): boolean | undefined;
}

/** One file of the template, with its path inside the template and its text. */
export interface TemplateFile {
  /** Path inside the template, with forward slashes. */
  path: string;
  content: string;
}

/**
 * What a flavor does to the template: the files of the template it leaves out, and the files it adds or replaces.
 * A flavor is a folder of the package with the layout of a site (`template/flavors/vue/`).
 */
export interface FlavorSource {
  /** Globs over paths of the site. A file of the template that matches one is not copied. */
  omit: string[];
  /** The files of the flavor, by path in the site. One that has the path of a file of the template replaces it. */
  files: TemplateFile[];
}

/** The files the package ships for a new site. */
export interface TemplateSource {
  files(): TemplateFile[];
  /** The names of the flavors the package ships. React is the template itself and is not one of them. */
  flavors(): string[];
  /** One flavor. It throws when the package has no flavor of that name. */
  flavor(name: string): FlavorSource;
  /** The deploy workflow, with the version placeholder still in it. */
  workflow(): string;
  /** The component registry. */
  registry(): ComponentRegistry;
  /** Version of this package, pinned in the generated workflow. */
  version(): string;
}

/** A registry entry: what the component is, the files it owns and the components it needs. */
export interface ComponentEntry {
  description: string;
  files: string[];
  requires: string[];
  /**
   * The folder, relative to the template, of the examples that the documentation of this project shows for the
   * component. Only the documentation of the kit reads it: `add` ignores it, and the folder is not in the package.
   */
  example?: string;
  /**
   * The same component written for another framework, by flavor name. A site that has a flavor takes the entry's `files`
   * that the flavor does not omit (they are shared: `icon` keeps its `domain/brands/` files) and the `files` of its
   * flavor, from `template/flavors/<name>/`, and the paths are the ones in the site. `requires` is the same for every
   * flavor. An entry with a file the flavor omits (a `.tsx` file) and no entry for the flavor is React only, and
   * `add` and `list` follow that (`componentFiles`).
   */
  flavors?: Record<string, { files: string[] }>;
}

/** Every component the template offers, by name. */
export interface ComponentRegistry {
  components: Record<string, ComponentEntry>;
}

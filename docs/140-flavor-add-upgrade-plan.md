<!-- agents-toolkit:planning-doc issue=140 -->

# Plan for #140: `add`, `list` and `upgrade` follow the flavor of the site

Stacked on #139 (`feature/139-init-framework-vue`). Part of #129, task V11. The decisions are in the "Flavors" section of `AGENTS.md`. Single pull request, one repository, no phases.

## What I found before writing code

- `add` and `upgrade` read `template.files()` and `registry.components[name].files`. For a Vue site both are wrong: the template has the React files, and `upgrade` would bring back every `.tsx` file that the flavor leaves out. #139 made both refuse such a site (`assertReactSite`) so that nothing is written until this task.
- `init` already knows the files of a framework: `filesFor(template, framework)` is the template without `omit`, with the flavor's files on top, and the seven swapped files are in it at the path of the original. `upgrade` can use it as it is, and `add` can take its content by path.
- The registry entry of a component has `files` (React) and `flavors.vue.files`. The note in `ports.ts` says a flavor takes its own files and none of the entry's. That is wrong for shared files that the flavor does not list: `icon` has `domain/brands/*`, `button` has `button-variants.ts`, `source-to-html` has its `.astro` file and `side-card` has its script and its rules. So the files of a component in a flavor are the entry's `files` that the flavor does not omit, plus `flavors.<name>.files`.
- A component whose files are all React and that has no entry for the flavor (`badge`, `card`, `separator`, `sheet`, `tabs`, `tooltip`) has no version in it.
- `list` takes no site today. It must read the lock of the site when there is one, and stay as it is when there is none.

## Steps

1. `flavors.ts`: `frameworkOfLock` (no key means React, an invalid value or a flavor the package does not ship is an error that writes nothing), `componentFiles` (the files of a component in a framework, or nothing), `frameworksWith` (which frameworks have a component). Remove `assertReactSite`.
2. `components.ts`: `listComponents` takes the framework, `addComponent` takes the framework from the lock, the files and their content from `filesFor`, and checks every component it would write before writing any. A component with no version in the flavor writes nothing and says which frameworks have it.
3. `upgrade-site.ts`: the kit's files are `filesFor(template, framework)`. The lock keeps its `flavor` key when it is written. The report says the flavor when there is one.
4. `run-cli.ts`: `list` reads the lock of `--dir` when it exists. `--framework` is only for `init`: `add`, `list` and `upgrade` refuse it, because a site keeps its flavor.
5. Tests: unit on the memory file system (no flavor, a flavor, a component without a version, the lock kept, a React site of 0.5.0 upgrading as before), integration on real files with the real template and the CLI.
6. `verify-package`: delete a component of the Vue site and restore it with `add`, and a dry run `upgrade` of the Vue site that changes nothing.
7. `docs/upgrading.md`, CHANGELOG, `AGENTS.md`, and the notes of the registry in `ports.ts`. Remove this file.

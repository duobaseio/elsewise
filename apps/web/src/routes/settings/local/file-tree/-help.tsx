import { FileTree, useFileTree } from '@elsewise/components/components/file-tree';
import type { ReactNode } from 'react';
import { HelpIllustration } from '../-help-illustration';

export function GitStatusBadgesHelp({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const model = useFileTree({
    initialPaths: ['added.rs', 'conflict.rs', 'ignored.rs', 'modified.rs', 'unchanged.rs', 'untracked.rs'],
    initialGitStatus: [
      { path: 'added.rs', status: 'added' },
      { path: 'conflict.rs', status: 'conflict' },
      { path: 'ignored.rs', status: 'ignored' },
      { path: 'modified.rs', status: 'modified' },
      { path: 'untracked.rs', status: 'untracked' },
    ],
  });
  return (
    <HelpIllustration className="h-38 bg-background py-1" note={children}>
      <FileTree model={model} gitStatusBadges={enabled} />
    </HelpIllustration>
  );
}

export function IndentGuidesHelp({ enabled }: { enabled: boolean }) {
  const model = useFileTree({
    initialPaths: ['src/', 'src/lexer/', 'src/lexer/mod.rs', 'src/lexer/token.rs', 'src/main.rs', 'Cargo.toml'],
    initialExpandedPaths: ['src/', 'src/lexer/'],
  });
  return (
    <HelpIllustration className="h-38 bg-background py-1">
      <FileTree model={model} indentGuides={enabled} />
    </HelpIllustration>
  );
}

export function PathTooltipsHelp({ enabled }: { enabled: boolean }) {
  const model = useFileTree({
    initialPaths: ['src/', 'src/lexer/', 'src/lexer/mod.rs', 'src/lexer/token.rs', 'src/main.rs', 'Cargo.toml'],
    initialExpandedPaths: ['src/', 'src/lexer/'],
  });
  return (
    <HelpIllustration className="relative h-38 bg-background py-1">
      <FileTree model={model} />
      {enabled && (
        <div className="absolute top-20 left-1 w-fit whitespace-nowrap rounded-md bg-popover px-3 py-1.5 text-base shadow-md ring-1 ring-foreground/10">
          /home/elsewise/src/lexer/mod.rs
        </div>
      )}
    </HelpIllustration>
  );
}

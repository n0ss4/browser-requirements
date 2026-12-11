# Research: Requirements History

## R1 Reading past commits

- **Decision**: `git log` for the commits, `git ls-tree -r --full-tree` for each commit's files under the
  paths, `git cat-file --batch` for their contents, written to a temporary directory that is analysed and
  removed. Blobs are read once for the whole history (cached by object id).
- **Rationale**: never touches the user's working tree, index, refs or worktree list; one process per
  commit for the listing and only new blobs fetched.
- **Alternatives**: `git worktree add` (writes to `.git/worktrees`, slow), `git stash` + checkout (changes
  the user's state), `git archive | tar` (tar on Windows, whole tree).

## R2 Pathspecs

- Where the command runs inside the repository comes from `git rev-parse --show-prefix` (comparing paths fails on Windows, where git and Node spell directories differently). Paths are relative to it; they are passed as `:(top)<prefix>/<path>` so `log` and
  `ls-tree` agree regardless of the directory git runs in. The config file at the root and next to a single
  path is included, so config changes are commits of the history too.

## R3 Moves

- `compare()` between consecutive entries gives each browser's direction and cause (features new to the
  limiting set when raised, gone from it when lowered). Browsers with the same direction and features are
  grouped into one line.

## R4 Data and inheritance

- Today's data for every commit: a move is always a code change. No inherited manifests: node_modules of
  the past are not available (same reasoning as `compare` with different inheritance, research R28 of 001).

## R5 Usage

- A statistics file is read from the working tree (today's), global and regions by name.

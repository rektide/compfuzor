---
# cozimer.src.pb — read-only reader for the Zim configuration Compfuzor assembles.
#
# "What did Compfuzor put into my Zim, and where did it come from?" cozimer
# lists the marked blocks of an assembled zimenv/zimrc in order and follows a
# fragment, module or deployment name to its source marker, import link and
# resolved file. That makes it a debug tool for this repository's Zim lane --
# zim.opt.pb, tasks/compfuzor/gen_zim.tasks and the block-in-file processor --
# and for every playbook that declares ZIM_MODULES.
#
# It is not part of this repository. cozimer is its own first-party project
# (github rektide/cozimer) that reads Compfuzor's output as plain text and
# links nothing from this toolkit. The playbook is the stock rust deployment
# and nothing else: no subsystem of its own, no Zim fragment, no MCP record.
#
# Origin is first-party and the archive lane tracks main. That branch was not
# published on 2026-11-24, so the repository phase cannot succeed on any host
# until it is.
- hosts: all
  vars:
    REPO: https://github.com/rektide/cozimer
    GIT_VERSION: main
    RUST: True
    RUST_BIN: cozimer
    RUST_LOCKED: True
    # A real 0755 file in GLOBAL_BINS_DIR, not a symlink into target/. The
    # symlink resolves through DIR (mode 0770), which no other account can
    # traverse, although every account has its own assembled zimrc to read;
    # it also breaks with a moved checkout or clean-rust.sh --full.
    RUST_COPY: True
    README: |
      # cozimer — what Compfuzor put into a Zim configuration

      `cozimer` is a read-only Rust reader for the `zimenv` and `zimrc` files
      that Compfuzor assembles. With no argument it lists the marked blocks of
      both lanes in order. Given a fragment, module or deployment name, it
      shows where that contribution sits in the assembled file and where it
      came from.

      It is a debug tool for Compfuzor's Zim lane and lives in its own
      repository, [`rektide/cozimer`][cozimer], because it only reads the
      result: it imports nothing from Compfuzor, runs no Zsh and changes
      nothing. This playbook deploys the binary alone; cozimer offers no Zim
      fragment of its own.

      ## Deploy

      From the Compfuzor checkout:

      ```sh
      ansible-playbook -i 'localhost,' -c local cozimer.src.pb
      sudo /usr/local/src/cozimer-git/bin/install.sh
      cozimer --version
      ```

      The render refreshes `~/archive/rektide/cozimer`, keeps the deployment
      workspace at `repo/` and runs the locked release build there. Add
      `-e BINS_RUN_BYPASS=True` to render without building. `bin/install.sh`
      installs the build dependencies with apt, then copies the binary to
      `/usr/local/bin/cozimer` as a real file.

      For a single account, render and install under the home directory
      instead. `cargo install` puts the binary in `~/.cargo/bin`:

      ```sh
      mkdir -p ~/.local/opt
      ansible-playbook -i 'localhost,' -c local cozimer.src.pb -e USERMODE=True
      ~/src/cozimer-git/bin/install-user.sh
      ```

      The render links the deployment into `~/.local/opt` and does not
      create that directory itself.

      ## Debug the Zim lane

      ```sh
      cozimer                                  # this account's two assembled lanes
      cozimer tper                             # one contribution, followed to its file
      cozimer --config-dir /opt/zim-main/etc   # the zim host's own assembly
      ```

      The default directory is `${XDG_CONFIG_HOME:-$HOME/.config}/zsh`. Pass
      `--config-dir` for any other directory holding `zimenv` and `zimrc`,
      such as the `etc/` of a `zim.opt.pb` or `zim2.opt.pb` deployment.

      A filtered match prints these lines:

      | Line | What it tells you |
      | --- | --- |
      | `block:` | the assembled file and the contribution's line range in it |
      | `source:` | the `# source:` marker the assembler recorded: the input slot, normally the account's `zimrc.d/` link |
      | `link:` | only when that slot is a symlink: where it points, normally the contributor's `etc/zim/<lane>/active/` fragment |
      | `file:` | the fully resolved fragment, or `unresolved (…)` when the recorded source does not resolve |

      The argument is a case-sensitive substring of the fragment name, the
      module label or any of those paths, so `zim-beads`, `55-tper` and
      `term-preserver-git` each find their rows.

      When something is wrong, start here:

      - **A declared module is missing from a shell.** `cozimer <name>`
        answering `No matching marked contributions.` means no assembled
        block matches in that directory. Check the input side before the
        assembler: the `zimrc.d/` import, a `.conf.disabled` spelling, or an
        assembly that has not been rerun. A module declared by URL is listed
        as `(expression or URL)`, so filter by fragment name to find it.
      - **A fragment is assembled but declares nothing.** The listing marks
        it `comments/blank only`: imported and present, with no `zmodule`
        line.
      - **The account and the host disagree.** Compare the default directory
        with `--config-dir /opt/zim-main/etc`. A fragment an account
        imported, such as `tper`, can be absent from the host's own assembly.
      - **An import broke.** `file:   unresolved (…)` means the source
        recorded at assembly does not resolve on this machine.
      - **The assembly is malformed.** `unclosed contribution block at line
        N` fails the run with exit status 1. `also contains shell text
        outside recognized blocks` flags code outside every block.

      The last column of a listing says what a block declares: module names
      and paths, `shell text` for any other command, or `(expression or URL)`
      when the first `zmodule` word is not a plain name or path. URLs and the
      rest of a declaration are never printed or matched.

      The reader covers assembled text only. It does not list `.conf.disabled`
      inputs, read Zim's generated `init.zsh`, consult provider registrations
      or running shells, and it follows source markers against the current
      filesystem, which may have changed since assembly.

      [cozimer]: https://github.com/rektide/cozimer
  tasks:
    - import_tasks: tasks/compfuzor.includes

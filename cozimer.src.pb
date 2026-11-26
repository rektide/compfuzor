---
# cozimer.src.pb — read-only reader for what Compfuzor assembles, deploys and
# registers.
#
# cozimer answers three questions without changing anything: what did
# Compfuzor put into my Zim and where did it come from (`cozimer zim`), what
# do the deployments on this host offer and has an account taken it
# (`cozimer available`), and what does the rendezvous registry hold
# (`cozimer registry`). That makes it a debug tool for this repository's Zim
# lane -- zim.opt.pb, tasks/compfuzor/gen_zim.tasks and the block-in-file
# processor -- for runtime/registry, and for every playbook that declares
# ZIM_MODULES or an offer.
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
      # cozimer — what Compfuzor assembled, deployed and registered

      `cozimer` is a read-only Rust reader for what Compfuzor leaves on a
      host. `cozimer zim` reads the assembled `zimenv` and `zimrc`.
      `cozimer available` reads the deployments and says what each one
      offers. `cozimer registry` reads the rendezvous registry. None of the
      three changes anything.

      It is a debug tool for Compfuzor and lives in its own repository,
      [`rektide/cozimer`][cozimer], because it only reads the result: it
      imports nothing from Compfuzor, runs no Zsh and changes nothing. This
      playbook deploys the binary alone; cozimer offers no Zim fragment of
      its own.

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

      ## See what is offered and what is registered

      ```sh
      cozimer available                   # every payload, offer and registration on this host
      cozimer available --kind zim         # one kind: keybindings, zim, mcp or config-files
      cozimer registry                    # all seven collections, both scopes, read from the roots
      cozimer registry --source runtime   # the same, asked of Compfuzor's runtime
      ```

      An `available` row names the kind, the id, the owning deployment and
      its playbook, and how far the thing got: payload, offer, registered,
      taken by this account. "Taken" is checked only for Zim imports and for
      MCP ids in the OpenCode and mcp-cli files; the other kinds say
      `unchecked`. Add `--json` for the same rows as data.

      Registration is opt-in per playbook, so the registry can be nearly
      empty on a host. `available` still lists the payloads and offer files
      that deployments carry without having registered them.

      `--source runtime` needs a Compfuzor runtime: pass `--runtime PATH`,
      set `COZIMER_RUNTIME`, or have the checkout at `~/src/compfuzor`. An
      incomplete registry is reported as unknown and exits 2.

      ## Debug the Zim lane

      ```sh
      cozimer zim                                  # this account's two assembled lanes
      cozimer zim tper                             # one contribution, followed to its file
      cozimer zim --config-dir /opt/zim-main/etc   # the zim host's own assembly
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

      - **A declared module is missing from a shell.** `cozimer zim <name>`
        answering `No matching marked contributions.` means no assembled
        block matches in that directory. `cozimer available --kind zim` then
        says whether its deployment offers the fragment and whether this
        account imported it. Check the input side before the assembler: the
        `zimrc.d/` import, a `.conf.disabled` spelling, or an assembly that
        has not been rerun. A module declared by URL is listed as
        `(expression or URL)`, so filter by fragment name to find it.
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

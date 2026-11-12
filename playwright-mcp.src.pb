---
- hosts: all
  vars:
    TYPE: playwright-mcp
    INSTANCE: git
    REPO: https://github.com/microsoft/playwright-mcp
    # Playwright's own Firefox, NOT the running desktop Firefox/profile.
    # browserName accepts chromium, firefox, or webkit.
    PLAYWRIGHT_BROWSER: firefox
    PLAYWRIGHT_HEADLESS: false
    MCP_COMMAND:
      - node
      - "{{REPO_DIR}}/cli.js"
      - --config
      - "{{ETC}}/playwright.json"
    # OpenCode's background service need not inherit the graphical session.
    # Pass only display connection coordinates captured by this local render.
    MCP_ENV: >-
      {{ ansible_env | dict2items |
         selectattr('key', 'in', ['DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY']) |
         items2dict }}
    # Named collection: the branded-Chrome server record renders as
    # etc/mcp/playwright-chrome.json (it was etc/mcp-chrome.json before the
    # named-collection form; main stays the etc/mcp.json shorthand record).
    MCP_SERVERS:
      playwright-chrome:
        type: local
        command:
          - node
          - "{{REPO_DIR}}/cli.js"
          - --config
          - "{{ETC}}/playwright-chrome.json"
        environment: "{{ MCP_ENV }}"
    # Native JSON avoids shell expansion and --boolean=true flag synthesis.
    # No sandbox override, automatic recording, HTTP listener, or profile sharing.
    ETC_FILES:
      # Evaluated in every page before page scripts. The patched Juggler build
      # hardwires navigator.webdriver=true; regular browsers report false, and
      # Google sign-in (e.g. OpenAI SSO) blanket-rejects webdriver:true even
      # for headed human-driven sessions. The user agent and other navigator
      # surfaces already match the regular build; this normalizes the one
      # automation tell. The body lives in files/playwright-mcp/ (name-only
      # ETC entry renders files/<TYPE>/<name> through the template writer) and
      # also tripwires every probe of the masked surface; see its header.
      - name: automation-masking.js
      - name: playwright.json
        json:
          browser:
            browserName: "{{PLAYWRIGHT_BROWSER}}"
            userDataDir: "{{VAR}}/profile"
            initScript:
              - "{{ETC}}/automation-masking.js"
            launchOptions:
              headless: "{{PLAYWRIGHT_HEADLESS | bool}}"
            contextOptions:
              viewport: {width: 1356, height: 1356}
          outputDir: "{{VAR}}/output"
      # Chrome twin of the masking script: webdriver-only. Branded Chrome's
      # plugins/mimeTypes/pdfViewerEnabled are already stock, so only the
      # webdriver property needs masking (Google SSO blanket-rejects
      # webdriver:true; see the notes under playwright-chrome.json and
      # doc/playwright/README.md).
      - name: automation-masking-chrome.js
      - name: playwright-chrome.json
        json:
          browser:
            browserName: chromium
            userDataDir: "{{VAR}}/profile-chrome"
            # The guard arg contains the substring "--disable-blink-features"
            # so the MCP's launch-config hook (which otherwise unconditionally
            # pushes --disable-blink-features=AutomationControlled for
            # browserName chromium when no arg already includes that
            # substring) skips its push. The arg is NOT a real Chrome switch
            # (different name), so Chrome ignores it and it is absent from
            # Chromium's bad-flags list — the "unsupported command-line flag"
            # infobar is keyed on the exact switch name "disable-blink-features"
            # (chrome/browser/ui/startup/bad_flags_prompt.cc) and never fires.
            # Without that flag Chrome 156 reports navigator.webdriver true
            # under the CDP pipe, so automation-masking-chrome.js restores the
            # regular-browser value in-page — the same architecture as the
            # Firefox profile's parity masking.
            initScript:
              - "{{ETC}}/automation-masking-chrome.js"
            launchOptions:
              channel: chrome
              headless: false
              args:
                - --disable-blink-features-neutralized
            contextOptions:
              viewport: {width: 1356, height: 1356}
          outputDir: "{{VAR}}/output-chrome"
    VAR_DIRS:
      - profile
      - output
      - profile-chrome
      - output-chrome
    BINS:
      - name: install.sh
        basedir: "{{REPO_DIR}}"
        content: |
          npm ci
      - name: install-browser.sh
        compose: false
        basedir: "{{REPO_DIR}}"
        content: |
          node cli.js install-browser {{ PLAYWRIGHT_BROWSER | quote }} "$@"
    README: |
      # Playwright MCP

      `bin/install.sh` installs the checked-out server dependencies;
      `bin/install-browser.sh` downloads the matching {{PLAYWRIGHT_BROWSER}}.
      `etc/mcp.json` is a portable stdio server record for CONFIG consumers.
      `etc/playwright.json` configures a separate persistent automation profile
      at `{{VAR}}/profile`, not the desktop browser profile. Launch is lazy.
      `etc/automation-masking.js` reports the regular-browser value for
      navigator.webdriver so Google SSO (OpenAI login) accepts the profile;
      the user agent and other markers already match the regular build.
      Google still fingerprint-rejects the patched Firefox build at the email
      step, so `etc/playwright-chrome.json` and `etc/mcp/playwright-chrome.json`
      deploy a second headful branded-Chrome server (`channel: chrome`, own
      profile at `{{VAR}}/profile-chrome`), which passes to the password step.
      Upstream's MCP would launch Chromium with
      `--disable-blink-features=AutomationControlled`, which Chrome flags with
      the "unsupported command-line flag" infobar; the config instead passes a
      substring guard arg (`--disable-blink-features-neutralized`, an ignored
      non-switch) that makes the MCP skip its push, and masks
      navigator.webdriver in-page through `etc/automation-masking-chrome.js`
      (Chrome 156 reports true under the CDP pipe without the flag).
      Register the chrome record under its own server name (the collection
      name, `playwright-chrome`, replaces the old `etc/mcp-chrome.json` path).
      The MCP record carries the rendering session's display coordinates so
      headed Firefox also works from a background OpenCode service. Rerender
      from the graphical session if its display/socket paths change.

      OpenCode V2 imports portable records under `mcp.servers`, for example:

          /usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
            {{ETC}}/mcp.json playwright.json
          /usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
            {{ETC}}/mcp/playwright-chrome.json playwright-chrome.json

      See compfuzor's `doc/playwright/README.md` for the CLI/MCP distinction,
      live Firefox limitations, usage, and verification evidence.
  tasks:
    - import_tasks: tasks/compfuzor.includes

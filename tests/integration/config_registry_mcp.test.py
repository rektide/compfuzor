#!/usr/bin/env python3
"""Actual cross-client portable records through the sole deployed runtime/CONFIG worker.

Only disposable HOME/XDG and complete paired user/system policies are used. No
repository fetch, package install, sudo, client process or service is invoked.
"""
import json
import os
from pathlib import Path
import runpy
import tempfile
import yaml

ROOT = Path(__file__).resolve().parents[2]
helpers = runpy.run_path(str(ROOT / 'tests/integration/config_definitions.test.py'))
generate, run = helpers['generate'], helpers['run']
opencode_variables = runpy.run_path(str(ROOT / 'tests/integration/opencode_config.test.py'))['variables']

def main():
    original = dict(os.environ)
    with tempfile.TemporaryDirectory(prefix='config-mcp-real-', dir='/tmp/opencode') as tmp:
        root = Path(tmp)
        os.environ.update({'HOME': str(root / 'home'), 'XDG_CONFIG_HOME': str(root / 'xdg/config'), 'XDG_DATA_HOME': str(root / 'xdg/data'), 'XDG_STATE_HOME': str(root / 'xdg/state'), 'XDG_CACHE_HOME': str(root / 'xdg/cache'), 'XDG_CONFIG_DIRS': str(root / 'search/config'), 'XDG_DATA_DIRS': str(root / 'search/data'), 'TMPDIR': str(root)})
        os.environ.pop('CONTEXT7_API_KEY', None)
        policy = {'version': 1, 'audiences': {scope: {role: {'roots': [{'path': str(root / scope / (role + '.d'))}, {'path': str(root / scope / (role + '.mask.d'))}], 'writeRoot': {'path': str(root / scope / (role + '.d'))}} for role in ('providers', 'consumers')} for scope in ('user', 'system')}}
        policy_path = root / 'policy.json'; policy_path.write_text(json.dumps(policy))
        authored_policy = {'version': 1, 'audiences': {scope: {role: {'roots': [s['path'] for s in values['roots']], 'writeRoot': values['writeRoot']['path']} for role, values in pair.items()} for scope, pair in policy['audiences'].items()}}
        def render(name, variables, producer=False):
            directory = root / name; directory.mkdir()
            return generate(directory, {**variables, 'MCP_REGISTRY_POLICY': authored_policy}, preliminary_tasks=[{'import_tasks': str(ROOT / 'tasks/compfuzor/gen_mcp.tasks')}] if producer else None)[0]
        def receiver(id, recipe, references):
            return {id: {'domain': 'mcp', 'definition': 'default', 'recipe': recipe, 'input': 'mcp-portable', 'context': 'user', 'accepts': {'transports': ['local', 'remote'], 'optional_fields': ['environment', 'headers'], 'references': references}}}
        ov = opencode_variables()
        ov['CONFIG_RECEIVERS'] = receiver('opencode-main.server.user', 'server', 'rewrite-env')
        # Keep real validation and explicit apply, but omit build/install bodies.
        ov['BINS'] = [b for b in ov['BINS'] if b['name'] in ('validate-config.sh', 'config-user-publish.sh')]
        opencode = render('opencode', ov)
        deployments = {'opencode-main.server.user': opencode}
        for name, recipe, references in [('mcp-cli', 'mcp-cli', 'native-dollar-env'), ('amp', 'amp', 'none')]:
            play = yaml.safe_load((ROOT / (name + ('.opt.pb' if name == 'amp' else '.src.pb'))).read_text())[0]['vars']
            variables = {k: play[k] for k in ('CONFIGS', 'CONFIG_CONTEXTS', 'ACTION_AUDIENCES', 'ETC_FILES', 'ETC_DIRS')}
            variables['CONFIG_RECEIVERS'] = receiver(name + '-main.user', recipe, references)
            deployments[name + '-main.user'] = render(name, variables)
        def runtime(deployment, *args, check=True):
            return run([deployment / 'bin/compfuzor-runtime.mjs', *args], deployment, env=os.environ.copy(), check=check)
        for id, deployment in deployments.items():
            descriptor = deployment / 'etc/configs/mcp/consumers/user' / (id + '.json')
            runtime(deployment, 'registry', 'register', '--collection', 'config-mcp-consumers', '--scope', 'user', '--source', descriptor, '--registry-policy', policy_path)
            assert (root / 'user/consumers.d' / (id + '.json')).is_symlink()
        assert not (root / 'xdg/config').exists()  # passive publication is not application
        context_vars = yaml.safe_load((ROOT / 'context7.src.pb').read_text())[0]['vars']
        context_vars['MCP_REGISTRY'] = {'id': 'context7-git', 'name': 'context7'}
        context = render('context7', context_vars, True)
        offer = context / 'etc/configs/mcp/provider.json'
        def install(*args, check=True):
            return runtime(context, 'mcp', 'install-offer', '--offer', offer, '--scope', 'user', '--registry-policy', policy_path, '--json', *args, check=check)
        dry = json.loads(install('--dry-run').stdout)
        assert len(dry['receivers']) == 3 and dry['nativeValidation'] == 'not run'
        assert all(r['definition'] == 'default' for r in dry['receivers'])
        assert not (root / 'user/providers.d').exists()
        # Explicit independent-copy destination; no assumption from install:copy alone.
        copied = root / 'xdg/config/mcp/mcp_servers.json'; copied.parent.mkdir(parents=True); copied.write_text('{"old":true}')
        assert install().returncode == 0
        oc = opencode / 'etc/opencode.json'
        cli = deployments['mcp-cli-main.user'] / 'etc/mcp_servers.json'
        assert json.loads(oc.read_text())['mcp']['servers']['context7']['disabled'] is True
        assert json.loads(cli.read_text())['mcpServers']['context7']['url'] == context_vars['MCP_URL']
        assert copied.read_text() == '{"old":true}'
        assert not (root / 'xdg/config/opencode/opencode.json').exists()
        # Authenticated refresh remains references, never a fetched credential.
        context_vars['CONTEXT7_AUTHENTICATED'] = True
        generate(root / 'context7', {**context_vars, 'MCP_REGISTRY_POLICY': authored_policy}, preliminary_tasks=[{'import_tasks': str(ROOT / 'tasks/compfuzor/gen_mcp.tasks')}])
        rejected = install('--target', 'amp-main.user', check=False)
        assert rejected.returncode != 0 and 'references' in rejected.stderr
        refreshed = json.loads(install().stdout)
        assert len(refreshed['results']) == 2 and refreshed['skipped'][0]['id'] == 'amp-main.user'
        assert '{env:CONTEXT7_API_KEY}' in oc.read_text() and '${CONTEXT7_API_KEY}' in cli.read_text()
        # Existing linked destination sees canonical update, separate hardlink does not.
        linked = root / 'xdg/config/opencode/opencode.json'; linked.parent.mkdir(parents=True); linked.symlink_to(oc)
        hard = root / 'old-hardlink.json'; os.link(oc, hard); hard_before = hard.read_bytes()
        pw = yaml.safe_load((ROOT / 'playwright-mcp.src.pb').read_text())[0]['vars']
        pw = {k: pw[k] for k in ('MCP_COMMAND', 'MCP_ENV', 'MCP_SERVERS')}
        pw.update({'SRC': str(root / 'playwright/repo'), 'REPO_DIR': str(root / 'playwright/repo'), 'ansible_env': {'DISPLAY': ':0'}, 'MCP_REGISTRY': {'id': 'playwright-git', 'name': 'playwright'}})
        playwright = render('playwright', pw, True)
        pw_offer = playwright / 'etc/configs/mcp/provider.json'
        result = runtime(playwright, 'mcp', 'install-offer', '--offer', pw_offer, '--scope', 'user', '--registry-policy', policy_path, '--json')
        assert len(json.loads(result.stdout)['records']) == 2
        for id in ('playwright', 'playwright-chrome'):
            oc_record = json.loads(oc.read_text())['mcp']['servers'][id]
            cli_record = json.loads(cli.read_text())['mcpServers'][id]
            assert oc_record['command'][0] == cli_record['command'] == 'node'
            assert oc_record['command'][1:] == cli_record['args']
            assert oc_record['environment'] == cli_record['env'] == {'DISPLAY': ':0'}
            assert oc_record['disabled'] is True
        assert linked.read_bytes() == oc.read_bytes() and hard.read_bytes() == hard_before
        assert copied.read_text() == '{"old":true}'
        # One real receiver fails after input links are staged; another still commits.
        spec_path = opencode / 'etc/config/default/spec.json'
        spec = json.loads(spec_path.read_text()); spec['transaction_validate'] = 'false'; spec_path.write_text(json.dumps(spec))
        old_oc = oc.read_bytes()
        # A new exact record name lets restoration of newly staged slots be visible.
        descriptor = json.loads(pw_offer.read_text()); descriptor['records'][1]['id'] = 'playwright-second'; pw_offer.write_text(json.dumps(descriptor))
        result = runtime(playwright, 'mcp', 'install-offer', '--offer', pw_offer, '--scope', 'user', '--registry-policy', policy_path, '--json', check=False)
        report = json.loads(result.stdout)
        assert result.returncode == 1 and {r['id']: r['status'] for r in report['results']}['opencode-main.server.user'] == 'failed'
        assert oc.read_bytes() == old_oc and not (opencode / 'etc/server/mcp/playwright-second.json').exists()
        assert 'playwright-second' in json.loads(cli.read_text())['mcpServers']
        # Existing receiver publication surfaces, not a new registry-wide approval gate.
        spec.pop('transaction_validate'); spec_path.write_text(json.dumps(spec))
        run([opencode / 'bin/apply-config.mjs', '--strategy', 'copy', 'server'], opencode, env=os.environ.copy())
        run([deployments['mcp-cli-main.user'] / 'bin/publish.mjs', '--strategy', 'copy'], deployments['mcp-cli-main.user'], env=os.environ.copy())
        assert not linked.is_symlink() and linked.read_bytes() == oc.read_bytes()
        assert copied.read_bytes() == cli.read_bytes()
        # Explicit SYSTEM pair never reaches live system directories; no sudo needed.
        empty = runtime(context, 'mcp', 'install-offer', '--offer', offer, '--scope', 'system', '--registry-policy', policy_path, '--json')
        assert json.loads(empty.stdout)['results'] == []
        assert (root / 'system/providers.d/context7-git.json').is_symlink()
        # Removed records remain registered: this is deliberately not reconciliation.
        assert (deployments['mcp-cli-main.user'] / 'etc/mcp-portable/playwright-chrome.json').is_symlink()
    os.environ.clear(); os.environ.update(original)
    print('real CONFIG MCP registry cross-client deployed proof: ok')

if __name__ == '__main__':
    main()

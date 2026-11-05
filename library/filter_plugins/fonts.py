"""fonts_pkgs / fonts_family: resolve FONTS_CATALOG aliases.

Compfuzor's font catalog (``vars/fonts.yaml``, loaded for every playbook by
``tasks/compfuzor/vars_base.tasks``) maps short stable aliases to fontconfig
family names and per-distro packages. Terminal-config playbooks declare a
selection — conventionally ``FONTS`` (list of aliases) plus the primary
``FONT_ALIAS`` — and these filters turn it into concrete values:

- ``FONTS | fonts_pkgs('arch')`` / ``fonts_pkgs('deb')`` — the package list
  for that distro, skipping entries the distro does not ship (``arch``/``deb``
  null in the catalog) and deduplicating while preserving order.
- ``FONT_ALIAS | fonts_family`` — the fontconfig family a terminal config
  should reference: the entry's ``mono`` family where one exists (the
  documented terminal preference), else its ``name`` (DEFAULT variant).

Unknown aliases fail loudly: a typo'd alias would otherwise render a config
referencing a family nothing installs, which is exactly the failure this
catalog exists to prevent. Missing packages are NOT errors — the catalog
records Debian's gaps on purpose (``proggy`` has no Debian package; a deb
counterpart may ship the unpatched family — see vars/fonts.yaml).
"""

from __future__ import absolute_import, division, print_function

__metaclass__ = type

from ansible.errors import AnsibleFilterError

from jinja2 import pass_context

try:
    from ansible.plugins.test.core import wrapped_test_undefined as _is_undefined
except ImportError:  # pragma: no cover - standalone fallback
    from jinja2 import Undefined

    def _is_undefined(value):
        return isinstance(value, Undefined)


_DISTROS = ("arch", "deb")


def _mapping_or_error(value, label):
    if value is None or _is_undefined(value) or not isinstance(value, dict) or not value:
        raise AnsibleFilterError(
            "fonts: {} is not loaded; vars/fonts.yaml belongs in the vars chain "
            "(tasks/compfuzor/vars_base.tasks includes it via include_defaults)".format(label)
        )
    return value


def _selection(value):
    """Normalize a selection (single alias or list) into a list of strings."""
    if value is None or _is_undefined(value):
        return []
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, (list, tuple)):
        raise AnsibleFilterError("fonts: selection must be an alias or a list of aliases")
    items = []
    for item in value:
        if not isinstance(item, str) or not item:
            raise AnsibleFilterError("fonts: selection entries must be non-empty alias strings")
        items.append(item)
    return items


def _entry(catalog, alias):
    entry = catalog.get(alias)
    if not isinstance(entry, dict):
        known = ", ".join(sorted(catalog))
        raise AnsibleFilterError(
            "fonts: unknown catalog alias {!r} (known: {})".format(alias, known)
        )
    return entry


def resolve_fonts_pkgs(catalog, selection, distro):
    """Pure resolution logic — testable without Ansible context."""
    if distro not in _DISTROS:
        raise AnsibleFilterError(
            "fonts: distro must be one of {} (got {!r})".format("/".join(_DISTROS), distro)
        )
    catalog = _mapping_or_error(catalog, "FONTS_CATALOG")
    packages = []
    for alias in _selection(selection):
        package = _entry(catalog, alias).get(distro)
        if not isinstance(package, str) or not package:
            continue
        if package not in packages:
            packages.append(package)
    return packages


def resolve_fonts_family(catalog, alias):
    """Pure resolution logic — testable without Ansible context."""
    catalog = _mapping_or_error(catalog, "FONTS_CATALOG")
    aliases = _selection(alias)
    if len(aliases) != 1:
        raise AnsibleFilterError("fonts_family: exactly one alias is required")
    entry = _entry(catalog, aliases[0])
    mono = entry.get("mono")
    if isinstance(mono, str) and mono:
        return mono
    family = entry.get("name")
    if not isinstance(family, str) or not family:
        raise AnsibleFilterError(
            "fonts: catalog entry {!r} carries no family name".format(aliases[0])
        )
    return family


class FilterModule(object):
    @pass_context
    def fonts_pkgs(self, context, selection, distro):
        # context.get_all() returns the full merged scope (play + role + task
        # vars) without touching the deprecated 'vars' dictionary magic.
        # Falls back to context.vars for older Jinja2 without get_all().
        get_all = getattr(context, "get_all", None)
        if callable(get_all):
            scope = get_all() or {}
        else:  # pragma: no cover - older Jinja2
            scope = context.vars or {}
        return resolve_fonts_pkgs(scope.get("FONTS_CATALOG"), selection, distro)

    @pass_context
    def fonts_family(self, context, alias):
        get_all = getattr(context, "get_all", None)
        if callable(get_all):
            scope = get_all() or {}
        else:  # pragma: no cover - older Jinja2
            scope = context.vars or {}
        return resolve_fonts_family(scope.get("FONTS_CATALOG"), alias)

    def filters(self):
        return {"fonts_pkgs": self.fonts_pkgs, "fonts_family": self.fonts_family}

from __future__ import annotations

from ansible._internal._templating._jinja_common import Marker
from ansible.plugins.test.core import wrapped_test_undefined
from ansible.template import accept_args_markers


UNSET = object()

# Ansible boolean spellings (ansible.module_utils.parsing.convert_bool),
# mirrored locally so an invalid spelling never raises here. deftruthy/
# deffalsy see these strings constantly: `ansible-playbook -e FLAG=False`
# delivers the STRING "False" (k=v extra vars are strings), and raw Jinja
# truthiness calls it True -- the exact opposite of the requested bypass.
# Values that are not boolean spellings (names, URLs, paths) keep raw
# truthiness, so `REPO is deftruthy` still means "a repo was declared".
_TRUTHY_SPELLINGS = frozenset(("y", "yes", "on", "1", "true", "t", "1.0"))
_FALSY_SPELLINGS = frozenset(("n", "no", "off", "0", "false", "f", "0.0", "none", "null", ""))


def _coerce_bool_spelling(value):
    """Return the ansible boolean for a boolean-spelled string, else the value."""
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in _TRUTHY_SPELLINGS:
            return True
        if lowered in _FALSY_SPELLINGS:
            return False
    return value


def unwrap(value):
    """unwrap"""
    if wrapped_test_undefined(value):
        return None
    # see `havingattr.py` for many questions surrounding this
    if isinstance(value, Marker) and value.data:
        value = value.data
    return value


def resolve_value(value, default=UNSET, use_default_on_falsy=False):
    """Resolve marker/undefined values and optionally apply default fallback."""
    is_undefined = wrapped_test_undefined(value)
    value = unwrap(value)

    if is_undefined:
        if default is UNSET:
            return None
        return default

    if use_default_on_falsy and default is not UNSET and not value:
        return default

    return value


@accept_args_markers
def defined_and_truthy(value, default=UNSET, use_default_on_falsy=False) -> bool:
    """Truthy test that can fallback for undefined/falsy values.

    Boolean-spelled strings ("True"/"False"/"yes"/"no"/...) are read as
    ansible booleans first; every other value uses raw truthiness.
    """
    return not not _coerce_bool_spelling(resolve_value(value, default, use_default_on_falsy))


@accept_args_markers
def falsy_or_undefined(value, default=UNSET, use_default_on_falsy=False) -> bool:
    """Falsy test that can fallback for undefined/falsy values.

    Boolean-spelled strings are read as ansible booleans first, so the
    k=v extra var `-e NAME_BYPASS=False` is falsy here, matching the
    documented bypass convention.
    """
    return not _coerce_bool_spelling(resolve_value(value, default, use_default_on_falsy))


@accept_args_markers
def boolean_true(value, default=UNSET, use_default_on_falsy=False) -> bool:
    """True only for boolean True or an ansible true spelling.

    The strict companion to deftruthy: non-boolean data (a username, an
    arbitrary non-empty string, a number) is NOT true here. This is the
    old `X|bool` intent without its invalid-value coercion: `OWNER|bool`
    on a username deprecated (then errors) under ansible-core >= 2.22.
    """
    return _coerce_bool_spelling(resolve_value(value, default, use_default_on_falsy)) is True


class TestModule(object):
    def tests(self):
        return {
            "deftruthy": defined_and_truthy,
            "deffalsy": falsy_or_undefined,
            "booltruthy": boolean_true,
        }

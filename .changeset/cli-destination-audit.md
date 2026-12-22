---
'@walkeros/cli': patch
---

`walkeros validate` now also checks each mapping rule's `settings` and the
options in `config.setup` against the package's schemas. Fix or remove the keys
it names: an unknown key fails the command, a value of the wrong type is a
warning, and `--strict` fails on both. It also warns when a vendor endpoint that
receives a credential uses plain http to another machine.

The reference flow `flow-complete.json` sends its browser events with `fetch`
instead of a beacon, so they carry no cookies and no page address.
